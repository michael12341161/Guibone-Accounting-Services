<?php
require_once __DIR__ . '/../rate_limit.php';
monitoring_enforce_rate_limit();
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/connection-pdo.php';
require_once __DIR__ . '/appointment_email_helpers.php';

monitoring_bootstrap_api(['POST', 'OPTIONS']);

function respond($code, $payload) {
    http_response_code($code);
    echo json_encode($payload);
    exit;
}

function quoteIdentifier(string $name): string {
    return '`' . str_replace('`', '``', $name) . '`';
}

function upsertConsultationMetaLine(string $description, string $key, string $value): string {
    $normalizedDescription = str_replace(["\r\n", "\r"], "\n", $description);
    $pattern = '/^\s*\[' . preg_quote($key, '/') . '\]\s*[^\n]*\n?/im';
    $withoutKey = preg_replace($pattern, '', $normalizedDescription);
    $withoutKey = trim((string)preg_replace("/\n{3,}/", "\n\n", (string)$withoutKey));
    $trimmedValue = trim($value);

    if ($trimmedValue === '') {
        return $withoutKey;
    }

    $nextLine = '[' . $key . '] ' . $trimmedValue;
    return $withoutKey === '' ? $nextLine : $withoutKey . "\n" . $nextLine;
}

function normalizeSchedulingStatus(string $statusName): string {
    $key = strtolower(trim($statusName));
    $aliasMap = [
        'approve' => 'approved',
        'approved' => 'approved',
        'active' => 'approved',
        'started' => 'approved',
        'in progress' => 'approved',
        'complete' => 'approved',
        'completed' => 'approved',
        'done' => 'approved',
        'reject' => 'rejected',
        'rejected' => 'rejected',
        'decline' => 'rejected',
        'declined' => 'rejected',
        'cancel' => 'rejected',
        'cancelled' => 'rejected',
        'canceled' => 'rejected',
        'pending' => 'pending',
        'not started' => 'pending',
        'reschedule' => 'reschedule',
        'rescheduled' => 'reschedule',
    ];
    return isset($aliasMap[$key]) ? $aliasMap[$key] : $key;
}

function resolveConsultationActionColumn(PDO $conn): ?string {
    static $cached = null;
    if ($cached !== null) {
        return $cached !== '' ? $cached : null;
    }

    foreach (['action_by', 'User_ID'] as $column) {
        try {
            $stmt = $conn->prepare('SHOW COLUMNS FROM `consultation` LIKE :column');
            $stmt->execute([':column' => $column]);
            if ($stmt->fetch(PDO::FETCH_ASSOC)) {
                $cached = $column;
                return $cached;
            }
        } catch (Throwable $__) {
            // Try the next candidate.
        }
    }

    $cached = '';
    return null;
}

function resolveConsultationPendingStatusIds(PDO $conn): array {
    static $cached = null;
    if ($cached !== null) {
        return $cached;
    }

    $ids = [];
    try {
        $stmt = $conn->query(
            'SELECT Status_id
             FROM status
             WHERE Status_group = "CONSULTATION"
               AND LOWER(Status_name) IN ("pending", "not started")'
        );
        while (($value = $stmt->fetchColumn()) !== false) {
            $id = (int)$value;
            if ($id > 0) {
                $ids[] = $id;
            }
        }
    } catch (Throwable $__) {
        // Fall back to defaults below.
    }

    if (!$ids) {
        $ids[] = 15;
    }

    $cached = array_values(array_unique(array_filter($ids, static fn ($id) => (int)$id > 0)));
    return $cached;
}

function mapSchedulingCandidates(string $statusName): array {
    $canonical = normalizeSchedulingStatus($statusName);

    if ($canonical === 'approved') {
        return ['Approved', 'Active', 'Started', 'In Progress'];
    }
    if ($canonical === 'rejected') {
        return ['Reject', 'Rejected', 'Declined', 'Cancelled'];
    }
    if ($canonical === 'pending') {
        return ['Not Started', 'Pending'];
    }
    return [$statusName];
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    respond(405, ['success' => false, 'message' => 'Method not allowed']);
}

try {
    $sessionUser = monitoring_require_auth();
    $conn->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

    $raw = file_get_contents('php://input');
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        respond(400, ['success' => false, 'message' => 'Invalid JSON body']);
    }

    $schedulingId = isset($data['scheduling_id']) ? (int)$data['scheduling_id'] : 0;
    if ($schedulingId <= 0 && isset($data['consultation_id'])) {
        $schedulingId = (int)$data['consultation_id'];
    }
    if ($schedulingId <= 0 && isset($data['Consultation_ID'])) {
        $schedulingId = (int)$data['Consultation_ID'];
    }
    if ($schedulingId <= 0 && isset($data['Scheduling_ID'])) {
        $schedulingId = (int)$data['Scheduling_ID'];
    }
    if ($schedulingId <= 0 && isset($data['id'])) {
        $schedulingId = (int)$data['id'];
    }
    $status = isset($data['status']) ? trim((string)$data['status']) : '';
    if ($status === '' && isset($data['Status'])) {
        $status = trim((string)$data['Status']);
    }
    $reason = isset($data['reason']) ? trim((string)$data['reason']) : '';
    $reason = trim((string)preg_replace('/[\r\n]+/', ' ', $reason));

    if ($schedulingId <= 0) {
        respond(400, ['success' => false, 'message' => 'scheduling_id is required']);
    }
    if ($status === '') {
        respond(400, ['success' => false, 'message' => 'status is required']);
    }
    if (strlen($reason) > 500) {
        respond(422, ['success' => false, 'message' => 'reason must be 500 characters or fewer']);
    }
    if (normalizeSchedulingStatus($status) === 'rejected' && $reason === '') {
        respond(422, [
            'success' => false,
            'message' => 'Please provide a reason for rejecting this consultation request.',
        ]);
    }

    $candidates = mapSchedulingCandidates($status);
    $candidates[] = $status;
    $candidates = array_values(array_unique(array_map('trim', $candidates)));

    $statusId = 0;
    $lookup = $conn->prepare(
        'SELECT Status_id
         FROM status
         WHERE Status_group = "CONSULTATION"
           AND LOWER(Status_name) = LOWER(:name)
         LIMIT 1'
    );
    foreach ($candidates as $candidate) {
        if ($candidate === '') {
            continue;
        }
        $lookup->execute([':name' => $candidate]);
        $id = (int)($lookup->fetchColumn() ?: 0);
        if ($id > 0) {
            $statusId = $id;
            break;
        }
    }

    if ($statusId <= 0) {
        $fallback = [
            'pending' => 15,
            'not started' => 15,
            'approve' => 14,
            'approved' => 14,
            'active' => 14,
            'started' => 14,
            'in progress' => 14,
            'complete' => 14,
            'completed' => 14,
            'done' => 14,
            'reject' => 16,
            'rejected' => 16,
            'decline' => 16,
            'declined' => 16,
            'cancel' => 16,
            'cancelled' => 16,
            'canceled' => 16,
        ];
        $key = strtolower(trim($status));
        $statusId = isset($fallback[$key]) ? (int)$fallback[$key] : 0;
    }

    if ($statusId <= 0) {
        respond(422, ['success' => false, 'message' => 'Unknown status: ' . $status]);
    }

    $ownerStmt = $conn->prepare(
        'SELECT c.Client_ID,
                c.Status_ID,
                c.Description,
                c.Date,
                s.Status_name AS current_status_name,
                CONCAT_WS(" ", cl.First_name, cl.Middle_name, cl.Last_name) AS client_name,
                COALESCE(NULLIF(TRIM(u.Email), ""), NULLIF(TRIM(cl.Email), "")) AS client_email,
                COALESCE(NULLIF(TRIM(sv.Name), ""), "Consultation") AS service_name
         FROM consultation c
         LEFT JOIN status s
           ON s.Status_id = c.Status_ID
          AND s.Status_group = "CONSULTATION"
         LEFT JOIN client cl ON cl.Client_ID = c.Client_ID
         LEFT JOIN user u ON u.User_id = cl.User_id
         LEFT JOIN services_type sv ON sv.Services_type_Id = c.Services_type_Id
         WHERE c.Consultation_ID = :id
         LIMIT 1'
    );
    $ownerStmt->execute([':id' => $schedulingId]);
    $ownerRow = $ownerStmt->fetch(PDO::FETCH_ASSOC);
    if (!$ownerRow) {
        respond(404, ['success' => false, 'message' => 'Scheduling request not found']);
    }
    monitoring_require_client_access((int)($ownerRow['Client_ID'] ?? 0), [MONITORING_ROLE_ADMIN, MONITORING_ROLE_SECRETARY]);

    $normalizedStatus = normalizeSchedulingStatus($status);
    $currentStatus = normalizeSchedulingStatus((string)($ownerRow['current_status_name'] ?? ''));
    // A rescheduled request is still waiting on a decision, so it stays actionable.
    $isPendingConsultation =
        $currentStatus === 'pending' ||
        $currentStatus === 'reschedule' ||
        in_array((int)($ownerRow['Status_ID'] ?? 0), resolveConsultationPendingStatusIds($conn), true);

    if (($normalizedStatus === 'approved' || $normalizedStatus === 'rejected') && !$isPendingConsultation) {
        respond(409, [
            'success' => false,
            'message' => 'Only pending or rescheduled consultation requests can be approved or rejected.',
        ]);
    }

    $actionColumn = resolveConsultationActionColumn($conn);
    $currentDescription = (string)($ownerRow['Description'] ?? '');
    // Keep the rejection reason on the record itself, not just in the email, and
    // clear it again if the request is later approved or reopened as pending.
    $nextDescription = upsertConsultationMetaLine(
        $currentDescription,
        'Reject_Reason',
        $normalizedStatus === 'rejected' ? $reason : ''
    );

    $params = [
        ':sid' => $statusId,
        ':id' => $schedulingId,
    ];
    $sql = 'UPDATE consultation SET Status_ID = :sid';

    if ($nextDescription !== $currentDescription) {
        $sql .= ', Description = :descr';
        $params[':descr'] = $nextDescription;
    }

    if ($actionColumn !== null) {
        if ($normalizedStatus === 'approved' || $normalizedStatus === 'rejected') {
            $sql .= ', ' . quoteIdentifier($actionColumn) . ' = :action_by';
            $params[':action_by'] = (int)($sessionUser['id'] ?? 0) > 0 ? (int)$sessionUser['id'] : null;
        } elseif ($normalizedStatus === 'pending') {
            $sql .= ', ' . quoteIdentifier($actionColumn) . ' = NULL';
        }
    }

    $sql .= ' WHERE Consultation_ID = :id';
    $update = $conn->prepare($sql);
    $update->execute($params);

    if ($update->rowCount() < 1) {
        $check = $conn->prepare('SELECT Consultation_ID FROM consultation WHERE Consultation_ID = :id LIMIT 1');
        $check->execute([':id' => $schedulingId]);
        if (!$check->fetch(PDO::FETCH_ASSOC)) {
            respond(404, ['success' => false, 'message' => 'Scheduling request not found']);
        }
    }

    $emailNotification = null;
    $statusMessage = 'Consultation updated successfully.';

    if ($normalizedStatus === 'approved' || $normalizedStatus === 'rejected') {
        $emailNotification = monitoring_send_appointment_client_email($conn, [
            'record_label' => 'Consultation',
            'client_email' => $ownerRow['client_email'] ?? '',
            'client_name' => $ownerRow['client_name'] ?? '',
            'service_name' => $ownerRow['service_name'] ?? '',
            'date' => $ownerRow['Date'] ?? '',
            'time' => monitoring_appointment_email_meta_value($nextDescription, 'Time'),
            'reason' => $normalizedStatus === 'rejected' ? $reason : '',
        ], $normalizedStatus);

        $statusMessage = $normalizedStatus === 'approved'
            ? 'Consultation approved successfully.'
            : 'Consultation rejected successfully.';
        if (is_array($emailNotification) && trim((string)($emailNotification['message'] ?? '')) !== '') {
            $statusMessage .= ' ' . trim((string)$emailNotification['message']);
        }
    }

    respond(200, [
        'success' => true,
        'message' => $statusMessage,
        'email_notification' => $emailNotification,
    ]);
} catch (Throwable $e) {
    error_log('scheduling_update_status error: ' . $e->getMessage());
    respond(500, ['success' => false, 'message' => 'Failed to update scheduling status']);
}
