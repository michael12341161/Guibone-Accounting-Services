<?php
require_once __DIR__ . '/../rate_limit.php';
monitoring_enforce_rate_limit();
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/connection-pdo.php';
require_once __DIR__ . '/appointment_email_helpers.php';

monitoring_bootstrap_api(['POST', 'OPTIONS']);

function quoteIdentifier(string $name): string {
    return '`' . str_replace('`', '``', $name) . '`';
}

function appointmentRescheduleHasColumn(PDO $conn, string $column): bool {
    static $cache = [];
    $key = strtolower(trim($column));
    if ($key === '') {
        return false;
    }
    if (array_key_exists($key, $cache)) {
        return $cache[$key];
    }

    try {
        $stmt = $conn->prepare('SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = \'appointment\' AND COLUMN_NAME LIKE :column LIMIT 1');
        $stmt->execute([':column' => $column]);
        $cache[$key] = (bool)$stmt->fetch(PDO::FETCH_ASSOC);
    } catch (Throwable $e) {
        $cache[$key] = false;
    }

    return $cache[$key];
}

function appointmentRescheduleHasDescriptionColumn(PDO $conn): bool {
    return appointmentRescheduleHasColumn($conn, 'Description');
}

function normalizeAppointmentRescheduleStatus(string $statusInput): string {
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
        'rescheduled' => 'reschedule',
        'not started' => 'pending',
    ];
    return isset($aliases[$value]) ? $aliases[$value] : $value;
}

function resolveAppointmentReschedulePendingStatusIds(PDO $conn): array {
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
        // Fall back below.
    }

    if (!$ids) {
        $ids[] = 6;
    }

    $cached = array_values(array_unique($ids));
    return $cached;
}

function resolveAppointmentRescheduleRejectedStatusId(PDO $conn): int {
    try {
        $stmt = $conn->prepare(
            'SELECT Status_id
             FROM status
             WHERE Status_group = "APPOINTMENT"
               AND LOWER(Status_name) IN ("reject", "rejected", "declined", "cancelled")
             LIMIT 1'
        );
        $stmt->execute();
        $id = (int)($stmt->fetchColumn() ?: 0);
        if ($id > 0) {
            return $id;
        }
    } catch (Throwable $__) {
        // Fall back below.
    }

    return 8;
}

function resolveAppointmentRescheduleStatusId(PDO $conn): int {
    try {
        $stmt = $conn->prepare(
            'SELECT Status_id
             FROM status
             WHERE Status_group = "APPOINTMENT"
               AND LOWER(Status_name) IN ("reschedule", "rescheduled")
             LIMIT 1'
        );
        $stmt->execute();
        $id = (int)($stmt->fetchColumn() ?: 0);
        if ($id > 0) {
            return $id;
        }
    } catch (Throwable $__) {
        // The SQL dump defines this status; do not auto-create it here.
    }

    return 0;
}

function resolveAppointmentRescheduleActionColumn(PDO $conn): ?string {
    static $cached = null;
    if ($cached !== null) {
        return $cached !== '' ? $cached : null;
    }

    foreach (['action_by', 'User_ID'] as $column) {
        try {
            $stmt = $conn->prepare('SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = \'appointment\' AND COLUMN_NAME LIKE :column LIMIT 1');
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

function upsertAppointmentRescheduleMetaLine(string $description, string $key, string $value): string {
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

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    monitoring_respond(405, ['success' => false, 'message' => 'Method not allowed']);
}

try {
    $sessionUser = monitoring_require_auth();
    $conn->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

    $raw = file_get_contents('php://input');
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        monitoring_respond(400, ['success' => false, 'message' => 'Invalid JSON payload']);
    }

    $appointmentId = isset($data['appointment_id']) ? (int)$data['appointment_id'] : 0;
    if ($appointmentId <= 0 && isset($data['id'])) {
        $appointmentId = (int)$data['id'];
    }
    $date = trim((string)($data['date'] ?? ''));
    $time = trim((string)($data['time'] ?? ''));
    $reason = trim((string)($data['reason'] ?? ($data['reschedule_reason'] ?? '')));
    $reason = trim((string)preg_replace('/[\r\n]+/', ' ', $reason));

    if ($appointmentId <= 0) {
        monitoring_respond(422, ['success' => false, 'message' => 'appointment_id is required']);
    }
    if ($date === '' || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
        monitoring_respond(422, ['success' => false, 'message' => 'date must be YYYY-MM-DD']);
    }
    if ($time === '' || !preg_match('/^\d{2}:\d{2}(:\d{2})?$/', $time)) {
        monitoring_respond(422, ['success' => false, 'message' => 'time must be HH:MM or HH:MM:SS']);
    }
    if (preg_match('/^\d{2}:\d{2}:\d{2}$/', $time)) {
        $time = substr($time, 0, 5);
    }
    if (strlen($reason) > 500) {
        monitoring_respond(422, ['success' => false, 'message' => 'reason must be 500 characters or fewer']);
    }

    $hasDescription = appointmentRescheduleHasDescriptionColumn($conn);
    $hasRescheduleDate = appointmentRescheduleHasColumn($conn, 'Reschedule_Date');
    $hasRescheduleTime = appointmentRescheduleHasColumn($conn, 'Reschedule_Time');
    $descriptionSelect = $hasDescription ? 'a.Description,' : 'NULL AS Description,';
    $currentStmt = $conn->prepare(
        'SELECT a.Appointment_ID,
                a.Client_ID,
                a.Services_type_Id,
                a.Status_ID,
                a.Date,
                ' . $descriptionSelect . '
                st.Status_name AS current_status_name,
                CONCAT_WS(" ", c.First_name, c.Middle_name, c.Last_name) AS client_name,
                COALESCE(NULLIF(TRIM(u.Email), ""), NULLIF(TRIM(c.Email), "")) AS client_email,
                COALESCE(NULLIF(TRIM(s.Name), ""), "Appointment") AS service_name
         FROM appointment a
         LEFT JOIN status st
           ON st.Status_id = a.Status_ID
          AND st.Status_group = "APPOINTMENT"
         LEFT JOIN client c ON c.Client_ID = a.Client_ID
         LEFT JOIN user u ON u.User_id = c.User_id
         LEFT JOIN services_type s ON s.Services_type_Id = a.Services_type_Id
         WHERE a.Appointment_ID = :id
         LIMIT 1'
    );
    $currentStmt->execute([':id' => $appointmentId]);
    $appointmentRow = $currentStmt->fetch(PDO::FETCH_ASSOC);
    if (!$appointmentRow) {
        monitoring_respond(404, ['success' => false, 'message' => 'Appointment not found']);
    }

    monitoring_require_client_access((int)($appointmentRow['Client_ID'] ?? 0), [MONITORING_ROLE_ADMIN, MONITORING_ROLE_SECRETARY]);

    $currentStatus = normalizeAppointmentRescheduleStatus((string)($appointmentRow['current_status_name'] ?? ''));
    $isPendingAppointment =
        $currentStatus === 'pending' ||
        in_array((int)($appointmentRow['Status_ID'] ?? 0), resolveAppointmentReschedulePendingStatusIds($conn), true);
    // An appointment already marked for reschedule is still awaiting a decision,
    // so it can be moved again. (This normalizer maps "rescheduled" to "reschedule".)
    $isReschedulableAppointment = $isPendingAppointment || $currentStatus === 'reschedule';
    if (!$isReschedulableAppointment) {
        monitoring_respond(409, ['success' => false, 'message' => 'Only pending or rescheduled appointments can be rescheduled.']);
    }

    $rescheduleStatusId = resolveAppointmentRescheduleStatusId($conn);
    if ($rescheduleStatusId <= 0) {
        monitoring_respond(422, ['success' => false, 'message' => 'Appointment reschedule status is not configured.']);
    }

    $duplicate = $conn->prepare(
        'SELECT Appointment_ID
         FROM appointment
         WHERE Client_ID = :client_id
           AND Services_type_Id = :service_id
           AND Date = :date
           AND Appointment_ID <> :appointment_id
           AND Status_ID <> :rejected_status_id
         LIMIT 1'
    );
    $duplicate->execute([
        ':client_id' => (int)($appointmentRow['Client_ID'] ?? 0),
        ':service_id' => (int)($appointmentRow['Services_type_Id'] ?? 0),
        ':date' => $date,
        ':appointment_id' => $appointmentId,
        ':rejected_status_id' => resolveAppointmentRescheduleRejectedStatusId($conn),
    ]);
    if ($duplicate->fetchColumn()) {
        monitoring_respond(409, ['success' => false, 'message' => 'An appointment for this service and date already exists.']);
    }

    $previousDescription = (string)($appointmentRow['Description'] ?? '');
    $previousTime = monitoring_appointment_email_meta_value($previousDescription, 'Time');
    $nextDescription = $previousDescription;
    if ($hasDescription) {
        $nextDescription = upsertAppointmentRescheduleMetaLine($nextDescription, 'Time', $time);
        $nextDescription = upsertAppointmentRescheduleMetaLine($nextDescription, 'Reschedule_Date', $date);
        $nextDescription = upsertAppointmentRescheduleMetaLine($nextDescription, 'Reschedule_Time', $time);
        $nextDescription = upsertAppointmentRescheduleMetaLine($nextDescription, 'Reschedule_Reason', $reason);
    }

    $params = [
        ':date' => $date,
        ':status_id' => $rescheduleStatusId,
        ':appointment_id' => $appointmentId,
    ];
    $updateSql = 'UPDATE appointment SET Date = :date, Status_ID = :status_id';
    if ($hasRescheduleDate) {
        $updateSql .= ', Reschedule_Date = :reschedule_date';
        $params[':reschedule_date'] = $date;
    }
    if ($hasRescheduleTime) {
        $updateSql .= ', Reschedule_Time = :reschedule_time';
        $params[':reschedule_time'] = $time;
    }
    if ($hasDescription) {
        $updateSql .= ', Description = :description';
        $params[':description'] = $nextDescription !== '' ? $nextDescription : null;
    }

    $actionColumn = resolveAppointmentRescheduleActionColumn($conn);
    if ($actionColumn !== null) {
        $updateSql .= ', ' . quoteIdentifier($actionColumn) . ' = :action_by';
        $params[':action_by'] = (int)($sessionUser['id'] ?? 0) > 0 ? (int)$sessionUser['id'] : null;
    }
    $updateSql .= ' WHERE Appointment_ID = :appointment_id';
    $updateStmt = $conn->prepare($updateSql);
    $updateStmt->execute($params);

    $emailNotification = monitoring_send_appointment_client_email($conn, [
        'client_email' => $appointmentRow['client_email'] ?? '',
        'client_name' => $appointmentRow['client_name'] ?? '',
        'service_name' => $appointmentRow['service_name'] ?? '',
        'date' => $date,
        'time' => $time,
        'previous_date' => $appointmentRow['Date'] ?? '',
        'previous_time' => $previousTime,
        'reason' => $reason,
    ], 'rescheduled');

    $message = 'Appointment rescheduled successfully.';
    if (is_array($emailNotification) && trim((string)($emailNotification['message'] ?? '')) !== '') {
        $message .= ' ' . trim((string)$emailNotification['message']);
    }

    monitoring_respond(200, [
        'success' => true,
        'message' => $message,
        'email_notification' => $emailNotification,
        'appointment' => [
            'id' => $appointmentId,
            'Appointment_ID' => $appointmentId,
            'Date' => $date,
            'date' => $date,
            'Time' => $time,
            'time' => $time,
            'Description' => $nextDescription,
            'description' => $nextDescription,
            'Reschedule_Date' => $date,
            'reschedule_date' => $date,
            'Reschedule_Time' => $time,
            'reschedule_time' => $time,
            'Reschedule_Reason' => $reason,
            'reschedule_reason' => $reason,
            'Status_ID' => $rescheduleStatusId,
            'Status' => 'Reschedule',
            'status' => 'Reschedule',
        ],
    ]);
} catch (Throwable $e) {
    error_log('appointment_reschedule error: ' . $e->getMessage());
    monitoring_respond(500, ['success' => false, 'message' => 'Server error']);
}
