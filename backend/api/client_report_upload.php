<?php
/**
 * Uploads an audit or tax report PDF for a client.
 *
 * One request does the whole hand-off the module exists for: store the file,
 * record the report, raise the client's in-app notification, and email them the
 * PDF. The mail is sent after the row is committed and its outcome is written
 * back to the row, so a mail server that is down slows nothing and loses
 * nothing - the report is already on the client's Reports page.
 */
require_once __DIR__ . '/../rate_limit.php';
monitoring_enforce_rate_limit();
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/connection-pdo.php';
require_once __DIR__ . '/client_report_helpers.php';
require_once __DIR__ . '/notification_helpers.php';
require_once __DIR__ . '/audit_logs_helper.php';

monitoring_bootstrap_api(['POST', 'OPTIONS']);

function monitoring_client_report_resolve_client_user_id(PDO $conn, int $clientId): int
{
    if ($clientId <= 0) {
        return 0;
    }

    $stmt = $conn->prepare('SELECT User_id FROM client WHERE Client_ID = :client_id LIMIT 1');
    $stmt->execute([':client_id' => $clientId]);

    return (int)($stmt->fetchColumn() ?: 0);
}

try {
    if (strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? '')) !== 'POST') {
        monitoring_respond(405, ['success' => false, 'message' => 'Method not allowed']);
    }

    $conn->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

    $sessionUser = monitoring_require_auth();
    monitoring_require_role_or_any_module_access(
        $conn,
        [MONITORING_ROLE_ADMIN, MONITORING_ROLE_SECRETARY],
        [['module' => 'client-reports', 'action' => 'upload']],
        $sessionUser
    );

    $clientIdRaw = isset($_POST['client_id']) ? trim((string)$_POST['client_id']) : '';
    if ($clientIdRaw === '' || !ctype_digit($clientIdRaw) || (int)$clientIdRaw <= 0) {
        monitoring_respond(422, ['success' => false, 'message' => 'Select a client for this report.']);
    }
    $clientId = (int)$clientIdRaw;

    $reportType = monitoring_client_report_normalize_type($_POST['report_type'] ?? '');
    if ($reportType === '') {
        monitoring_respond(422, ['success' => false, 'message' => 'Select a report type of Audit or Tax.']);
    }

    $taxType = monitoring_client_report_normalize_tax_type($_POST['tax_type'] ?? '');
    if ($reportType === 'tax' && $taxType === '') {
        monitoring_respond(422, ['success' => false, 'message' => 'Select whether the tax report is VAT or Non-VAT.']);
    }
    if ($reportType !== 'tax') {
        // Audit has no VAT split; storing one would make the label lie.
        $taxType = '';
    }

    $title = mb_substr(trim((string)($_POST['title'] ?? '')), 0, 191);
    $notes = mb_substr(trim((string)($_POST['notes'] ?? '')), 0, 2000);

    if (!isset($_FILES['file']) || !is_array($_FILES['file'])) {
        monitoring_respond(422, ['success' => false, 'message' => 'Attach the report PDF before uploading.']);
    }

    $file = $_FILES['file'];
    if (!empty($file['error'])) {
        $message = (int)$file['error'] === UPLOAD_ERR_INI_SIZE || (int)$file['error'] === UPLOAD_ERR_FORM_SIZE
            ? 'The report file is larger than the server upload limit.'
            : 'Upload error: ' . (int)$file['error'];
        monitoring_respond(400, ['success' => false, 'message' => $message]);
    }

    if ((int)($file['size'] ?? 0) <= 0) {
        monitoring_respond(422, ['success' => false, 'message' => 'The report file is empty.']);
    }

    if ((int)$file['size'] > MONITORING_CLIENT_REPORT_MAX_BYTES) {
        monitoring_respond(413, [
            'success' => false,
            'message' => 'File too large. Max ' . (int)(MONITORING_CLIENT_REPORT_MAX_BYTES / (1024 * 1024)) . 'MB.',
        ]);
    }

    $originalName = basename((string)($file['name'] ?? ''));
    $extension = strtolower(pathinfo($originalName, PATHINFO_EXTENSION));
    if ($extension !== 'pdf') {
        monitoring_respond(422, ['success' => false, 'message' => 'Reports must be uploaded as a PDF file.']);
    }

    // Extension alone is trivially spoofed, so the bytes have to agree.
    $mimeType = '';
    if (function_exists('finfo_open')) {
        $finfo = finfo_open(FILEINFO_MIME_TYPE);
        if ($finfo !== false) {
            $mimeType = (string)finfo_file($finfo, (string)($file['tmp_name'] ?? ''));
            finfo_close($finfo);
        }
    }
    if ($mimeType !== '' && $mimeType !== 'application/pdf') {
        monitoring_respond(422, ['success' => false, 'message' => 'The uploaded file is not a valid PDF.']);
    }

    $clientStmt = $conn->prepare(
        "SELECT Client_ID AS id,
                TRIM(CONCAT_WS(' ', First_name, Middle_name, Last_name)) AS name,
                Email AS email,
                User_id AS user_id
         FROM client
         WHERE Client_ID = :client_id
         LIMIT 1"
    );
    $clientStmt->execute([':client_id' => $clientId]);
    $client = $clientStmt->fetch(PDO::FETCH_ASSOC) ?: null;
    if ($client === null) {
        monitoring_respond(404, ['success' => false, 'message' => 'Client not found.']);
    }

    monitoring_client_report_ensure_table($conn);
    monitoring_client_report_ensure_permissions($conn);

    $backendRoot = realpath(__DIR__ . '/..');
    if ($backendRoot === false) {
        throw new RuntimeException('Backend directory is not available');
    }

    $uploadDir = $backendRoot . DIRECTORY_SEPARATOR . 'uploads' . DIRECTORY_SEPARATOR . 'client_reports';
    if (!is_dir($uploadDir) && !mkdir($uploadDir, 0755, true) && !is_dir($uploadDir)) {
        throw new RuntimeException('Failed to create the report upload directory');
    }

    $safeBase = preg_replace('/[^a-zA-Z0-9_-]+/', '_', pathinfo($originalName, PATHINFO_FILENAME));
    $safeBase = trim((string)$safeBase, '_');
    if ($safeBase === '') {
        $safeBase = 'report';
    }
    $safeBase = substr($safeBase, 0, 60);

    $storedName = 'client_' . $clientId . '_' . $reportType . ($taxType !== '' ? '_' . $taxType : '')
        . '_' . bin2hex(random_bytes(8)) . '_' . $safeBase . '.pdf';
    $destPath = $uploadDir . DIRECTORY_SEPARATOR . $storedName;

    if (!move_uploaded_file((string)($file['tmp_name'] ?? ''), $destPath)) {
        throw new RuntimeException('Failed to save the uploaded report');
    }

    $relativePath = MONITORING_CLIENT_REPORT_RELATIVE_DIR . '/' . $storedName;
    $uploadedBy = (int)($sessionUser['id'] ?? 0);

    $insert = $conn->prepare(
        'INSERT INTO client_reports
            (Client_ID, report_type, tax_type, title, notes, filename, filepath, file_size, uploaded_by, email_status)
         VALUES
            (:client_id, :report_type, :tax_type, :title, :notes, :filename, :filepath, :file_size, :uploaded_by, :email_status)'
    );
    $insert->execute([
        ':client_id' => $clientId,
        ':report_type' => $reportType,
        ':tax_type' => $taxType,
        ':title' => $title,
        ':notes' => $notes,
        ':filename' => $originalName !== '' ? mb_substr($originalName, 0, 255) : $storedName,
        ':filepath' => $relativePath,
        ':file_size' => (int)$file['size'],
        ':uploaded_by' => $uploadedBy > 0 ? $uploadedBy : null,
        ':email_status' => 'pending',
    ]);
    $reportId = (int)$conn->lastInsertId();

    $reports = monitoring_client_report_fetch_rows($conn, ['report_id' => $reportId]);
    $report = $reports[0] ?? null;
    if ($report === null) {
        throw new RuntimeException('The report was saved but could not be read back');
    }

    $categoryLabel = $report['category_label'];

    // In-app notification first: it is the delivery the client is guaranteed,
    // and it must not depend on the mail server answering.
    $clientUserId = (int)($client['user_id'] ?? 0);
    if ($clientUserId <= 0) {
        $clientUserId = monitoring_client_report_resolve_client_user_id($conn, $clientId);
    }
    if ($clientUserId > 0) {
        $notificationMessage = 'A new ' . $categoryLabel . ' has been uploaded to your account';
        if (trim((string)$report['title']) !== '' && $report['title'] !== $categoryLabel) {
            $notificationMessage .= ': ' . $report['title'];
        }
        $notificationMessage .= '. Open Reports to view or download the PDF.';

        try {
            insertNotification($conn, $clientUserId, $uploadedBy > 0 ? $uploadedBy : null, 'client_report', $notificationMessage);
        } catch (Throwable $__) {
            // A failed notification insert must not undo a stored report.
        }
    }

    // Sent before the response so the uploader is told what actually happened to
    // the email. It is the slow part of this request - an SMTP handshake plus the
    // attachment - and that wait is deliberate: a delivery failure is worth
    // seeing straight away rather than discovering later in the Email column.
    $emailResult = monitoring_send_client_report_email($conn, $report, $destPath);
    monitoring_client_report_update_email_result($conn, $reportId, $emailResult);

    $report['email_status'] = !empty($emailResult['sent'])
        ? 'sent'
        : (!empty($emailResult['attempted']) ? 'failed' : 'skipped');
    $report['email_message'] = (string)($emailResult['message'] ?? '');

    monitoring_write_audit_log(
        $conn,
        $uploadedBy > 0 ? $uploadedBy : null,
        'Uploaded ' . $categoryLabel . ' for client #' . $clientId
    );

    monitoring_respond(201, [
        'success' => true,
        'message' => $categoryLabel . ' uploaded for ' . (trim((string)($client['name'] ?? '')) ?: 'the client') . '.',
        'report' => $report,
        'notified' => $clientUserId > 0,
        'email' => [
            'attempted' => (bool)($emailResult['attempted'] ?? false),
            'sent' => (bool)($emailResult['sent'] ?? false),
            'message' => (string)($emailResult['message'] ?? ''),
        ],
    ]);
} catch (Throwable $e) {
    if (isset($conn) && $conn instanceof PDO && $conn->inTransaction()) {
        $conn->rollBack();
    }
    if (isset($destPath) && is_string($destPath) && $destPath !== '' && is_file($destPath) && empty($reportId)) {
        @unlink($destPath);
    }
    error_log('client_report_upload error: ' . $e->getMessage());
    monitoring_respond(500, ['success' => false, 'message' => 'Server error']);
}
