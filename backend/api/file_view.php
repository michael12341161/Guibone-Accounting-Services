<?php
/**
 * Authenticated file server for everything under backend/uploads/.
 *
 * Direct web access to the uploads directory is denied (see uploads/.htaccess), so
 * this endpoint is the only way to read an uploaded file. Two rules are enforced:
 *
 *   1. The file must be registered in the database. Being present on disk is not
 *      enough - an unreferenced file is treated as not found.
 *   2. The caller must be allowed to see that specific file, resolved from whichever
 *      record owns it.
 *
 * Mirrors the checks in appointment_file.php, generalised to every upload category.
 */
require_once __DIR__ . '/../rate_limit.php';
monitoring_enforce_rate_limit();
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/connection-pdo.php';

monitoring_bootstrap_api(['GET', 'OPTIONS'], ['send_json_header' => false]);

function fail(int $code, string $message): void {
    http_response_code($code);
    header('Content-Type: application/json');
    echo json_encode([
        'success' => false,
        'message' => $message,
    ]);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    fail(405, 'Method not allowed');
}

$rawPath = isset($_GET['path']) ? trim((string)$_GET['path']) : '';
if ($rawPath === '') {
    fail(422, 'path is required');
}

if (preg_match('/[\x00-\x1F\x7F]/', $rawPath)) {
    fail(400, 'Invalid path');
}

$disposition = isset($_GET['disposition']) && strtolower(trim((string)$_GET['disposition'])) === 'attachment'
    ? 'attachment'
    : 'inline';

$requestedName = isset($_GET['name']) ? trim((string)$_GET['name']) : '';
if ($requestedName !== '') {
    $requestedName = preg_replace('/[^\w.\- ]+/u', '_', $requestedName);
}

// Accept the relative paths stored in the database, with or without a leading
// "backend/" prefix, and reject anything trying to climb out of the tree.
$normalized = str_replace('\\', '/', $rawPath);
$normalized = ltrim($normalized, '/');
if (stripos($normalized, 'backend/') === 0) {
    $normalized = substr($normalized, strlen('backend/'));
}
$normalized = preg_replace('#/+#', '/', $normalized);

if ($normalized === '' || strpos($normalized, '..') !== false) {
    fail(400, 'Invalid path');
}

if (stripos($normalized, 'uploads/') !== 0) {
    fail(403, 'Access denied');
}

$backendRoot = realpath(__DIR__ . '/..');
$uploadsRoot = $backendRoot !== false
    ? realpath($backendRoot . DIRECTORY_SEPARATOR . 'uploads')
    : false;
if ($backendRoot === false || $uploadsRoot === false) {
    fail(500, 'Upload directory is not available');
}

$fullPath = realpath($backendRoot . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $normalized));
$uploadsPrefix = rtrim($uploadsRoot, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR;
if ($fullPath === false || strpos($fullPath, $uploadsPrefix) !== 0 || !is_file($fullPath)) {
    fail(404, 'File not found');
}

// Everything past this point requires a signed-in user.
$sessionUser = monitoring_require_auth();
$conn->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

$segments = explode('/', $normalized);
$category = strtolower($segments[1] ?? '');
$storedName = basename($fullPath);

/** Resolve the client that owns a document, directly or through its appointment. */
function monitoring_document_owner_client_id(PDO $conn, string $path): ?int {
    $lookup = $conn->prepare(
        'SELECT appointment_id, Client_ID
           FROM documents
          WHERE filepath = :path
       ORDER BY Documents_ID DESC
          LIMIT 1'
    );
    $lookup->execute([':path' => $path]);
    $row = $lookup->fetch(PDO::FETCH_ASSOC);
    if (!$row) {
        return null;
    }

    $ownerClientId = isset($row['Client_ID']) && $row['Client_ID'] !== null ? (int)$row['Client_ID'] : 0;
    if ($ownerClientId <= 0 && (int)($row['appointment_id'] ?? 0) > 0) {
        $ownerLookup = $conn->prepare('SELECT Client_ID FROM appointment WHERE Appointment_ID = :id LIMIT 1');
        $ownerLookup->execute([':id' => (int)$row['appointment_id']]);
        $ownerClientId = (int)($ownerLookup->fetchColumn() ?: 0);
    }

    return $ownerClientId > 0 ? $ownerClientId : 0;
}

switch ($category) {
    // Avatars are shown next to names throughout the app (chat, lists, headers), so
    // any signed-in user may load one - but only if it is a registered avatar.
    case 'profile_images':
        $lookup = $conn->prepare(
            // One placeholder per branch of the UNION: native prepared
            // statements reject a repeated name.
            'SELECT 1 FROM user   WHERE Profile_Image = :user_path
              UNION ALL
             SELECT 1 FROM client WHERE Profile_Image = :client_path
              LIMIT 1'
        );
        $lookup->execute([
            ':user_path' => $normalized,
            ':client_path' => $normalized,
        ]);
        if (!$lookup->fetchColumn()) {
            fail(404, 'File not found');
        }
        break;

    case 'appointment_files':
    case 'client_files':
        $ownerClientId = monitoring_document_owner_client_id($conn, $normalized);
        if ($ownerClientId === null) {
            fail(404, 'File not found');
        }
        if ($ownerClientId <= 0) {
            monitoring_require_roles([MONITORING_ROLE_ADMIN, MONITORING_ROLE_SECRETARY], $sessionUser);
        } else {
            monitoring_require_client_access(
                $ownerClientId,
                [MONITORING_ROLE_ADMIN, MONITORING_ROLE_SECRETARY],
                $sessionUser
            );
        }
        break;

    // Audit and tax reports. The owning client may read their own; staff read any.
    case 'client_reports':
        try {
            $lookup = $conn->prepare(
                'SELECT Client_ID FROM client_reports WHERE filepath = :path ORDER BY Client_report_ID DESC LIMIT 1'
            );
            $lookup->execute([':path' => $normalized]);
            $row = $lookup->fetch(PDO::FETCH_ASSOC);
        } catch (Throwable $__) {
            // No report store yet means no registered report file to serve.
            $row = null;
        }
        if (!$row) {
            fail(404, 'File not found');
        }
        monitoring_require_client_access(
            (int)($row['Client_ID'] ?? 0),
            [MONITORING_ROLE_ADMIN, MONITORING_ROLE_SECRETARY],
            $sessionUser
        );
        break;

    case 'payment_receipts':
        $lookup = $conn->prepare(
            'SELECT Client_ID FROM payment WHERE screenshot = :path ORDER BY payment_ID DESC LIMIT 1'
        );
        $lookup->execute([':path' => $normalized]);
        $row = $lookup->fetch(PDO::FETCH_ASSOC);
        if (!$row) {
            fail(404, 'File not found');
        }
        monitoring_require_client_access(
            (int)($row['Client_ID'] ?? 0),
            [MONITORING_ROLE_ADMIN, MONITORING_ROLE_SECRETARY, MONITORING_ROLE_ACCOUNTANT],
            $sessionUser
        );
        break;

    // Step attachments live inside the JSON in client_services.Steps. Match on the
    // stored filename, which carries random bytes and survives JSON slash escaping.
    case 'task_step_files':
        $needle = '%' . addcslashes($storedName, '%_\\') . '%';
        $lookup = $conn->prepare(
            "SELECT Client_ID FROM client_services WHERE Steps LIKE :needle ESCAPE '\\\\' LIMIT 1"
        );
        $lookup->execute([':needle' => $needle]);
        $row = $lookup->fetch(PDO::FETCH_ASSOC);
        if (!$row) {
            fail(404, 'File not found');
        }
        monitoring_require_client_access(
            (int)($row['Client_ID'] ?? 0),
            [MONITORING_ROLE_ADMIN, MONITORING_ROLE_SECRETARY, MONITORING_ROLE_ACCOUNTANT],
            $sessionUser
        );
        break;

    default:
        fail(403, 'Access denied');
}

$filename = $requestedName !== '' ? $requestedName : $storedName;

$mimeType = 'application/octet-stream';
if (function_exists('finfo_open')) {
    $finfo = finfo_open(FILEINFO_MIME_TYPE);
    if ($finfo !== false) {
        $detected = finfo_file($finfo, $fullPath);
        if (is_string($detected) && trim($detected) !== '') {
            $mimeType = $detected;
        }
        finfo_close($finfo);
    }
} elseif (function_exists('mime_content_type')) {
    $detected = mime_content_type($fullPath);
    if (is_string($detected) && trim($detected) !== '') {
        $mimeType = $detected;
    }
}

$extension = strtolower(pathinfo($filename, PATHINFO_EXTENSION));
if ($extension === '') {
    $extension = strtolower(pathinfo($fullPath, PATHINFO_EXTENSION));
}
if ($mimeType === '' || $mimeType === 'application/octet-stream') {
    $fallbackMimeByExt = [
        'pdf' => 'application/pdf',
        'csv' => 'text/csv',
        'txt' => 'text/plain; charset=utf-8',
        'doc' => 'application/msword',
        'docx' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'xls' => 'application/vnd.ms-excel',
        'xlsx' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'zip' => 'application/zip',
        'jpg' => 'image/jpeg',
        'jpeg' => 'image/jpeg',
        'png' => 'image/png',
        'gif' => 'image/gif',
        'webp' => 'image/webp',
    ];
    if ($extension !== '' && isset($fallbackMimeByExt[$extension])) {
        $mimeType = $fallbackMimeByExt[$extension];
    }
}

$size = filesize($fullPath);
if ($size === false) {
    fail(500, 'Unable to read file');
}

$safeFilename = str_replace(['\\', '"'], ['\\\\', '\\"'], $filename);
header('Content-Type: ' . $mimeType);
header('Content-Length: ' . (string)$size);
header('X-Content-Type-Options: nosniff');
header('Cache-Control: private, max-age=0, must-revalidate');
if ($disposition === 'attachment') {
    header('Content-Disposition: attachment; filename="' . $safeFilename . '"');
} else {
    header('Content-Disposition: inline');
}

readfile($fullPath);
exit;
