<?php
require_once __DIR__ . '/../rate_limit.php';
monitoring_enforce_rate_limit();
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/connection-pdo.php';
require_once __DIR__ . '/audit_logs_helper.php';

monitoring_bootstrap_api(['POST', 'OPTIONS']);

function respond($code, $payload) {
    http_response_code($code);
    echo json_encode($payload);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    respond(405, ['success' => false, 'message' => 'Method not allowed']);
}

try {
    // Same gate as announcement_create.php and announcement_update.php.
    $sessionUser = monitoring_require_roles([MONITORING_ROLE_ADMIN, MONITORING_ROLE_SECRETARY]);
    $conn->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

    $raw = file_get_contents('php://input');
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        respond(400, ['success' => false, 'message' => 'Invalid JSON payload']);
    }

    $id = isset($data['id']) ? (int)$data['id'] : 0;
    if ($id <= 0) {
        respond(422, ['success' => false, 'message' => 'A valid announcement ID is required.']);
    }

    // Read the title before deleting so the audit entry can name what was
    // removed; the row is gone by the time the log is written.
    $lookup = $conn->prepare('SELECT title FROM announcements WHERE announcement_ID = :id');
    $lookup->execute([':id' => $id]);
    $title = $lookup->fetchColumn();

    if ($title === false) {
        // The announcement is already gone. Deleting is idempotent so a repeated
        // click, or two users deleting at once, still reports success - the
        // caller refetches the list afterwards and sees the true state either
        // way. Failing here would surface a misleading error for a no-op.
        respond(200, ['success' => true, 'deleted' => 0]);
    }

    $stmt = $conn->prepare('DELETE FROM announcements WHERE announcement_ID = :id');
    $stmt->execute([':id' => $id]);
    $deleted = (int)$stmt->rowCount();

    if ($deleted > 0) {
        // Deletion is irreversible and no other table references announcements,
        // so the audit trail is the only remaining record that it existed.
        monitoring_write_audit_log(
            $conn,
            (int)($sessionUser['id'] ?? 0),
            'Announcement deleted: ' . trim((string)$title)
        );
    }

    respond(200, ['success' => true, 'deleted' => $deleted]);
} catch (Throwable $e) {
    error_log('announcement_delete error: ' . $e->getMessage());
    respond(500, ['success' => false, 'message' => 'Server error']);
}
