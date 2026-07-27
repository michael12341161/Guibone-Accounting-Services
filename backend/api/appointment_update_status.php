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

function appointmentStatusHasDescriptionColumn(PDO $conn): bool {
    static $cached = null;
    if ($cached !== null) {
        return $cached;
    }

    try {
        $check = $conn->query("SHOW COLUMNS FROM appointment LIKE 'Description'");
        $cached = (bool)($check && $check->fetch(PDO::FETCH_ASSOC));
    } catch (Throwable $e) {
        $cached = false;
    }

    return $cached;
}

function upsertAppointmentStatusMetaLine(string $description, string $key, string $value): string {
    $normalizedDescription = str_replace(["\r\n", "\r"], "\n", (string)$description);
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

function normalizeAppointmentStatus(string $statusInput): string {
    $value = strtolower(trim($statusInput));
    $aliases = [
        'approve' => 'approved',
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
        'cancelled' => 'rejected',
        'canceled' => 'rejected',
        'not started' => 'pending',
    ];
    return isset($aliases[$value]) ? $aliases[$value] : $value;
}

function resolveAppointmentActionColumn(PDO $conn): ?string {
    static $cached = null;
    if ($cached !== null) {
        return $cached !== '' ? $cached : null;
    }

    foreach (['action_by', 'User_ID'] as $column) {
        try {
            $stmt = $conn->prepare('SHOW COLUMNS FROM `appointment` LIKE :column');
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

function resolveAppointmentPendingStatusIds(PDO $conn): array {
    static $cached = null;
    if ($cached !== null) {
        return $cached;
    }

    $ids = [];
    try {
        $stmt = $conn->query(
            'SELECT Status_id
             FROM status
             WHERE Status_group = "APPOINTMENT"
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
        $fallbackId = resolveAppointmentStatusId($conn, 'pending');
        if ($fallbackId > 0) {
            $ids[] = $fallbackId;
        }
    }

    $cached = array_values(array_unique($ids));
    return $cached;
}

function resolveAppointmentStatusId(PDO $conn, string $statusInput): int {
    $normalized = normalizeAppointmentStatus($statusInput);

    $candidates = [$statusInput];
    if ($normalized === 'approved') {
        $candidates = ['Approved', 'Active', 'Started', 'In Progress'];
    } elseif ($normalized === 'rejected') {
        $candidates = ['Reject', 'Rejected', 'Declined', 'Cancelled'];
    } elseif ($normalized === 'pending' || $normalized === 'not started') {
        $candidates = ['Pending', 'Not Started'];
    }

    $stmt = $conn->prepare(
        'SELECT Status_id
         FROM status
         WHERE Status_group = "APPOINTMENT"
           AND LOWER(Status_name) = LOWER(:n)
         LIMIT 1'
    );

    foreach ($candidates as $candidate) {
        $candidate = trim((string)$candidate);
        if ($candidate === '') {
            continue;
        }
        $stmt->execute([':n' => $candidate]);
        $id = (int)($stmt->fetchColumn() ?: 0);
        if ($id > 0) {
            return $id;
        }
    }

    $fallback = [
        'pending' => 6,
        'approved' => 7,
        'rejected' => 8,
    ];
    return isset($fallback[$normalized]) ? (int)$fallback[$normalized] : 0;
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
        respond(400, ['success' => false, 'message' => 'Invalid JSON payload']);
    }

    $appointmentId = isset($data['appointment_id']) ? (int)$data['appointment_id'] : 0;
    $status = isset($data['status']) ? trim((string)$data['status']) : '';
    $reason = isset($data['reason']) ? trim((string)$data['reason']) : '';
    $reason = trim((string)preg_replace('/[\r\n]+/', ' ', $reason));
    if (strlen($reason) > 500) {
        respond(422, ['success' => false, 'message' => 'reason must be 500 characters or fewer']);
    }

    if ($appointmentId <= 0) {
        respond(422, ['success' => false, 'message' => 'appointment_id is required']);
    }
    if ($status === '') {
        respond(422, ['success' => false, 'message' => 'status is required']);
    }

    $hasDescription = appointmentStatusHasDescriptionColumn($conn);
    $descriptionSelect = $hasDescription ? 'a.Description,' : 'NULL AS Description,';
    $check = $conn->prepare(
        'SELECT a.Appointment_ID,
                a.Client_ID,
                a.Status_ID,
                a.Date,
                ' . $descriptionSelect . '
                s.Status_name AS current_status_name,
                CONCAT_WS(" ", c.First_name, c.Middle_name, c.Last_name) AS client_name,
                COALESCE(NULLIF(TRIM(u.Email), ""), NULLIF(TRIM(c.Email), "")) AS client_email,
                COALESCE(NULLIF(TRIM(st.Name), ""), "Appointment") AS service_name
         FROM appointment a
         LEFT JOIN status s
           ON s.Status_id = a.Status_ID
          AND s.Status_group = "APPOINTMENT"
         LEFT JOIN client c ON c.Client_ID = a.Client_ID
         LEFT JOIN user u ON u.User_id = c.User_id
         LEFT JOIN services_type st ON st.Services_type_Id = a.Services_type_Id
         WHERE a.Appointment_ID = :id
         LIMIT 1'
    );
    $check->execute([':id' => $appointmentId]);
    $appointmentRow = $check->fetch(PDO::FETCH_ASSOC);
    if (!$appointmentRow) {
        respond(404, ['success' => false, 'message' => 'Appointment not found']);
    }
    monitoring_require_client_access((int)($appointmentRow['Client_ID'] ?? 0), [MONITORING_ROLE_ADMIN, MONITORING_ROLE_SECRETARY]);

    $normalizedStatus = normalizeAppointmentStatus($status);
    $currentStatus = normalizeAppointmentStatus((string)($appointmentRow['current_status_name'] ?? ''));
    $isPendingAppointment =
        $currentStatus === 'pending' ||
        in_array((int)($appointmentRow['Status_ID'] ?? 0), resolveAppointmentPendingStatusIds($conn), true);

    // A rescheduled appointment already carries its new date/time and is still
    // awaiting a final decision, so it stays actionable like a pending one.
    $isRescheduledAppointment = in_array($currentStatus, ['reschedule', 'rescheduled'], true);
    $isDecidableAppointment = $isPendingAppointment || $isRescheduledAppointment;

    if (($normalizedStatus === 'approved' || $normalizedStatus === 'rejected') && !$isDecidableAppointment) {
        respond(409, ['success' => false, 'message' => 'Only pending or rescheduled appointments can be approved or rejected.']);
    }

    $statusId = resolveAppointmentStatusId($conn, $status);
    if ($statusId <= 0) {
        respond(422, ['success' => false, 'message' => 'Unable to map status']);
    }

    $actionColumn = resolveAppointmentActionColumn($conn);
    $nextDescription = (string)($appointmentRow['Description'] ?? '');
    if ($hasDescription && $normalizedStatus === 'rejected') {
        $nextDescription = upsertAppointmentStatusMetaLine($nextDescription, 'Reject_Reason', $reason);
    }

    $params = [
        ':sid' => $statusId,
        ':id' => $appointmentId,
    ];
    $sql = 'UPDATE appointment SET Status_ID = :sid';
    if ($hasDescription && $normalizedStatus === 'rejected') {
        $sql .= ', Description = :description';
        $params[':description'] = $nextDescription !== '' ? $nextDescription : null;
    }

    if ($actionColumn !== null) {
        if ($normalizedStatus === 'approved' || $normalizedStatus === 'rejected') {
            $sql .= ', ' . quoteIdentifier($actionColumn) . ' = :action_by';
            $params[':action_by'] = (int)($sessionUser['id'] ?? 0) > 0 ? (int)$sessionUser['id'] : null;
        } elseif ($normalizedStatus === 'pending') {
            $sql .= ', ' . quoteIdentifier($actionColumn) . ' = NULL';
        }
    }

    $sql .= ' WHERE Appointment_ID = :id';
    $upd = $conn->prepare($sql);
    $upd->execute($params);

    $emailNotification = null;
    $statusMessage = 'Appointment updated successfully.';
    if ($normalizedStatus === 'approved' || $normalizedStatus === 'rejected') {
        $appointmentTime = monitoring_appointment_email_meta_value($nextDescription, 'Time');
        $emailNotification = monitoring_send_appointment_client_email($conn, [
            'client_email' => $appointmentRow['client_email'] ?? '',
            'client_name' => $appointmentRow['client_name'] ?? '',
            'service_name' => $appointmentRow['service_name'] ?? '',
            'date' => $appointmentRow['Date'] ?? '',
            'time' => $appointmentTime,
            'reason' => $normalizedStatus === 'rejected' ? $reason : '',
        ], $normalizedStatus);

        $statusMessage = $normalizedStatus === 'approved'
            ? 'Appointment approved successfully.'
            : 'Appointment rejected successfully.';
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
    error_log('appointment_update_status error: ' . $e->getMessage());
    respond(500, ['success' => false, 'message' => 'Server error']);
}
