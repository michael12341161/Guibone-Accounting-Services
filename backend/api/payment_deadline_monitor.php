<?php
require_once __DIR__ . '/status_helpers.php';
require_once __DIR__ . '/employee_specialization.php';
require_once __DIR__ . '/mail_helpers.php';
require_once __DIR__ . '/../../vendor/autoload.php';

const MONITORING_PAYMENT_DEADLINE_TIMEZONE = 'Asia/Manila';
const MONITORING_PAYMENT_EXTENSION_DAYS = 1;
// Upper bound on how long a payment status email may hold a request open.
const MONITORING_PAYMENT_EMAIL_TIMEOUT_SECONDS = 10;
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
    // Reads the shared schema map (connection-pdo.php) rather than its own
    // information_schema round trip - this monitor runs from appointment_list.php,
    // which the sidebar polls.
    return monitoring_schema_column_exists($conn, 'services_type', 'duration_days');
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
                a.Appointment_ID AS appointment_id,
                a.Client_ID AS client_id,
                a.Status_ID,
                a.Status_ID AS appointment_status_id,
                a.Services_type_Id,
                a.Date,
                a.Date AS appointment_date,
                st.Status_name,
                st.Status_name AS appointment_status_name,
                NULL AS payment_id,
                NULL AS payment_status_id,
                NULL AS payment_status_name,
                NULL AS payment_date,
                NULL AS payment_method_name,
                NULL AS payment_reference_number,
                c.User_id AS client_user_id,
                c.First_name AS client_first_name,
                c.Middle_name AS client_middle_name,
                c.Last_name AS client_last_name,
                c.Email AS client_email,
                u.Email AS user_email,
                u.Username AS client_username,
                s.Name AS service_name,
                s.description AS service_description,
                {$durationDaysSelect}
         FROM appointment a
         LEFT JOIN status st ON st.Status_id = a.Status_ID
         LEFT JOIN client c ON c.Client_ID = a.Client_ID
         LEFT JOIN user u ON u.User_id = c.User_id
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

/**
 * Builds the appointment -> task deadline map for the whole table, once per request.
 *
 * The underlying query is the same no matter which appointment IDs the caller wants
 * (it filters on a leading-wildcard LIKE that cannot use an index, then narrows in
 * PHP), so running it per caller meant one table scan of client_services per
 * notification. Memoising the parsed map keeps the result identical while doing the
 * scan a single time.
 */
function monitoring_payment_deadline_all_task_deadlines(PDO $conn): array
{
    static $cache = null;
    if (is_array($cache)) {
        return $cache;
    }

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
        // Deliberately not memoised: the original retried on every call, so a transient
        // failure must not disable deadline resolution for the rest of the request.
        return [];
    }

    $deadlinesByAppointment = [];
    foreach ($rows as $row) {
        $description = (string)($row['description'] ?? '');
        $appointmentId = (int)monitoring_payment_deadline_read_meta_line($description, 'Appointment_ID');
        if ($appointmentId <= 0 || isset($deadlinesByAppointment[$appointmentId])) {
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

    $cache = $deadlinesByAppointment;
    return $cache;
}

function monitoring_payment_deadline_fetch_task_deadlines(PDO $conn, array $appointmentIds): array
{
    $ids = monitoring_payment_deadline_normalize_ids($appointmentIds);
    if (empty($ids)) {
        return [];
    }

    $allDeadlines = monitoring_payment_deadline_all_task_deadlines($conn);
    $deadlinesByAppointment = [];
    foreach ($ids as $appointmentId) {
        if (isset($allDeadlines[$appointmentId])) {
            $deadlinesByAppointment[$appointmentId] = $allDeadlines[$appointmentId];
        }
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

function monitoring_payment_deadline_notification_kind(string $statusName): ?string
{
    if (monitoring_status_matches($statusName, [MONITORING_PAYMENT_STATUS_DUE_TODAY])) {
        return 'due';
    }
    if (monitoring_status_matches($statusName, [MONITORING_PAYMENT_STATUS_LAST_DAY_EXTENSION])) {
        return 'ext';
    }
    if (monitoring_status_matches($statusName, [MONITORING_PAYMENT_STATUS_PENALTY])) {
        return 'pen';
    }

    return null;
}

function monitoring_payment_deadline_notification_status_label(string $kind): ?string
{
    $normalized = strtolower(trim($kind));
    if ($normalized === 'due') {
        return MONITORING_PAYMENT_STATUS_DUE_TODAY;
    }
    if ($normalized === 'ext') {
        return MONITORING_PAYMENT_STATUS_LAST_DAY_EXTENSION;
    }
    if ($normalized === 'pen') {
        return MONITORING_PAYMENT_STATUS_PENALTY;
    }

    return null;
}

function monitoring_payment_deadline_is_notifiable_payment_status(string $statusName): bool
{
    return monitoring_payment_deadline_notification_kind($statusName) !== null;
}

function monitoring_payment_deadline_notification_type(int $targetId, string $kind, string $dateKey, string $source = 'payment'): string
{
    $safeDateKey = preg_replace('/[^A-Za-z0-9_-]+/', '-', trim($dateKey));
    $safeDateKey = trim((string)$safeDateKey, '-_');
    if ($safeDateKey === '') {
        $safeDateKey = 'none';
    }

    $sourceKey = strtolower(trim($source)) === 'appointment' ? '_appt' : '';
    return 'pay_' . strtolower($kind) . $sourceKey . ':' . $targetId . ':' . substr($safeDateKey, 0, 20);
}

function monitoring_payment_deadline_parse_notification_type(string $type): ?array
{
    $value = trim($type);
    if (!preg_match('/^pay_(due|ext|pen)(?:_(appt))?:(\d+):([A-Za-z0-9_-]+)$/i', $value, $matches)) {
        return null;
    }

    $targetId = (int)($matches[3] ?? 0);
    if ($targetId <= 0) {
        return null;
    }

    $source = strtolower((string)($matches[2] ?? '')) === 'appt' ? 'appointment' : 'payment';
    return [
        'kind' => strtolower((string)($matches[1] ?? '')),
        'source' => $source,
        'payment_id' => $source === 'payment' ? $targetId : 0,
        'appointment_id' => $source === 'appointment' ? $targetId : 0,
        'date_key' => trim((string)($matches[4] ?? '')),
    ];
}
function monitoring_payment_deadline_notification_date_key(array $context, array $deadlineInfo = []): string
{
    foreach ([
        $deadlineInfo['due_date'] ?? null,
        $context['due_date'] ?? null,
        $context['appointment_date'] ?? null,
        $context['Date'] ?? null,
        $context['payment_date'] ?? null,
    ] as $value) {
        $text = trim((string)($value ?? ''));
        if ($text !== '') {
            $date = monitoring_payment_deadline_parse_date($text);
            return $date instanceof DateTimeImmutable ? $date->format('Y-m-d') : $text;
        }
    }

    return 'none';
}

function monitoring_payment_deadline_format_date_label(?string $value): string
{
    $date = monitoring_payment_deadline_parse_date($value);
    if ($date instanceof DateTimeImmutable) {
        return $date->format('M j, Y');
    }

    $text = trim((string)$value);
    return $text !== '' ? $text : 'not set';
}

function monitoring_payment_deadline_client_name(array $context): string
{
    $parts = [];
    foreach (['client_first_name', 'client_middle_name', 'client_last_name'] as $key) {
        $value = trim((string)($context[$key] ?? ''));
        if ($value !== '') {
            $parts[] = $value;
        }
    }

    if (!empty($parts)) {
        return implode(' ', $parts);
    }

    foreach (['client_username', 'client_email', 'user_email'] as $key) {
        $value = trim((string)($context[$key] ?? ''));
        if ($value !== '') {
            return $value;
        }
    }

    return 'Client';
}

function monitoring_payment_deadline_service_label(array $context): string
{
    $serviceName = trim((string)($context['service_name'] ?? ''));
    $serviceDescription = trim((string)($context['service_description'] ?? ''));
    if ($serviceName !== '' && $serviceDescription !== '') {
        return $serviceName . ' - ' . $serviceDescription;
    }
    if ($serviceName !== '') {
        return $serviceName;
    }
    if ($serviceDescription !== '') {
        return $serviceDescription;
    }

    return 'your service';
}

function monitoring_payment_deadline_client_email(array $context): string
{
    foreach (['client_email', 'user_email'] as $key) {
        $email = trim((string)($context[$key] ?? ''));
        if ($email !== '' && filter_var($email, FILTER_VALIDATE_EMAIL)) {
            return $email;
        }
    }

    return '';
}

function monitoring_payment_deadline_is_paid_status(string $statusName): bool
{
    return monitoring_status_matches($statusName, ['Paid', 'Approved', 'Complete', 'Completed']);
}

function monitoring_payment_deadline_is_rejected_status(string $statusName): bool
{
    return monitoring_status_matches($statusName, ['Reject', 'Rejected', 'Declined', 'Decline']);
}

function monitoring_payment_deadline_is_review_result_status(string $statusName): bool
{
    return monitoring_payment_deadline_is_paid_status($statusName)
        || monitoring_payment_deadline_is_rejected_status($statusName);
}

function monitoring_payment_deadline_email_action_note(string $statusName): string
{
    if (monitoring_payment_deadline_is_paid_status($statusName)) {
        return 'No further action is needed for this payment.';
    }
    if (monitoring_payment_deadline_is_rejected_status($statusName)) {
        return 'Please upload a valid payment proof from your client dashboard or contact support if you need assistance.';
    }

    return '';
}

function monitoring_payment_deadline_status_intro(string $statusName): string
{
    if (monitoring_payment_deadline_is_paid_status($statusName)) {
        return 'Your payment receipt has been approved and marked as Paid.';
    }
    if (monitoring_payment_deadline_is_rejected_status($statusName)) {
        return 'Your payment receipt was rejected after review.';
    }
    if (monitoring_status_matches($statusName, [MONITORING_PAYMENT_STATUS_DUE_TODAY])) {
        return 'Our records show the payment for this service is due today.';
    }
    if (monitoring_status_matches($statusName, [MONITORING_PAYMENT_STATUS_LAST_DAY_EXTENSION])) {
        return 'This is a reminder that the payment extension for this service ends today.';
    }
    if (monitoring_status_matches($statusName, [MONITORING_PAYMENT_STATUS_PENALTY])) {
        return 'Your payment is past due and has been marked as Penalty.';
    }

    return 'Your payment status has been updated.';
}

function monitoring_payment_deadline_email_title(string $statusName): string
{
    if (monitoring_payment_deadline_is_paid_status($statusName)) {
        return 'Payment approved';
    }
    if (monitoring_payment_deadline_is_rejected_status($statusName)) {
        return 'Payment rejected';
    }
    if (monitoring_status_matches($statusName, [MONITORING_PAYMENT_STATUS_DUE_TODAY])) {
        return 'Payment reminder';
    }
    if (monitoring_status_matches($statusName, [MONITORING_PAYMENT_STATUS_LAST_DAY_EXTENSION])) {
        return 'Payment extension reminder';
    }
    if (monitoring_status_matches($statusName, [MONITORING_PAYMENT_STATUS_PENALTY])) {
        return 'Payment status update';
    }

    return 'Payment status update';
}

function monitoring_payment_deadline_email_subject(string $companyName, string $statusName): string
{
    $prefix = trim($companyName) !== '' ? trim($companyName) : 'Guibone Accounting Services (GAS)';
    return monitoring_payment_deadline_email_title($statusName) . ' from ' . $prefix;
}

function monitoring_payment_deadline_email_intro(string $statusName): string
{
    if (monitoring_payment_deadline_is_paid_status($statusName)) {
        return 'Your payment receipt has been reviewed and approved. This payment is now marked as paid.';
    }
    if (monitoring_payment_deadline_is_rejected_status($statusName)) {
        return 'Your payment receipt has been reviewed and could not be approved.';
    }
    if (monitoring_status_matches($statusName, [MONITORING_PAYMENT_STATUS_DUE_TODAY])) {
        return 'Our records show the payment for this service is due today.';
    }
    if (monitoring_status_matches($statusName, [MONITORING_PAYMENT_STATUS_LAST_DAY_EXTENSION])) {
        return 'This is a reminder that the payment extension for this service ends today.';
    }
    if (monitoring_status_matches($statusName, [MONITORING_PAYMENT_STATUS_PENALTY])) {
        return 'Our records show this payment is past its due date and needs review.';
    }

    return 'Your payment status has been updated.';
}
function monitoring_payment_deadline_client_message(array $context, string $statusName, array $deadlineInfo = []): string
{
    $serviceLabel = monitoring_payment_deadline_service_label($context);
    $dateKey = monitoring_payment_deadline_notification_date_key($context, $deadlineInfo);
    $dueDateLabel = $dateKey !== 'none' ? monitoring_payment_deadline_format_date_label($dateKey) : 'not set';

    return 'Payment Status Update' . "\n"
        . monitoring_payment_deadline_status_intro($statusName) . "\n"
        . 'Service: ' . $serviceLabel . "\n"
        . 'Status: ' . $statusName . "\n"
        . 'Due date: ' . $dueDateLabel;
}

function monitoring_payment_deadline_admin_message(array $context, string $statusName, array $deadlineInfo = []): string
{
    $clientName = monitoring_payment_deadline_client_name($context);
    $serviceLabel = monitoring_payment_deadline_service_label($context);
    $dateKey = monitoring_payment_deadline_notification_date_key($context, $deadlineInfo);
    $dueDateLabel = $dateKey !== 'none' ? monitoring_payment_deadline_format_date_label($dateKey) : 'not set';

    return 'Payment Status Update' . "\n"
        . $clientName . "'s payment is now " . $statusName . ".\n"
        . 'Service: ' . $serviceLabel . "\n"
        . 'Due date: ' . $dueDateLabel;
}

function monitoring_payment_deadline_admin_user_ids(PDO $conn): array
{
    static $cache = null;
    if (is_array($cache)) {
        return $cache;
    }

    $roleId = defined('MONITORING_ROLE_ADMIN') ? (int)MONITORING_ROLE_ADMIN : 1;
    try {
        $stmt = $conn->prepare('SELECT User_id FROM user WHERE Role_id = :role_id');
        $stmt->execute([':role_id' => $roleId]);
        $rows = $stmt->fetchAll(PDO::FETCH_COLUMN) ?: [];
    } catch (Throwable $__) {
        $rows = [];
    }

    $ids = [];
    foreach ($rows as $row) {
        $userId = (int)$row;
        if ($userId > 0) {
            $ids[$userId] = true;
        }
    }

    $cache = array_values(array_map('intval', array_keys($ids)));
    return $cache;
}

function monitoring_payment_deadline_fetch_notification_context(PDO $conn, int $paymentId): ?array
{
    if ($paymentId <= 0) {
        return null;
    }

    $durationDaysSelect = monitoring_payment_deadline_services_has_duration_days_column($conn)
        ? 's.duration_days AS service_duration_days'
        : 'NULL AS service_duration_days';

    try {
        $stmt = $conn->prepare(
            "SELECT p.payment_ID AS payment_id,
                    p.Client_ID AS client_id,
                    p.appointment_ID AS appointment_id,
                    p.Status_ID AS payment_status_id,
                    p.Date AS payment_date,
                    st.Status_name AS payment_status_name,
                    pt.type_name AS payment_method_name,
                    p.reference_number AS payment_reference_number,
                    c.User_id AS client_user_id,
                    c.First_name AS client_first_name,
                    c.Middle_name AS client_middle_name,
                    c.Last_name AS client_last_name,
                    c.Email AS client_email,
                    u.Email AS user_email,
                    u.Username AS client_username,
                    a.Status_ID AS appointment_status_id,
                    ast.Status_name AS appointment_status_name,
                    a.Date AS appointment_date,
                    a.Date AS Date,
                    s.Name AS service_name,
                    s.description AS service_description,
                    {$durationDaysSelect}
             FROM payment p
             LEFT JOIN status st ON st.Status_id = p.Status_ID
             LEFT JOIN payment_type pt ON pt.payment_type_ID = p.payment_type_ID
             LEFT JOIN client c ON c.Client_ID = p.Client_ID
             LEFT JOIN user u ON u.User_id = c.User_id
             LEFT JOIN appointment a ON a.Appointment_ID = p.appointment_ID
             LEFT JOIN status ast ON ast.Status_id = a.Status_ID
             LEFT JOIN services_type s ON s.Services_type_Id = a.Services_type_Id
             WHERE p.payment_ID = :payment_id
             LIMIT 1"
        );
        $stmt->execute([':payment_id' => $paymentId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC) ?: null;
    } catch (Throwable $__) {
        return null;
    }

    return is_array($row) ? $row : null;
}

function monitoring_payment_deadline_context_deadline_info(PDO $conn, array $context): array
{
    $appointmentId = (int)($context['appointment_id'] ?? 0);
    if ($appointmentId <= 0) {
        return [
            'due_date' => null,
            'extension_until' => null,
            'deadline_source' => 'none',
        ];
    }

    $isApproved = monitoring_payment_deadline_is_approved_appointment(
        (string)($context['appointment_status_name'] ?? ''),
        $context['appointment_status_id'] ?? null
    );
    if (!$isApproved) {
        return [
            'due_date' => null,
            'extension_until' => null,
            'deadline_source' => 'none',
        ];
    }

    $deadlinesByAppointment = monitoring_payment_deadline_fetch_task_deadlines($conn, [$appointmentId]);
    $deadlineInfo = $deadlinesByAppointment[$appointmentId] ?? null;
    $taskDueDate = is_array($deadlineInfo)
        ? monitoring_payment_deadline_parse_date($deadlineInfo['due_date'] ?? '')
        : null;
    $serviceDurationDays = monitoring_payment_deadline_service_duration_days($context);
    $serviceDueDate = (!$taskDueDate instanceof DateTimeImmutable)
        ? monitoring_payment_deadline_calculate_service_due_date($context, $serviceDurationDays)
        : null;
    $dueDate = $taskDueDate instanceof DateTimeImmutable ? $taskDueDate : $serviceDueDate;
    $extensionDays = monitoring_payment_deadline_extension_days($serviceDurationDays);

    return [
        'due_date' => $dueDate instanceof DateTimeImmutable ? $dueDate->format('Y-m-d') : null,
        'extension_until' => monitoring_payment_deadline_extension_until($dueDate, $extensionDays),
        'deadline_source' => $taskDueDate instanceof DateTimeImmutable
            ? 'task'
            : ($serviceDueDate instanceof DateTimeImmutable ? 'service_duration' : 'none'),
    ];
}

function monitoring_payment_deadline_existing_notification(PDO $conn, int $userId, string $type): ?array
{
    if ($userId <= 0 || trim($type) === '') {
        return null;
    }

    try {
        $stmt = $conn->prepare(
            'SELECT notifications_ID, is_read
             FROM notifications
             WHERE user_id = :user_id
               AND type = :type
             ORDER BY notifications_ID DESC
             LIMIT 1'
        );
        $stmt->execute([
            ':user_id' => $userId,
            ':type' => trim($type),
        ]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC) ?: null;
    } catch (Throwable $__) {
        return null;
    }

    return is_array($row) ? $row : null;
}
function monitoring_payment_deadline_notification_exists(PDO $conn, int $userId, string $type): bool
{
    if ($userId <= 0 || trim($type) === '') {
        return false;
    }

    try {
        $stmt = $conn->prepare(
            'SELECT 1
             FROM notifications
             WHERE user_id = :user_id
               AND type = :type
             LIMIT 1'
        );
        $stmt->execute([
            ':user_id' => $userId,
            ':type' => trim($type),
        ]);

        return $stmt->fetchColumn() !== false;
    } catch (Throwable $__) {
        return false;
    }
}

function monitoring_payment_deadline_insert_notification(
    PDO $conn,
    int $userId,
    string $type,
    string $message,
    ?int $senderId = null,
    bool $reactivateExisting = false
): bool {
    $type = trim($type);
    $message = trim($message);
    if ($userId <= 0 || $type === '' || $message === '') {
        return false;
    }

    $existingNotification = monitoring_payment_deadline_existing_notification($conn, $userId, $type);
    if (is_array($existingNotification)) {
        if (!$reactivateExisting) {
            return false;
        }

        $notificationId = (int)($existingNotification['notifications_ID'] ?? 0);
        if ($notificationId <= 0) {
            return false;
        }

        $stmt = $conn->prepare(
            'UPDATE notifications
             SET sender_id = :sender_id,
                 message = :message,
                 is_read = 0,
                 created_at = CURRENT_TIMESTAMP
             WHERE notifications_ID = :notification_id
               AND user_id = :user_id
             LIMIT 1'
        );
        $stmt->execute([
            ':sender_id' => ($senderId !== null && $senderId > 0) ? $senderId : null,
            ':message' => $message,
            ':notification_id' => $notificationId,
            ':user_id' => $userId,
        ]);

        return true;
    }

    $stmt = $conn->prepare(
        'INSERT INTO notifications (user_id, sender_id, type, message, is_read)
         VALUES (:user_id, :sender_id, :type, :message, 0)'
    );
    $stmt->execute([
        ':user_id' => $userId,
        ':sender_id' => ($senderId !== null && $senderId > 0) ? $senderId : null,
        ':type' => $type,
        ':message' => $message,
    ]);

    return true;
}
function monitoring_payment_deadline_send_client_email(PDO $conn, array $context, string $statusName, array $deadlineInfo = [], string $reviewNote = ''): array
{
    $email = monitoring_payment_deadline_client_email($context);
    if ($email === '') {
        return [
            'attempted' => false,
            'sent' => false,
            'message' => 'No valid client email was found.',
        ];
    }

    $smtp = monitoring_get_system_smtp_settings($conn);
    $smtpUser = trim((string)($smtp['user'] ?? ''));
    $smtpPass = trim((string)($smtp['pass'] ?? ''));
    $smtpHost = trim((string)($smtp['host'] ?? 'smtp.gmail.com'));
    $smtpPort = (int)($smtp['port'] ?? 587);
    if ($smtpUser === '' || !filter_var($smtpUser, FILTER_VALIDATE_EMAIL) || $smtpPass === '' || $smtpHost === '' || $smtpPort <= 0) {
        return [
            'attempted' => false,
            'sent' => false,
            'message' => 'SMTP is not configured.',
        ];
    }

    $companyName = monitoring_get_system_company_name($conn);
    $supportEmail = monitoring_get_system_support_email($conn);
    $clientName = monitoring_payment_deadline_client_name($context);
    $serviceLabel = monitoring_payment_deadline_service_label($context);
    $dateKey = monitoring_payment_deadline_notification_date_key($context, $deadlineInfo);
    $dueDateLabel = $dateKey !== 'none' ? monitoring_payment_deadline_format_date_label($dateKey) : 'not set';
    if (monitoring_payment_deadline_is_review_result_status($statusName) && strtolower($dueDateLabel) === 'not set') {
        $dueDateLabel = 'Not applicable';
    }
    $emailTitle = monitoring_payment_deadline_email_title($statusName);
    $emailIntro = monitoring_payment_deadline_email_intro($statusName);
    $emailActionNote = monitoring_payment_deadline_email_action_note($statusName);
    $reviewNote = monitoring_payment_deadline_is_rejected_status($statusName)
        ? trim(str_replace(["\r\n", "\r"], "\n", (string)$reviewNote))
        : '';
    $reviewNote = preg_replace('/\n{3,}/', "\n\n", (string)$reviewNote);

    $senderEmail = $smtpUser;
    $senderName = $companyName !== '' ? $companyName : 'Guibone Accounting Services (GAS)';
    $recipientName = $clientName !== '' ? $clientName : 'Client';
    $replyToEmail = $supportEmail !== '' ? $supportEmail : '';
    $replyToName = $companyName !== '' ? $companyName . ' Support' : 'Guibone Support';

    $safeCompanyName = htmlspecialchars($senderName, ENT_QUOTES, 'UTF-8');
    $safeClientName = htmlspecialchars($recipientName, ENT_QUOTES, 'UTF-8');
    $safeServiceLabel = htmlspecialchars($serviceLabel, ENT_QUOTES, 'UTF-8');
    $safeStatusName = htmlspecialchars($statusName, ENT_QUOTES, 'UTF-8');
    $safeDueDateLabel = htmlspecialchars($dueDateLabel, ENT_QUOTES, 'UTF-8');
    $safeEmailTitle = htmlspecialchars($emailTitle, ENT_QUOTES, 'UTF-8');
    $safeEmailIntro = htmlspecialchars($emailIntro, ENT_QUOTES, 'UTF-8');
    $safeEmailActionNote = htmlspecialchars($emailActionNote, ENT_QUOTES, 'UTF-8');
    $safeReviewNote = nl2br(htmlspecialchars($reviewNote, ENT_QUOTES, 'UTF-8'), false);

    $mail = new \PHPMailer\PHPMailer\PHPMailer(true);

    try {
        $mail->isSMTP();
        $mail->Host = $smtpHost;
        $mail->SMTPAuth = true;
        $mail->Username = $smtpUser;
        $mail->Password = $smtpPass;
        $mail->SMTPSecure = \PHPMailer\PHPMailer\PHPMailer::ENCRYPTION_STARTTLS;
        $mail->Port = $smtpPort;
        // This runs from notification_list.php, which the client polls, so an
        // unreachable SMTP host must not hold the request open. PHPMailer defaults
        // both of these to 300s; a failed send is retried on the next monitor pass.
        $mail->Timeout = MONITORING_PAYMENT_EMAIL_TIMEOUT_SECONDS;
        $mail->getSMTPInstance()->Timelimit = MONITORING_PAYMENT_EMAIL_TIMEOUT_SECONDS;
        $mail->WordWrap = 78;
        $mail->Priority = 3;

        // This used to hand-roll the anti-spam settings: CharSet, encoding,
        // Hostname, Auto-Submitted and X-Auto-Response-Suppress were all set
        // here. They now come from the shared helper, which does the same and
        // adds the two this copy was missing - a Message-ID on the sender's own
        // domain instead of <...@localhost>, and List-Unsubscribe. Setting them
        // in both places would have put two of each header on every message,
        // which filters score against on its own.
        monitoring_mail_harden_deliverability($mail, $senderEmail, $replyToEmail);

        // Also sets the envelope sender, so the Return-Path stays aligned.
        $mail->setFrom($senderEmail, $senderName);
        if ($replyToEmail !== '') {
            $mail->addReplyTo($replyToEmail, $replyToName);
        }
        $mail->addAddress($email, $recipientName);
        $mail->Subject = monitoring_payment_deadline_email_subject($companyName, $statusName);
        $mail->isHTML(true);

        $mail->Body = '<!doctype html>'
            . '<html><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head>'
            . '<body style="margin:0;padding:0;background:#f3f4f6;">'
            . '  <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#f3f4f6;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;">'
            . '    <tr>'
            . '      <td align="center">'
            . '        <table role="presentation" cellpadding="0" cellspacing="0" width="600" style="max-width:600px;width:100%;background:#ffffff;border:1px solid #e5e7eb;border-radius:10px;overflow:hidden;">'
            . '          <tr>'
            . '            <td style="padding:18px 22px;border-bottom:1px solid #e5e7eb;background:#ffffff;color:#111827;">'
            . '              <div style="font-size:12px;line-height:1.4;color:#6b7280;">' . $safeCompanyName . '</div>'
            . '              <div style="margin-top:5px;font-size:18px;line-height:1.35;font-weight:700;color:#111827;">' . $safeEmailTitle . '</div>'
            . '            </td>'
            . '          </tr>'
            . '          <tr>'
            . '            <td style="padding:22px;color:#111827;font-size:13px;line-height:1.6;">'
            . '              <p style="margin:0 0 14px;">Hello ' . $safeClientName . ',</p>'
            . '              <p style="margin:0 0 16px;color:#374151;">' . $safeEmailIntro . '</p>'
            . '              <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:0 0 16px;border:1px solid #e5e7eb;border-collapse:collapse;font-size:13px;line-height:1.5;">'
            . '                <tr>'
            . '                  <td style="width:118px;padding:9px 12px;border-bottom:1px solid #e5e7eb;background:#f9fafb;color:#6b7280;font-size:12px;font-weight:700;vertical-align:top;">Service</td>'
            . '                  <td style="padding:9px 12px;border-bottom:1px solid #e5e7eb;color:#111827;font-weight:600;vertical-align:top;">' . $safeServiceLabel . '</td>'
            . '                </tr>'
            . '                <tr>'
            . '                  <td style="width:118px;padding:9px 12px;border-bottom:1px solid #e5e7eb;background:#f9fafb;color:#6b7280;font-size:12px;font-weight:700;vertical-align:top;">Status</td>'
            . '                  <td style="padding:9px 12px;border-bottom:1px solid #e5e7eb;color:#111827;font-weight:600;vertical-align:top;">' . $safeStatusName . '</td>'
            . '                </tr>'
            . '                <tr>'
            . '                  <td style="width:118px;padding:9px 12px;background:#f9fafb;color:#6b7280;font-size:12px;font-weight:700;vertical-align:top;">Due date</td>'
            . '                  <td style="padding:9px 12px;color:#111827;font-weight:600;vertical-align:top;">' . $safeDueDateLabel . '</td>'
            . '                </tr>'
            . '              </table>'
            . ($safeReviewNote !== ''
                ? '              <div style="margin:0 0 16px;padding:12px;border:1px solid #fecaca;background:#fff1f2;border-radius:8px;">'
                    . '<div style="margin:0 0 6px;color:#991b1b;font-size:12px;font-weight:700;">Reason for rejection</div>'
                    . '<div style="color:#111827;font-size:13px;line-height:1.55;">' . $safeReviewNote . '</div>'
                    . '</div>'
                : '')
            . ($safeEmailActionNote !== ''
                ? '              <p style="margin:0 0 14px;color:#374151;">' . $safeEmailActionNote . '</p>'
                : '')
            . '              <p style="margin:0 0 14px;color:#374151;">Please review your client dashboard for the latest payment information. If this has already been settled, contact support for confirmation.</p>'
            . '              <p style="margin:0 0 16px;color:#111827;">Thank you,<br />' . $safeCompanyName . '</p>'
            . '              <p style="margin:0;padding-top:14px;border-top:1px solid #e5e7eb;color:#6b7280;font-size:12px;line-height:1.5;">This is an automated account notice from ' . $safeCompanyName . '.</p>'
            . '            </td>'
            . '          </tr>'
            . '        </table>'
            . '      </td>'
            . '    </tr>'
            . '  </table>'
            . '</body></html>';

        $mail->AltBody = $emailTitle . "\n\n"
            . "Hello {$recipientName},\n\n"
            . $emailIntro . "\n\n"
            . "Service: {$serviceLabel}\n"
            . "Status: {$statusName}\n"
            . "Due date: {$dueDateLabel}\n\n"
            . ($reviewNote !== '' ? "Reason for rejection: {$reviewNote}\n\n" : '')
            . ($emailActionNote !== '' ? $emailActionNote . "\n\n" : '')
            . "Please review your client dashboard for the latest payment information. If this has already been settled, you may contact support for confirmation.\n\n"
            . "Thank you,\n{$senderName}";

        $mail->send();

        return [
            'attempted' => true,
            'sent' => true,
            'message' => 'Payment status email sent to ' . $email . '.',
        ];
    } catch (Throwable $e) {
        error_log('payment deadline mailer error: ' . $e->getMessage());
        return [
            'attempted' => true,
            'sent' => false,
            'message' => 'Payment status email could not be sent.',
        ];
    }
}

function monitoring_payment_deadline_send_review_status_email(PDO $conn, int $paymentId, string $statusName, string $reviewNote = ''): array
{
    if ($paymentId <= 0 || !monitoring_payment_deadline_is_review_result_status($statusName)) {
        return [
            'attempted' => false,
            'sent' => false,
            'message' => '',
        ];
    }

    $context = monitoring_payment_deadline_fetch_notification_context($conn, $paymentId);
    if (!is_array($context)) {
        return [
            'attempted' => false,
            'sent' => false,
            'message' => 'Payment email could not be prepared.',
        ];
    }

    $deadlineInfo = monitoring_payment_deadline_context_deadline_info($conn, $context);
    return monitoring_payment_deadline_send_client_email($conn, $context, $statusName, $deadlineInfo, $reviewNote);
}

function monitoring_payment_deadline_fetch_appointment_notification_context(PDO $conn, int $appointmentId): ?array
{
    if ($appointmentId <= 0) {
        return null;
    }

    $appointments = monitoring_payment_deadline_fetch_appointments($conn, [$appointmentId]);
    $context = $appointments[$appointmentId] ?? null;

    return is_array($context) ? $context : null;
}

function monitoring_payment_deadline_empty_notification_summary(): array
{
    return [
        'notifications' => 0,
        'client_notification_inserted' => false,
        'email' => [
            'attempted' => false,
            'sent' => false,
            'message' => '',
        ],
    ];
}

function monitoring_payment_deadline_notify_context_status(
    PDO $conn,
    array $context,
    string $statusName,
    array $deadlineInfo = [],
    bool $sendClientEmail = false,
    ?int $senderId = null,
    bool $reactivateExistingNotifications = false,
    string $source = 'payment'
): array {
    $summary = monitoring_payment_deadline_empty_notification_summary();
    $kind = monitoring_payment_deadline_notification_kind($statusName);
    if ($kind === null) {
        return $summary;
    }

    $source = strtolower(trim($source)) === 'appointment' ? 'appointment' : 'payment';
    $targetId = $source === 'appointment'
        ? (int)($context['appointment_id'] ?? $context['Appointment_ID'] ?? 0)
        : (int)($context['payment_id'] ?? $context['payment_ID'] ?? 0);
    if ($targetId <= 0) {
        return $summary;
    }

    if (empty($deadlineInfo)) {
        $deadlineInfo = monitoring_payment_deadline_context_deadline_info($conn, $context);
    }

    $dateKey = monitoring_payment_deadline_notification_date_key($context, $deadlineInfo);
    $notificationType = monitoring_payment_deadline_notification_type($targetId, $kind, $dateKey, $source);
    $clientMessage = monitoring_payment_deadline_client_message($context, $statusName, $deadlineInfo);
    $adminMessage = monitoring_payment_deadline_admin_message($context, $statusName, $deadlineInfo);

    $clientUserId = (int)($context['client_user_id'] ?? 0);
    if ($clientUserId > 0 && monitoring_payment_deadline_insert_notification($conn, $clientUserId, $notificationType, $clientMessage, $senderId, $reactivateExistingNotifications)) {
        $summary['notifications'] += 1;
        $summary['client_notification_inserted'] = true;
    }

    foreach (monitoring_payment_deadline_admin_user_ids($conn) as $adminUserId) {
        if (monitoring_payment_deadline_insert_notification($conn, (int)$adminUserId, $notificationType, $adminMessage, $senderId, $reactivateExistingNotifications)) {
            $summary['notifications'] += 1;
        }
    }

    if ($sendClientEmail || $summary['client_notification_inserted']) {
        $summary['email'] = monitoring_payment_deadline_send_client_email($conn, $context, $statusName, $deadlineInfo);
    }

    return $summary;
}

function monitoring_payment_deadline_notify_payment_status(
    PDO $conn,
    int $paymentId,
    string $statusName,
    array $deadlineInfo = [],
    bool $sendClientEmail = false,
    ?int $senderId = null,
    bool $reactivateExistingNotifications = false
): array {
    if ($paymentId <= 0) {
        return monitoring_payment_deadline_empty_notification_summary();
    }

    $context = monitoring_payment_deadline_fetch_notification_context($conn, $paymentId);
    if (!is_array($context)) {
        return monitoring_payment_deadline_empty_notification_summary();
    }

    return monitoring_payment_deadline_notify_context_status(
        $conn,
        $context,
        $statusName,
        $deadlineInfo,
        $sendClientEmail,
        $senderId,
        $reactivateExistingNotifications,
        'payment'
    );
}

function monitoring_payment_deadline_notify_appointment_status(
    PDO $conn,
    int $appointmentId,
    string $statusName,
    array $deadlineInfo = [],
    bool $sendClientEmail = false,
    ?int $senderId = null,
    bool $reactivateExistingNotifications = false
): array {
    if ($appointmentId <= 0) {
        return monitoring_payment_deadline_empty_notification_summary();
    }

    $context = monitoring_payment_deadline_fetch_appointment_notification_context($conn, $appointmentId);
    if (!is_array($context)) {
        return monitoring_payment_deadline_empty_notification_summary();
    }

    return monitoring_payment_deadline_notify_context_status(
        $conn,
        $context,
        $statusName,
        $deadlineInfo,
        $sendClientEmail,
        $senderId,
        $reactivateExistingNotifications,
        'appointment'
    );
}
function monitoring_payment_deadline_fetch_monitor_appointment_ids(PDO $conn, ?int $clientId = null): array
{
    try {
        $sql = 'SELECT DISTINCT a.Appointment_ID
                FROM appointment a';
        $params = [];
        if ($clientId !== null && $clientId > 0) {
            $sql .= ' WHERE a.Client_ID = :client_id';
            $params[':client_id'] = $clientId;
        }
        $sql .= ' ORDER BY a.Appointment_ID DESC';

        $stmt = $conn->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll(PDO::FETCH_COLUMN) ?: [];
    } catch (Throwable $__) {
        return [];
    }

    return monitoring_payment_deadline_normalize_ids($rows);
}
function monitoring_filter_current_payment_status_notifications(PDO $conn, array $notifications): array
{
    if (empty($notifications)) {
        return [];
    }

    // Resolve every appointment-sourced notification in one batch. Doing this inside the
    // loop meant a full monitor run (and a client_services scan) per notification.
    $parsedByIndex = [];
    $appointmentIds = [];
    foreach ($notifications as $index => $notification) {
        $parsed = monitoring_payment_deadline_parse_notification_type((string)($notification['type'] ?? ''));
        $parsedByIndex[$index] = $parsed;
        if ($parsed === null || (string)($parsed['source'] ?? 'payment') !== 'appointment') {
            continue;
        }

        $appointmentId = (int)($parsed['appointment_id'] ?? 0);
        if ($appointmentId > 0) {
            $appointmentIds[$appointmentId] = true;
        }
    }

    $appointmentIds = array_map('intval', array_keys($appointmentIds));
    $paymentsByAppointment = $appointmentIds
        ? monitoring_payment_deadline_fetch_latest_payments($conn, $appointmentIds)
        : [];

    // An appointment that already has a payment row is represented by a payment-sourced
    // notification instead, so it never needs the appointment monitor pass.
    $monitorIds = [];
    foreach ($appointmentIds as $appointmentId) {
        if (!isset($paymentsByAppointment[$appointmentId])) {
            $monitorIds[] = $appointmentId;
        }
    }

    $monitorSummary = $monitorIds ? monitoring_run_payment_deadline_monitor($conn, $monitorIds) : [];
    $appointmentContexts = $monitorIds ? monitoring_payment_deadline_fetch_appointments($conn, $monitorIds) : [];

    $filtered = [];
    foreach ($notifications as $index => $notification) {
        $parsed = $parsedByIndex[$index] ?? null;
        if ($parsed === null) {
            $filtered[] = $notification;
            continue;
        }

        $source = (string)($parsed['source'] ?? 'payment');
        if ($source === 'appointment') {
            $appointmentId = (int)($parsed['appointment_id'] ?? 0);
            if ($appointmentId <= 0 || isset($paymentsByAppointment[$appointmentId])) {
                continue;
            }

            $current = $monitorSummary[$appointmentId] ?? null;
            if (!is_array($current)) {
                continue;
            }

            $currentKind = monitoring_payment_deadline_notification_kind((string)($current['status_name'] ?? ''));
            if ($currentKind === null || $currentKind !== (string)$parsed['kind']) {
                continue;
            }

            $context = $appointmentContexts[$appointmentId] ?? null;
            if (!is_array($context)) {
                continue;
            }

            $currentDateKey = monitoring_payment_deadline_notification_date_key($context, $current);
            if ($currentDateKey !== (string)$parsed['date_key']) {
                continue;
            }

            $filtered[] = $notification;
            continue;
        }

        $context = monitoring_payment_deadline_fetch_notification_context($conn, (int)($parsed['payment_id'] ?? 0));
        if (!is_array($context)) {
            continue;
        }

        $statusName = (string)($context['payment_status_name'] ?? '');
        $currentKind = monitoring_payment_deadline_notification_kind($statusName);
        if ($currentKind === null || $currentKind !== (string)$parsed['kind']) {
            continue;
        }

        $deadlineInfo = monitoring_payment_deadline_context_deadline_info($conn, $context);
        $currentDateKey = monitoring_payment_deadline_notification_date_key($context, $deadlineInfo);
        if ($currentDateKey !== (string)$parsed['date_key']) {
            continue;
        }

        $filtered[] = $notification;
    }

    return $filtered;
}
/**
 * @param bool $notify Whether to re-run the notification pass for rows whose
 *   status did not move. The returned summary is identical either way - it is
 *   built from the reads above, not from the notifications - so a caller that
 *   only needs the deadlines for display can pass false. A status the monitor
 *   actually changes still notifies regardless: that is a real transition, not
 *   the repeat work this flag exists to suppress.
 *
 *   appointment_list.php needs the summary on every call but is polled by the
 *   sidebar several times per ten seconds, and re-running the notification pass
 *   at that rate is pure repetition - deadlines are day-granularity.
 */
function monitoring_run_payment_deadline_monitor(PDO $conn, array $appointmentIds, bool $notify = true): array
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
        $statusChangedByDeadline = false;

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
                $statusChangedByDeadline = true;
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

        if (($notify || $statusChangedByDeadline) && monitoring_payment_deadline_is_notifiable_payment_status($effectiveStatusName)) {
            try {
                if (is_array($paymentRow)) {
                    monitoring_payment_deadline_notify_payment_status($conn, (int)($paymentRow['payment_ID'] ?? 0), $effectiveStatusName, $summaryByAppointment[$appointmentId], $statusChangedByDeadline, null, $statusChangedByDeadline);
                } else {
                    monitoring_payment_deadline_notify_appointment_status($conn, $appointmentId, $effectiveStatusName, $summaryByAppointment[$appointmentId], false, null, false);
                }
            } catch (Throwable $__) {
            }
        }
    }

    return $summaryByAppointment;
}
