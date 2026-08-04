<?php
require_once __DIR__ . '/../rate_limit.php';
monitoring_enforce_rate_limit();
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/connection-pdo.php';
require_once __DIR__ . '/announcement_audience_helpers.php';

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
    monitoring_require_roles([MONITORING_ROLE_ADMIN, MONITORING_ROLE_SECRETARY]);
    $conn->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

    $raw = file_get_contents('php://input');
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        respond(400, ['success' => false, 'message' => 'Invalid JSON payload']);
    }

    $id = isset($data['id']) ? (int)$data['id'] : 0;
    $title = isset($data['title']) ? trim((string)$data['title']) : '';
    $description = isset($data['description']) ? trim((string)$data['description']) : '';
    $startDate = isset($data['start_date']) ? trim((string)$data['start_date']) : '';
    $endDate = isset($data['end_date']) ? trim((string)$data['end_date']) : '';

    if ($id <= 0 || $title === '' || $description === '') {
        respond(422, ['success' => false, 'message' => 'ID, title and description are required.']);
    }

    $startDate = $startDate !== '' ? $startDate : null;
    $endDate = $endDate !== '' ? $endDate : null;
    $audience = monitoring_announcement_normalize_audience($data['audience'] ?? null);

    $params = [
        ':t' => $title,
        ':d' => $description,
        ':sd' => $startDate,
        ':ed' => $endDate,
        ':id' => $id,
    ];

    if (monitoring_announcements_have_audience_column($conn)) {
        $params[':au'] = $audience;
        $sql = 'UPDATE announcements
                SET title = :t, description = :d, audience = :au, start_date = :sd, end_date = :ed
                WHERE announcement_ID = :id';
    } else {
        $audience = MONITORING_ANNOUNCEMENT_AUDIENCE_ALL;
        $sql = 'UPDATE announcements
                SET title = :t, description = :d, start_date = :sd, end_date = :ed
                WHERE announcement_ID = :id';
    }

    $stmt = $conn->prepare($sql);
    $stmt->execute($params);

    respond(200, [
        'success' => true,
        'audience' => $audience,
        'audience_label' => monitoring_announcement_audience_label($audience),
    ]);
} catch (Throwable $e) {
    error_log('announcement_update error: ' . $e->getMessage());
    respond(500, ['success' => false, 'message' => 'Server error']);
}
