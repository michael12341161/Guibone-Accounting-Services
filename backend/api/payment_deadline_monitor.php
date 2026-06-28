<?php
require_once __DIR__ . '/status_helpers.php';

const MONITORING_PAYMENT_DEADLINE_TIMEZONE = 'Asia/Manila';
const MONITORING_PAYMENT_EXTENSION_DAYS = 1;
const MONITORING_PAYMENT_STATUS_PENDING = 'Pending';
const MONITORING_PAYMENT_STATUS_DUE_TODAY = 'Due Today';
const MONITORING_PAYMENT_STATUS_LAST_DAY_EXTENSION = 'Last Day Extension';
const MONITORING_PAYMENT_STATUS_PENALTY = 'Penalty';

function monitoring_payment_deadline_timezone(): DateTimeZone
{
    static $timezone = null;
    if ($timezone instanceof DateTimeZone) {
        return $timezone;
    }

    try {
        $timezone = new DateTimeZone(MONITORING_PAYMENT_DEADLINE_TIMEZONE);
    } catch (Throwable $__) {
        $timezone = new DateTimeZone('UTC');
    }

    return $timezone;
}

function monitoring_payment_deadline_today(): DateTimeImmutable
{
    return (new DateTimeImmutable('now', monitoring_payment_deadline_timezone()))->setTime(0, 0, 0);
}

function monitoring_payment_deadline_read_meta_line(string $source, string $key): string
{
    $pattern = '/^\s*\[' . preg_quote($key, '/') . '\]\s*([^\r\n]*)\s*$/im';
    if (preg_match($pattern, $source, $matches)) {
        return trim((string)($matches[1] ?? ''));
    }

    return '';
}

function monitoring_payment_deadline_parse_date(?string $value): ?DateTimeImmutable
{
    $text = trim((string)$value);
    if ($text === '') {
        return null;
    }

    $timezone = monitoring_payment_deadline_timezone();
    foreach (['Y-m-d', 'Y-m-d H:i:s', 'm/d/Y', 'd/m/Y'] as $format) {
        $parsed = DateTimeImmutable::createFromFormat($format, $text, $timezone);
        if ($parsed instanceof DateTimeImmutable) {
            return $parsed->setTime(0, 0, 0);
        }
    }

    try {
        return (new DateTimeImmutable($text, $timezone))->setTime(0, 0, 0);
    } catch (Throwable $__) {
        return null;
    }
}

function monitoring_payment_deadline_days_until(DateTimeImmutable $dueDate, DateTimeImmutable $today): int
{
    return (int)$today->diff($dueDate)->format('%r%a');
}

function monitoring_payment_deadline_is_approved_appointment(string $statusName, $statusId): bool
{
    if (monitoring_status_matches($statusName, ['Approved', 'Active', 'Started', 'In Progress'])) {
        return true;
    }

    return (int)($statusId ?? 0) === 7;
}

function monitoring_payment_deadline_ensure_statuses(PDO $conn): void
{
    static $checked = false;
    if ($checked) {
        return;
    }

    $checked = true;
    try {
        $stmt = $conn->prepare(
            'INSERT IGNORE INTO status (Status_group, Status_name)
             VALUES (:status_group, :status_name)'
        );

        foreach ([
            MONITORING_PAYMENT_STATUS_PENDING,
            MONITORING_PAYMENT_STATUS_DUE_TODAY,
            MONITORING_PAYMENT_STATUS_LAST_DAY_EXTENSION,
            MONITORING_PAYMENT_STATUS_PENALTY,
        ] as $statusName) {
            $stmt->execute([
                ':status_group' => 'PAYMENT',
                ':status_name' => $statusName,
            ]);
        }
    } catch (Throwable $__) {
        // The monitor can still report virtual labels if the metadata insert is unavailable.
    }
}

function monitoring_payment_deadline_status_ids(PDO $conn): array
{
    static $cache = null;
    if (is_array($cache)) {
        return $cache;
    }

    monitoring_payment_deadline_ensure_statuses($conn);

    $cache = [
        MONITORING_PAYMENT_STATUS_PENDING => monitoring_resolve_status_id($conn, 'PAYMENT', [MONITORING_PAYMENT_STATUS_PENDING], 26),
        MONITORING_PAYMENT_STATUS_DUE_TODAY => monitoring_resolve_status_id($conn, 'PAYMENT', [MONITORING_PAYMENT_STATUS_DUE_TODAY]),
        MONITORING_PAYMENT_STATUS_LAST_DAY_EXTENSION => monitoring_resolve_status_id($conn, 'PAYMENT', [MONITORING_PAYMENT_STATUS_LAST_DAY_EXTENSION]),
        MONITORING_PAYMENT_STATUS_PENALTY => monitoring_resolve_status_id($conn, 'PAYMENT', [MONITORING_PAYMENT_STATUS_PENALTY]),
        'Paid' => monitoring_resolve_status_id($conn, 'PAYMENT', ['Paid'], 27),
        'Processing' => monitoring_resolve_status_id($conn, 'PAYMENT', ['Processing'], 29),
        'Reject' => monitoring_resolve_status_id($conn, 'PAYMENT', ['Reject', 'Rejected', 'Declined'], 28),
    ];

    return $cache;
}

function monitoring_payment_deadline_status_label(PDO $conn, $statusId, string $fallback = ''): string
{
    $id = (int)($statusId ?? 0);
    if ($id <= 0) {
        return $fallback;
    }

    try {
        $stmt = $conn->prepare(
            'SELECT Status_name
             FROM status
             WHERE Status_id = :status_id
               AND Status_group = "PAYMENT"
             LIMIT 1'
        );
        $stmt->execute([':status_id' => $id]);
        $name = trim((string)($stmt->fetchColumn() ?: ''));
        return $name !== '' ? $name : $fallback;
    } catch (Throwable $__) {
        return $fallback;
    }
}

function monitoring_payment_deadline_extension_days(?int $durationDays): int
{
    return $durationDays !== null && $durationDays <= 1 ? MONITORING_PAYMENT_EXTENSION_DAYS : 0;
}

function monitoring_payment_deadline_computed_label(?DateTimeImmutable $dueDate, DateTimeImmutable $today, int $extensionDays = 0): string
{
    if (!$dueDate instanceof DateTimeImmutable) {
        return MONITORING_PAYMENT_STATUS_PENDING;
    }

    $daysUntilDue = monitoring_payment_deadline_days_until($dueDate, $today);
    if ($daysUntilDue > 0) {
        return MONITORING_PAYMENT_STATUS_PENDING;
    }
    if ($daysUntilDue === 0) {
        return MONITORING_PAYMENT_STATUS_DUE_TODAY;
    }
    if ($extensionDays > 0 && $daysUntilDue >= -$extensionDays) {
        return MONITORING_PAYMENT_STATUS_LAST_DAY_EXTENSION;
    }

    return MONITORING_PAYMENT_STATUS_PENALTY;
}

function monitoring_payment_deadline_services_has_duration_days_column(PDO $conn): bool
{
    static $cached = null;
    if ($cached !== null) {
        return $cached;
    }

    try {
        $stmt = $conn->prepare('SHOW COLUMNS FROM `services_type` LIKE :column');
        $stmt->execute([':column' => 'duration_days']);
        $cached = (bool)$stmt->fetch(PDO::FETCH_ASSOC);
    } catch (Throwable $__) {
        $cached = false;
    }

    return $cached;
}

function monitoring_payment_deadline_positive_int($value): ?int
{
    if ($value === null || $value === '') {
        return null;
    }

    $parsed = (int)$value;
    return $parsed > 0 ? $parsed : null;
}

function monitoring_payment_deadline_normalize_service_text(string $value): string
{
    $normalized = strtolower(trim($value));
    $normalized = preg_replace('/[^a-z0-9]+/', ' ', $normalized);
    $normalized = preg_replace('/\s+/', ' ', (string)$normalized);

    return trim((string)$normalized);
}

function monitoring_payment_deadline_parse_duration_days_from_text(string $text): ?int
{
    $normalized = monitoring_payment_deadline_normalize_service_text($text);
    if ($normalized === '') {
        return null;
    }

    if (preg_match('/\b(\d+)\s*(?:to|-)\s*(\d+)\s*days?\b/', $normalized, $matches)) {
        return max((int)$matches[1], (int)$matches[2]);
    }
    if (preg_match('/\b(\d+)\s*(?:to|-)\s*(\d+)\s*weeks?\b/', $normalized, $matches)) {
        return max((int)$matches[1], (int)$matches[2]) * 7;
    }
    if (preg_match('/\b(\d+)\s*weeks?\s*(?:to|-)\s*(\d+)\s*months?\b/', $normalized, $matches)) {
        return max((int)$matches[1] * 7, (int)$matches[2] * 30);
    }
    if (preg_match('/\b(\d+)\s*days?\b/', $normalized, $matches)) {
        return (int)$matches[1];
    }
    if (preg_match('/\b(\d+)\s*weeks?\b/', $normalized, $matches)) {
        return (int)$matches[1] * 7;
    }
    if (preg_match('/\b(\d+)\s*months?\b/', $normalized, $matches)) {
        return (int)$matches[1] * 30;
    }

    return null;
}

function monitoring_payment_deadline_service_duration_days(array $appointment): ?int
{
    $configuredDurationDays = monitoring_payment_deadline_positive_int($appointment['service_duration_days'] ?? null);
    if ($configuredDurationDays !== null) {
        return $configuredDurationDays;
    }

    $serviceName = (string)($appointment['service_name'] ?? '');
    $serviceDescription = (string)($appointment['service_description'] ?? '');
    $durationFromText = monitoring_payment_deadline_parse_duration_days_from_text($serviceName . ' ' . $serviceDescription);
    if ($durationFromText !== null) {
        return $durationFromText;
    }

    $normalized = monitoring_payment_deadline_normalize_service_text($serviceName . ' ' . $serviceDescription);
    if ($normalized === '') {
        return null;
    }

    if (strpos($normalized, 'tax filing') !== false || strpos($normalized, 'taxfile') !== false) {
        return 1;
    }
    if (strpos($normalized, 'audit') !== false) {
        return 7;
    }
    if (strpos($normalized, 'book keeping') !== false || strpos($normalized, 'bookkeeping') !== false || strpos($normalized, 'booking') !== false) {
        return 14;
    }
    if (strpos($normalized, 'processing') !== false || preg_match('/\bprocess\b/', $normalized)) {
        return 30;
    }

    return null;
}

function monitoring_payment_deadline_calculate_service_due_date(array $appointment, ?int $durationDays = null): ?DateTimeImmutable
{
    $baseDate = monitoring_payment_deadline_parse_date((string)($appointment['Date'] ?? ''));
    $days = $durationDays ?? monitoring_payment_deadline_service_duration_days($appointment);
    if (!$baseDate instanceof DateTimeImmutable || $days === null || $days <= 0) {
        return null;
    }

    return $baseDate->add(new DateInterval('P' . $days . 'D'));
}

function monitoring_payment_deadline_normalize_ids(array $appointmentIds): array
{
    $ids = [];
    foreach ($appointmentIds as $appointmentId) {
        $id = (int)$appointmentId;
        if ($id > 0) {
            $ids[] = $id;
        }
    }

    return array_values(array_unique($ids));
}

function monitoring_payment_deadline_fetch_appointments(PDO $conn, array $appointmentIds): array
{
    $ids = monitoring_payment_deadline_normalize_ids($appointmentIds);
    if (empty($ids)) {
        return [];
    }

    $placeholders = implode(',', array_fill(0, count($ids), '?'));
    $durationDaysSelect = monitoring_payment_deadline_services_has_duration_days_column($conn)
        ? 's.duration_days AS service_duration_days'
        : 'NULL AS service_duration_days';
    $stmt = $conn->prepare(
        "SELECT a.Appointment_ID,
                a.Status_ID,
                a.Services_type_Id,
                a.Date,
                st.Status_name,
                s.Name AS service_name,
                s.description AS service_description,
                {$durationDaysSelect}
         FROM appointment a
         LEFT JOIN status st ON st.Status_id = a.Status_ID
         LEFT JOIN services_type s ON s.Services_type_Id = a.Services_type_Id
         WHERE a.Appointment_ID IN ({$placeholders})"
    );
    $stmt->execute($ids);

    $rowsById = [];
    foreach (($stmt->fetchAll(PDO::FETCH_ASSOC) ?: []) as $row) {
        $appointmentId = (int)($row['Appointment_ID'] ?? 0);
        if ($appointmentId > 0) {
            $rowsById[$appointmentId] = $row;
        }
    }

    return $rowsById;
}

function monitoring_payment_deadline_task_due_raw(array $row): string
{
    $dueDate = trim((string)($row['due_date'] ?? ''));
    if ($dueDate !== '') {
        return $dueDate;
    }

    return monitoring_payment_deadline_read_meta_line((string)($row['description'] ?? ''), 'Deadline');
}

function monitoring_payment_deadline_fetch_task_deadlines(PDO $conn, array $appointmentIds): array
{
    $ids = monitoring_payment_deadline_normalize_ids($appointmentIds);
    if (empty($ids)) {
        return [];
    }

    $idSet = array_fill_keys(array_map('strval', $ids), true);
    $deadlinesByAppointment = [];

    try {
        monitoring_require_schema_columns(
            $conn,
            'client_services',
            ['Client_services_ID', 'Steps', 'Date'],
            'payment deadline monitoring'
        );

        $stmt = $conn->query(
            'SELECT Client_services_ID AS task_id,
                    COALESCE(Steps, "") AS description,
                    Date AS due_date
             FROM client_services
             WHERE COALESCE(Steps, "") LIKE "%[Appointment_ID]%"
             ORDER BY Client_services_ID DESC'
        );
        $rows = $stmt ? ($stmt->fetchAll(PDO::FETCH_ASSOC) ?: []) : [];
    } catch (Throwable $__) {
        return [];
    }

    foreach ($rows as $row) {
        $description = (string)($row['description'] ?? '');
        $appointmentId = (int)monitoring_payment_deadline_read_meta_line($description, 'Appointment_ID');
        if ($appointmentId <= 0 || !isset($idSet[(string)$appointmentId]) || isset($deadlinesByAppointment[$appointmentId])) {
            continue;
        }

        $dueRaw = monitoring_payment_deadline_task_due_raw($row);
        $dueDate = monitoring_payment_deadline_parse_date($dueRaw);
        if (!$dueDate instanceof DateTimeImmutable) {
            continue;
        }

        $deadlinesByAppointment[$appointmentId] = [
            'task_id' => isset($row['task_id']) ? (int)$row['task_id'] : null,
            'due_date' => $dueDate->format('Y-m-d'),
            'due_date_raw' => $dueRaw,
        ];
    }

    return $deadlinesByAppointment;
}

function monitoring_payment_deadline_fetch_latest_payments(PDO $conn, array $appointmentIds): array
{
    $ids = monitoring_payment_deadline_normalize_ids($appointmentIds);
    if (empty($ids)) {
        return [];
    }

    $placeholders = implode(',', array_fill(0, count($ids), '?'));
    $stmt = $conn->prepare(
        "SELECT p.payment_ID,
                p.appointment_ID,
                p.Status_ID,
                st.Status_name
         FROM payment p
         INNER JOIN (
            SELECT appointment_ID, MAX(payment_ID) AS latest_payment_id
            FROM payment
            WHERE appointment_ID IN ({$placeholders})
            GROUP BY appointment_ID
         ) latest ON latest.latest_payment_id = p.payment_ID
         LEFT JOIN status st ON st.Status_id = p.Status_ID"
    );
    $stmt->execute($ids);

    $paymentsByAppointment = [];
    foreach (($stmt->fetchAll(PDO::FETCH_ASSOC) ?: []) as $row) {
        $appointmentId = (int)($row['appointment_ID'] ?? 0);
        if ($appointmentId > 0) {
            $paymentsByAppointment[$appointmentId] = $row;
        }
    }

    return $paymentsByAppointment;
}

function monitoring_payment_deadline_is_managed_payment_status(string $statusName): bool
{
    return monitoring_status_matches($statusName, [
        MONITORING_PAYMENT_STATUS_PENDING,
        MONITORING_PAYMENT_STATUS_DUE_TODAY,
        MONITORING_PAYMENT_STATUS_LAST_DAY_EXTENSION,
        MONITORING_PAYMENT_STATUS_PENALTY,
    ]);
}

function monitoring_payment_deadline_extension_until(?DateTimeImmutable $dueDate, int $extensionDays = 0): ?string
{
    if (!$dueDate instanceof DateTimeImmutable || $extensionDays <= 0) {
        return null;
    }

    return $dueDate->add(new DateInterval('P' . $extensionDays . 'D'))->format('Y-m-d');
}

function monitoring_run_payment_deadline_monitor(PDO $conn, array $appointmentIds): array
{
    $summaryByAppointment = [];
    $ids = monitoring_payment_deadline_normalize_ids($appointmentIds);
    if (empty($ids)) {
        return $summaryByAppointment;
    }

    $statusIds = monitoring_payment_deadline_status_ids($conn);
    $today = monitoring_payment_deadline_today();
    $appointmentsById = monitoring_payment_deadline_fetch_appointments($conn, $ids);
    $deadlinesByAppointment = monitoring_payment_deadline_fetch_task_deadlines($conn, $ids);
    $paymentsByAppointment = monitoring_payment_deadline_fetch_latest_payments($conn, $ids);
    $updateStmt = null;

    foreach ($ids as $appointmentId) {
        $appointment = $appointmentsById[$appointmentId] ?? null;
        if (!is_array($appointment)) {
            continue;
        }

        $isApproved = monitoring_payment_deadline_is_approved_appointment(
            (string)($appointment['Status_name'] ?? ''),
            $appointment['Status_ID'] ?? null
        );
        $deadlineInfo = $isApproved ? ($deadlinesByAppointment[$appointmentId] ?? null) : null;
        $taskDueDate = is_array($deadlineInfo)
            ? monitoring_payment_deadline_parse_date($deadlineInfo['due_date'] ?? '')
            : null;
        $serviceDurationDays = $isApproved ? monitoring_payment_deadline_service_duration_days($appointment) : null;
        $serviceDueDate = (!$taskDueDate instanceof DateTimeImmutable && $isApproved)
            ? monitoring_payment_deadline_calculate_service_due_date($appointment, $serviceDurationDays)
            : null;
        $dueDate = $taskDueDate instanceof DateTimeImmutable ? $taskDueDate : $serviceDueDate;
        $deadlineSource = $taskDueDate instanceof DateTimeImmutable
            ? 'task'
            : ($serviceDueDate instanceof DateTimeImmutable ? 'service_duration' : 'none');
        $extensionDays = monitoring_payment_deadline_extension_days($serviceDurationDays);
        $computedLabel = monitoring_payment_deadline_computed_label($dueDate, $today, $extensionDays);
        $computedStatusId = $statusIds[$computedLabel] ?? null;
        $paymentRow = $paymentsByAppointment[$appointmentId] ?? null;
        $effectiveStatusName = $computedLabel;
        $effectiveStatusId = $computedStatusId;
        $statusSource = 'deadline';

        if (is_array($paymentRow)) {
            $currentStatusId = (int)($paymentRow['Status_ID'] ?? 0);
            $currentStatusName = monitoring_payment_deadline_status_label(
                $conn,
                $currentStatusId,
                trim((string)($paymentRow['Status_name'] ?? ''))
            );
            if ($currentStatusName === '') {
                $currentStatusName = MONITORING_PAYMENT_STATUS_PENDING;
            }

            if (
                monitoring_payment_deadline_is_managed_payment_status($currentStatusName)
                && $computedStatusId !== null
                && $computedStatusId > 0
                && $currentStatusId !== (int)$computedStatusId
            ) {
                if ($updateStmt === null) {
                    $updateStmt = $conn->prepare(
                        'UPDATE payment
                         SET Status_ID = :status_id
                         WHERE payment_ID = :payment_id
                         LIMIT 1'
                    );
                }
                $updateStmt->execute([
                    ':status_id' => (int)$computedStatusId,
                    ':payment_id' => (int)($paymentRow['payment_ID'] ?? 0),
                ]);
                $currentStatusId = (int)$computedStatusId;
                $currentStatusName = $computedLabel;
                $statusSource = 'deadline';
            } else {
                $statusSource = 'record';
            }

            $effectiveStatusId = $currentStatusId > 0 ? $currentStatusId : $effectiveStatusId;
            $effectiveStatusName = $currentStatusName;
        }

        if ($effectiveStatusName === '') {
            $effectiveStatusName = MONITORING_PAYMENT_STATUS_PENDING;
        }

        $summaryByAppointment[$appointmentId] = [
            'due_date' => $dueDate instanceof DateTimeImmutable ? $dueDate->format('Y-m-d') : null,
            'extension_until' => monitoring_payment_deadline_extension_until($dueDate, $extensionDays),
            'days_until_due' => $dueDate instanceof DateTimeImmutable
                ? monitoring_payment_deadline_days_until($dueDate, $today)
                : null,
            'status_id' => $effectiveStatusId,
            'status_name' => $effectiveStatusName,
            'status_source' => $statusSource,
            'task_id' => is_array($deadlineInfo) && isset($deadlineInfo['task_id'])
                ? (int)$deadlineInfo['task_id']
                : null,
            'deadline_source' => $deadlineSource,
            'service_duration_days' => $serviceDurationDays,
            'extension_days' => $extensionDays,
            'has_service_deadline' => $dueDate instanceof DateTimeImmutable,
        ];
    }

    return $summaryByAppointment;
}
