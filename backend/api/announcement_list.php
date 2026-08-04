<?php
require_once __DIR__ . '/../rate_limit.php';
monitoring_enforce_rate_limit();
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/connection-pdo.php';
require_once __DIR__ . '/announcement_audience_helpers.php';

monitoring_bootstrap_api(['GET', 'OPTIONS']);

function respond($code, $payload) {
    http_response_code($code);
    echo json_encode($payload);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    respond(405, ['success' => false, 'message' => 'Method not allowed']);
}

try {
    $sessionUser = monitoring_require_auth();
    // Read-only endpoint: drop the session lock so concurrent polls do not serialise.
    monitoring_release_session_lock();
    $conn->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

    $hasAudience = monitoring_announcements_have_audience_column($conn);
    $audienceSelect = $hasAudience ? 'audience' : "'" . MONITORING_ANNOUNCEMENT_AUDIENCE_ALL . "' AS audience";

    $stmt = $conn->query(
        'SELECT announcement_ID AS id, title, description, ' . $audienceSelect . ', start_date, end_date, created_by, created_at
         FROM announcements
         ORDER BY created_at DESC, announcement_ID DESC'
    );
    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];

    // Filtered here rather than in the browser: a client must never receive an
    // employee-only announcement, not merely be trusted to hide it.
    $roleId = (int)($sessionUser['role_id'] ?? 0);
    $canManage = monitoring_announcement_audience_can_manage($roleId);

    $announcements = [];
    foreach ($rows as $row) {
        $audience = monitoring_announcement_normalize_audience($row['audience'] ?? null);
        if (!$canManage && !monitoring_announcement_audience_visible_to($audience, $roleId)) {
            continue;
        }

        $row['audience'] = $audience;
        $row['audience_label'] = monitoring_announcement_audience_label($audience);
        $announcements[] = $row;
    }

    respond(200, ['success' => true, 'announcements' => $announcements]);
} catch (Throwable $e) {
    error_log('announcement_list error: ' . $e->getMessage());
    respond(500, ['success' => false, 'message' => 'Server error']);
}
