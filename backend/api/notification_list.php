<?php
require_once __DIR__ . '/../rate_limit.php';
monitoring_enforce_rate_limit();
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/connection-pdo.php';
require_once __DIR__ . '/../monitor_throttle.php';
require_once __DIR__ . '/notification_query.php';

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
    $conn->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    if (session_status() === PHP_SESSION_ACTIVE) {
        session_write_close();
    }

    $userId = isset($sessionUser['id']) ? (int)$sessionUser['id'] : 0;
    if ($userId <= 0) {
        respond(401, ['success' => false, 'message' => 'Authentication is required.']);
    }

    // These monitors scan every task and appointment, so they are throttled instead of
    // running on each poll. The write paths (task create/update, appointment list) still
    // run them directly, so a freshly changed record is never left waiting on the window.
    $clientId = (int)($sessionUser['client_id'] ?? 0);

    try {
        if (monitoring_monitor_should_run('task_deadline')) {
            monitoring_run_task_deadline_monitor($conn);
        }
    } catch (Throwable $__) {
        // Do not block notification fetches if deadline monitoring encounters an issue.
    }
    try {
        if (monitoring_monitor_should_run('business_permit_expiry')) {
            monitoring_run_business_permit_expiry_monitor($conn);
        }
    } catch (Throwable $__) {
        // Do not block notification fetches if business permit expiry monitoring encounters an issue.
    }

    try {
        if (monitoring_monitor_should_run('payment_deadline:' . ($clientId > 0 ? $clientId : 'all'))) {
            $appointmentIds = monitoring_payment_deadline_fetch_monitor_appointment_ids($conn, $clientId > 0 ? $clientId : null);
            monitoring_run_payment_deadline_monitor($conn, $appointmentIds);
        }
    } catch (Throwable $__) {
        // Do not block notification fetches if payment deadline monitoring encounters an issue.
    }

    $rows = monitoring_fetch_current_notifications($conn, $userId);

    respond(200, [
        'success' => true,
        'notifications' => $rows,
        'unread_count' => monitoring_count_unread_notifications($rows),
    ]);
} catch (Throwable $e) {
    error_log('notification_list error: ' . $e->getMessage());
    respond(500, ['success' => false, 'message' => 'Server error']);
}
