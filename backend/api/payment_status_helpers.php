<?php
// Payment-status resolution shared by appointment_update.php and
// payment_update_status.php, which both map free-form status input onto the
// PAYMENT rows of the polymorphic `status` table.

require_once __DIR__ . '/status_helpers.php';

function normalizePaymentStatusInput(string $value): string
{
    $normalized = strtolower(trim($value));
    $normalized = str_replace(['_', '-'], ' ', $normalized);
    $normalized = preg_replace('/\s+/', ' ', (string)$normalized);
    $compact = str_replace(' ', '', (string)$normalized);

    if ($normalized === 'approved' || $normalized === 'complete' || $normalized === 'completed') {
        return 'paid';
    }
    if ($normalized === 'rejected' || $normalized === 'declined' || $normalized === 'decline') {
        return 'reject';
    }
    if ($compact === 'duetoday') {
        return 'due today';
    }
    if ($compact === 'lastdayextension' || $normalized === 'extension') {
        return 'last day extension';
    }

    return trim((string)$normalized);
}

function ensurePaymentStatusName(PDO $conn, string $statusName): void
{
    $name = trim($statusName);
    if ($name === '') {
        return;
    }

    try {
        $stmt = $conn->prepare(
            'INSERT IGNORE INTO status (Status_group, Status_name)
             VALUES ("PAYMENT", :status_name)'
        );
        $stmt->execute([':status_name' => $name]);
    } catch (Throwable $__) {
        // Status validation below will report unsupported configuration if insert is unavailable.
    }
}

function resolvePaymentStatusRecord(PDO $conn, string $statusInput): ?array
{
    $normalized = normalizePaymentStatusInput($statusInput);
    $candidates = [];

    if ($normalized === 'pending') {
        $candidates = ['Pending'];
    } elseif ($normalized === 'due today' || $normalized === 'duetoday' || $normalized === 'due_today') {
        $candidates = ['Due Today'];
    } elseif ($normalized === 'last day extension' || $normalized === 'lastdayextension' || $normalized === 'last_day_extension') {
        $candidates = ['Last Day Extension'];
    } elseif ($normalized === 'penalty') {
        $candidates = ['Penalty'];
    } elseif ($normalized === 'processing') {
        $candidates = ['Processing'];
    } elseif ($normalized === 'paid') {
        $candidates = ['Paid'];
    } elseif ($normalized === 'reject') {
        $candidates = ['Reject', 'Rejected', 'Declined'];
    }

    if (empty($candidates)) {
        return null;
    }

    if (($candidates[0] ?? '') === 'Last Day Extension') {
        ensurePaymentStatusName($conn, $candidates[0]);
    }

    $statusId = monitoring_resolve_status_id($conn, 'PAYMENT', $candidates);
    if ($statusId === null || $statusId <= 0) {
        return null;
    }

    $stmt = $conn->prepare(
        'SELECT Status_name
         FROM status
         WHERE Status_id = :status_id
         LIMIT 1'
    );
    $stmt->execute([':status_id' => $statusId]);
    $statusName = trim((string)($stmt->fetchColumn() ?: ''));

    return [
        'id' => $statusId,
        'name' => $statusName !== '' ? $statusName : $candidates[0],
    ];
}
