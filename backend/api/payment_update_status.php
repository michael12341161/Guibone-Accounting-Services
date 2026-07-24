<?php
require_once __DIR__ . '/../rate_limit.php';
monitoring_enforce_rate_limit();
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/connection-pdo.php';
require_once __DIR__ . '/payment_deadline_monitor.php';

monitoring_bootstrap_api(['POST', 'OPTIONS']);

function respond($code, $payload) {
    http_response_code($code);
    echo json_encode($payload);
    exit;
}

function normalizePaymentStatusInput(string $value): string
{
    $normalized = strtolower(trim($value));
    $normalized = str_replace(['_', '-'], ' ', $normalized);
    $normalized = preg_replace('/\s+/', ' ', (string)$normalized);
    $compact = str_replace(' ', '', (string)$normalized);

    if ($normalized === 'approved' || $normalized === 'complete' || $normalized === 'completed') {
        return 'paid';
    }
    if ($normalized === 'rejected' || $normalized === 'declined' || $normalized === 'decline') {
        return 'reject';
    }
    if ($compact === 'duetoday') {
        return 'due today';
    }
    if ($compact === 'lastdayextension' || $normalized === 'extension') {
        return 'last day extension';
    }

    return trim((string)$normalized);
}

function normalizePaymentReviewNote($value): string
{
    $note = str_replace("\0", '', (string)$value);
    $note = str_replace(["\r\n", "\r"], "\n", $note);
    $note = preg_replace('/[ \t]+/', ' ', $note);
    $note = preg_replace('/\n{3,}/', "\n\n", (string)$note);
    $note = trim((string)$note);

    if (strlen($note) > 1000) {
        $note = substr($note, 0, 1000);
    }

    return $note;
}

function ensurePaymentStatusName(PDO $conn, string $statusName): void
{
    $name = trim($statusName);
    if ($name === '') {
        return;
    }

    try {
        $stmt = $conn->prepare(
            'INSERT IGNORE INTO status (Status_group, Status_name)
             VALUES ("PAYMENT", :status_name)'
        );
        $stmt->execute([':status_name' => $name]);
    } catch (Throwable $__) {
        // Status validation below will report unsupported configuration if insert is unavailable.
    }
}

function resolvePaymentStatusRecord(PDO $conn, string $statusInput): ?array
{
    $normalized = normalizePaymentStatusInput($statusInput);
    $candidates = [];

    if ($normalized === 'pending') {
        $candidates = ['Pending'];
    } elseif ($normalized === 'due today' || $normalized === 'duetoday' || $normalized === 'due_today') {
        $candidates = ['Due Today'];
    } elseif ($normalized === 'last day extension' || $normalized === 'lastdayextension' || $normalized === 'last_day_extension') {
        $candidates = ['Last Day Extension'];
    } elseif ($normalized === 'penalty') {
        $candidates = ['Penalty'];
    } elseif ($normalized === 'processing') {
        $candidates = ['Processing'];
    } elseif ($normalized === 'paid') {
        $candidates = ['Paid'];
    } elseif ($normalized === 'reject') {
        $candidates = ['Reject', 'Rejected', 'Declined'];
    }

    if (empty($candidates)) {
        return null;
    }

    if (($candidates[0] ?? '') === 'Last Day Extension') {
        ensurePaymentStatusName($conn, $candidates[0]);
    }

    $statusId = monitoring_resolve_status_id($conn, 'PAYMENT', $candidates);
    if ($statusId === null || $statusId <= 0) {
        return null;
    }

    $stmt = $conn->prepare(
        'SELECT Status_name
         FROM status
         WHERE Status_id = :status_id
         LIMIT 1'
    );
    $stmt->execute([':status_id' => $statusId]);
    $statusName = trim((string)($stmt->fetchColumn() ?: ''));

    return [
        'id' => $statusId,
        'name' => $statusName !== '' ? $statusName : $candidates[0],
    ];
}

function fetchPaymentRecord(PDO $conn, int $paymentId): ?array
{
    if ($paymentId <= 0) {
        return null;
    }

    $stmt = $conn->prepare(
        'SELECT p.payment_ID,
                p.Client_ID,
                p.appointment_ID,
                p.payment_type_ID,
                p.screenshot,
                p.reference_number,
                p.Status_ID,
                p.action_by,
                p.Date,
                pt.type_name AS payment_method_name,
                st.Status_name AS status_name
         FROM payment p
         LEFT JOIN payment_type pt ON pt.payment_type_ID = p.payment_type_ID
         LEFT JOIN status st ON st.Status_id = p.Status_ID
         WHERE p.payment_ID = :payment_id
         LIMIT 1'
    );
    $stmt->execute([':payment_id' => $paymentId]);

    $row = $stmt->fetch(PDO::FETCH_ASSOC) ?: null;
    return $row ?: null;
}

function formatPaymentRecord(array $row): array
{
    return [
        'id' => isset($row['payment_ID']) ? (int)$row['payment_ID'] : null,
        'client_id' => isset($row['Client_ID']) ? (int)$row['Client_ID'] : null,
        'appointment_id' => isset($row['appointment_ID']) && $row['appointment_ID'] !== null ? (int)$row['appointment_ID'] : null,
        'payment_type_id' => isset($row['payment_type_ID']) ? (int)$row['payment_type_ID'] : null,
        'payment_method_name' => trim((string)($row['payment_method_name'] ?? '')) ?: null,
        'screenshot' => trim((string)($row['screenshot'] ?? '')) ?: null,
        'reference_number' => trim((string)($row['reference_number'] ?? '')) ?: null,
        'status_id' => isset($row['Status_ID']) ? (int)$row['Status_ID'] : null,
        'status_name' => trim((string)($row['status_name'] ?? '')) ?: null,
        'action_by' => isset($row['action_by']) && $row['action_by'] !== null ? (int)$row['action_by'] : null,
        'date' => trim((string)($row['Date'] ?? '')) ?: null,
    ];
}

try {
    $requestMethod = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? ''));
    if ($requestMethod !== 'POST') {
        respond(405, ['success' => false, 'message' => 'Method not allowed.']);
    }

    $sessionUser = monitoring_require_auth();
    $conn->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

    if (!monitoring_user_has_role_or_any_module_access(
        $conn,
        $sessionUser,
        [MONITORING_ROLE_ADMIN, MONITORING_ROLE_SECRETARY],
        ['payment', 'appointments', 'reports', ['module' => 'tasks', 'action' => 'client-appointments']]
    )) {
        monitoring_auth_respond(403, ['success' => false, 'message' => 'Access denied.']);
    }

    $raw = file_get_contents('php://input');
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        respond(400, ['success' => false, 'message' => 'Invalid JSON payload.']);
    }

    $paymentIdRaw = trim((string)($data['payment_id'] ?? ''));
    if ($paymentIdRaw === '' || !ctype_digit($paymentIdRaw)) {
        respond(422, ['success' => false, 'message' => 'payment_id is required.']);
    }

    $statusInput = trim((string)($data['status'] ?? $data['payment_status'] ?? ''));
    if ($statusInput === '') {
        respond(422, ['success' => false, 'message' => 'status is required.']);
    }

    monitoring_require_schema_columns(
        $conn,
        'payment',
        ['payment_ID', 'Client_ID', 'appointment_ID', 'payment_type_ID', 'screenshot', 'reference_number', 'Status_ID', 'action_by', 'Date'],
        'payment status update'
    );
    monitoring_require_schema_columns(
        $conn,
        'status',
        ['Status_id', 'Status_group', 'Status_name'],
        'payment status update'
    );

    $paymentId = (int)$paymentIdRaw;
    $paymentRow = fetchPaymentRecord($conn, $paymentId);
    if ($paymentRow === null) {
        respond(404, ['success' => false, 'message' => 'Payment record not found.']);
    }

    $nextStatus = resolvePaymentStatusRecord($conn, $statusInput);
    if ($nextStatus === null) {
        respond(422, ['success' => false, 'message' => 'Unsupported payment status.']);
    }

    $previousStatusName = trim((string)($paymentRow['status_name'] ?? ''));
    $previousStatusKey = normalizePaymentStatusInput($previousStatusName);
    $nextStatusKey = normalizePaymentStatusInput((string)($nextStatus['name'] ?? ''));
    if (in_array($previousStatusKey, ['paid', 'reject'], true) && $previousStatusKey !== $nextStatusKey) {
        $currentStatusLabel = $previousStatusKey === 'paid' ? 'paid' : 'rejected';
        respond(409, [
            'success' => false,
            'message' => 'Payment is already ' . $currentStatusLabel . '. Review actions are disabled for completed payments.',
            'payment' => formatPaymentRecord($paymentRow),
        ]);
    }

    $reviewNote = '';
    if ($nextStatusKey === 'reject' && $previousStatusKey !== 'reject') {
        $reviewNote = normalizePaymentReviewNote(
            $data['rejection_reason'] ?? $data['reject_reason'] ?? $data['reason'] ?? $data['note'] ?? ''
        );
        if ($reviewNote === '') {
            respond(422, ['success' => false, 'message' => 'Rejection reason is required.']);
        }
    }

    $update = $conn->prepare(
        'UPDATE payment
         SET Status_ID = :status_id,
             action_by = :action_by
         WHERE payment_ID = :payment_id
         LIMIT 1'
    );
    $update->execute([
        ':status_id' => $nextStatus['id'],
        ':action_by' => isset($sessionUser['id']) ? (int)$sessionUser['id'] : null,
        ':payment_id' => $paymentId,
    ]);

    $updatedRow = fetchPaymentRecord($conn, $paymentId);
    if ($updatedRow === null) {
        respond(404, ['success' => false, 'message' => 'Payment record not found after update.']);
    }

    $updatedStatusName = trim((string)($updatedRow['status_name'] ?? $nextStatus['name'] ?? ''));
    $statusKey = normalizePaymentStatusInput($updatedStatusName !== '' ? $updatedStatusName : (string)($nextStatus['name'] ?? ''));
    $statusChanged = $previousStatusKey !== $statusKey;
    $paymentNotification = null;
    if (monitoring_payment_deadline_is_notifiable_payment_status($updatedStatusName)) {
        try {
            $paymentNotification = monitoring_payment_deadline_notify_payment_status(
                $conn,
                $paymentId,
                $updatedStatusName,
                [],
                true,
                isset($sessionUser['id']) ? (int)$sessionUser['id'] : null,
                true
            );
        } catch (Throwable $__) {
            $paymentNotification = null;
        }
    }

    $paymentStatusEmail = null;
    if ($statusChanged && monitoring_payment_deadline_is_review_result_status($updatedStatusName)) {
        try {
            $paymentStatusEmail = monitoring_payment_deadline_send_review_status_email(
                $conn,
                $paymentId,
                $updatedStatusName,
                $reviewNote
            );
        } catch (Throwable $__) {
            $paymentStatusEmail = [
                'attempted' => true,
                'sent' => false,
                'message' => 'Payment status email could not be sent.',
            ];
        }
    }

    $message = 'Payment status updated successfully.';
    if ($statusKey === 'paid') {
        $message = 'Payment marked as paid.';
    } elseif ($statusKey === 'reject') {
        $message = 'Payment rejected successfully.';
    } elseif ($statusKey === 'processing') {
        $message = 'Payment status updated to processing.';
    }

    if (is_array($paymentStatusEmail)) {
        if (!empty($paymentStatusEmail['sent'])) {
            $message .= ' Email sent to the client.';
        } elseif (trim((string)($paymentStatusEmail['message'] ?? '')) !== '') {
            $message .= ' ' . trim((string)$paymentStatusEmail['message']);
        }
    }

    respond(200, [
        'success' => true,
        'message' => $message,
        'payment' => formatPaymentRecord($updatedRow),
        'payment_notification' => $paymentNotification,
        'payment_email' => $paymentStatusEmail,
    ]);
} catch (Throwable $e) {
    error_log('payment_update_status error: ' . $e->getMessage());
    respond(500, ['success' => false, 'message' => 'Server error']);
}
