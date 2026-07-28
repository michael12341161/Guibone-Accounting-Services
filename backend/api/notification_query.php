<?php

/**
 * Single source of truth for "which notifications does this user currently have".
 *
 * notification_list.php and notification_mark_read.php both report an unread count.
 * They used to compute it differently - the list counted rows that survived the
 * staleness filters, while mark_read counted the raw table - so the two endpoints
 * could disagree. Both now go through here.
 */

require_once __DIR__ . '/business_permit_expiry_monitor.php';
require_once __DIR__ . '/task_deadline_monitor.php';
require_once __DIR__ . '/payment_deadline_monitor.php';

/**
 * Newest-first cap on how many rows are read per request.
 *
 * Nothing prunes the notifications table, so this query used to grow without bound and
 * was re-run by every poll. The cap is well above what the panel can usefully show; the
 * staleness filters then narrow it further.
 */
const MONITORING_NOTIFICATION_FETCH_LIMIT = 200;

function monitoring_notification_fetch_limit(): int
{
    $configured = filter_var(getenv('NOTIFICATION_FETCH_LIMIT'), FILTER_VALIDATE_INT);
    if ($configured === false || $configured < 1) {
        return MONITORING_NOTIFICATION_FETCH_LIMIT;
    }

    return (int)$configured;
}

/**
 * Returns the user's current notifications, newest first, with stale rows removed.
 */
function monitoring_fetch_current_notifications(PDO $conn, int $userId): array
{
    if ($userId <= 0) {
        return [];
    }

    $stmt = $conn->prepare(
        'SELECT notifications_ID,
                user_id,
                sender_id,
                type,
                message,
                is_read,
                created_at
         FROM notifications
         WHERE user_id = :uid
         ORDER BY created_at DESC, notifications_ID DESC
         LIMIT :row_limit'
    );
    $stmt->bindValue(':uid', $userId, PDO::PARAM_INT);
    $stmt->bindValue(':row_limit', monitoring_notification_fetch_limit(), PDO::PARAM_INT);
    $stmt->execute();
    $rows = $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];

    $rows = monitoring_filter_current_task_deadline_notifications($conn, $rows);
    $rows = monitoring_filter_current_business_permit_notifications($conn, $rows);
    $rows = monitoring_filter_current_payment_status_notifications($conn, $rows);

    return $rows;
}

function monitoring_count_unread_notifications(array $rows): int
{
    $unreadCount = 0;
    foreach ($rows as $row) {
        if ((int)($row['is_read'] ?? 0) === 0) {
            $unreadCount++;
        }
    }

    return $unreadCount;
}
