<?php
require_once __DIR__ . '/../rate_limit.php';
monitoring_enforce_rate_limit();

require_once __DIR__ . '/notification_helpers.php';

/**
 * Administrator alerts for account lockouts, blocks and abusive traffic.
 *
 * These events already reach the audit log, but the audit log is somewhere an
 * administrator has to go and look. The point of these notifications is that
 * nobody has to: a blocked account or a burst of rate-limited traffic shows up
 * in the bell like any other alert.
 *
 * Two rules shape everything here:
 *
 *  1. Never let an alert cost more than the event it reports. Anything an
 *     anonymous caller can trigger at will is aggregated by
 *     security_event_spool.php and reported once per window, not per event.
 *  2. Never let an alert break the thing it is reporting on. Every caller
 *     wraps these in try/catch - a sign-in must still be refused correctly even
 *     if no administrator can be told about it.
 *
 * The message builders are pure so the wording can be tested without a
 * database. See tests/Unit/SecurityAlertNoticeTest.php.
 */

/** notifications.type is varchar(50); every type below must fit with its id. */
const MONITORING_SECURITY_ALERT_ACCOUNT_LOCKED = 'security_account_locked';
const MONITORING_SECURITY_ALERT_ACCOUNT_BLOCKED = 'security_account_blocked';
const MONITORING_SECURITY_ALERT_RATE_LIMIT = 'security_rate_limit';
const MONITORING_SECURITY_ALERT_UNKNOWN_LOGIN = 'security_unknown_login';

/** Repeat alerts for the same account collapse inside this window. */
const MONITORING_SECURITY_ALERT_COOLDOWN_SECONDS = 900; // 15 minutes

if (!function_exists('monitoring_security_alert_admin_role_id')) {
    function monitoring_security_alert_admin_role_id(PDO $conn): int
    {
        $roleId = defined('MONITORING_ROLE_ADMIN') ? (int)MONITORING_ROLE_ADMIN : 1;

        try {
            $stmt = $conn->prepare(
                "SELECT Role_id FROM role WHERE LOWER(Role_name) IN ('admin', 'administrator') LIMIT 1"
            );
            $stmt->execute();
            $resolved = $stmt->fetchColumn();
            if ($resolved) {
                $roleId = (int)$resolved;
            }
        } catch (Throwable $__) {
            // A renamed or missing role row falls back to the constant rather
            // than losing the alert entirely.
        }

        return $roleId;
    }
}

if (!function_exists('monitoring_security_alert_admin_user_ids')) {
    /**
     * @return array<int, int>
     */
    function monitoring_security_alert_admin_user_ids(PDO $conn): array
    {
        $roleId = monitoring_security_alert_admin_role_id($conn);
        if ($roleId <= 0) {
            return [];
        }

        try {
            $stmt = $conn->prepare('SELECT User_id FROM user WHERE Role_id = :rid');
            $stmt->execute([':rid' => $roleId]);
            $rows = $stmt->fetchAll(PDO::FETCH_COLUMN) ?: [];
        } catch (Throwable $__) {
            return [];
        }

        $ids = [];
        foreach ($rows as $row) {
            $id = (int)$row;
            if ($id > 0) {
                $ids[$id] = true;
            }
        }

        return array_keys($ids);
    }
}

if (!function_exists('monitoring_security_alert_recently_sent')) {
    /**
     * True when an alert of this exact type was already raised inside the
     * cooldown. The type carries the account id, so two different accounts
     * locking in the same minute still produce two alerts - only a repeat for
     * the same one is suppressed.
     */
    function monitoring_security_alert_recently_sent(
        PDO $conn,
        string $type,
        int $cooldownSeconds = MONITORING_SECURITY_ALERT_COOLDOWN_SECONDS
    ): bool {
        if ($cooldownSeconds <= 0) {
            return false;
        }

        try {
            $stmt = $conn->prepare(
                'SELECT 1 FROM notifications
                 WHERE type = :type AND created_at >= :since
                 LIMIT 1'
            );
            $stmt->execute([
                ':type' => $type,
                ':since' => date('Y-m-d H:i:s', time() - $cooldownSeconds),
            ]);

            return (bool)$stmt->fetchColumn();
        } catch (Throwable $__) {
            // If the check cannot run, prefer sending a duplicate over losing a
            // security alert.
            return false;
        }
    }
}

if (!function_exists('monitoring_security_alert_notify_admins')) {
    /**
     * Raises one notification per administrator, subject to the cooldown.
     *
     * @return int Number of administrators notified.
     */
    function monitoring_security_alert_notify_admins(
        PDO $conn,
        string $type,
        string $message,
        int $cooldownSeconds = MONITORING_SECURITY_ALERT_COOLDOWN_SECONDS
    ): int {
        $normalizedType = substr(trim($type), 0, 50);
        if ($normalizedType === '' || trim($message) === '') {
            return 0;
        }

        if (monitoring_security_alert_recently_sent($conn, $normalizedType, $cooldownSeconds)) {
            return 0;
        }

        $adminIds = monitoring_security_alert_admin_user_ids($conn);
        if (!$adminIds) {
            return 0;
        }

        $notified = 0;
        foreach ($adminIds as $adminId) {
            try {
                // sender_id stays null: these are raised by the system, and the
                // actor is usually the very person being refused.
                insertNotification($conn, $adminId, null, $normalizedType, $message);
                $notified++;
            } catch (Throwable $e) {
                error_log('Security alert notification failed for admin ' . $adminId . ': ' . $e->getMessage());
            }
        }

        return $notified;
    }
}

if (!function_exists('monitoring_security_alert_describe_account')) {
    /**
     * "Maria Santos (maria@example.com)", falling back through whatever the row
     * actually carries. An account with no name at all is still identifiable by
     * its id, which is what an administrator needs to act on it.
     */
    function monitoring_security_alert_describe_account(array $account): string
    {
        $name = trim(implode(' ', array_filter([
            trim((string)($account['first_name'] ?? '')),
            trim((string)($account['last_name'] ?? '')),
        ], static fn ($part) => $part !== '')));

        if ($name === '') {
            $name = trim((string)($account['username'] ?? ''));
        }

        $email = trim((string)($account['email'] ?? ''));
        $userId = (int)($account['user_id'] ?? 0);

        if ($name !== '' && $email !== '') {
            return $name . ' (' . $email . ')';
        }

        if ($email !== '') {
            return $email;
        }

        if ($name !== '') {
            return $name;
        }

        return $userId > 0 ? 'User #' . $userId : 'An account';
    }
}

if (!function_exists('monitoring_security_alert_from_clause')) {
    function monitoring_security_alert_from_clause(string $ipAddress): string
    {
        $normalized = trim($ipAddress);

        return $normalized !== '' ? ' from ' . $normalized : '';
    }
}

if (!function_exists('monitoring_security_alert_account_locked_message')) {
    function monitoring_security_alert_account_locked_message(
        array $account,
        int $failedAttempts,
        int $lockoutDurationMinutes,
        string $ipAddress = ''
    ): string {
        $minutes = max(1, $lockoutDurationMinutes);

        return sprintf(
            '🔒 %s was temporarily locked out after %d failed sign-in %s%s. The lock clears automatically in %d %s.',
            monitoring_security_alert_describe_account($account),
            max(1, $failedAttempts),
            max(1, $failedAttempts) === 1 ? 'attempt' : 'attempts',
            monitoring_security_alert_from_clause($ipAddress),
            $minutes,
            $minutes === 1 ? 'minute' : 'minutes'
        );
    }
}

if (!function_exists('monitoring_security_alert_account_blocked_message')) {
    function monitoring_security_alert_account_blocked_message(
        array $account,
        int $lockoutCount,
        string $ipAddress = ''
    ): string {
        $periods = max(1, $lockoutCount);

        $origin = monitoring_security_alert_from_clause($ipAddress);

        return sprintf(
            '🚫 %s has been blocked after %d lockout %s.%s This does not clear on its own - an administrator must restore access.',
            monitoring_security_alert_describe_account($account),
            $periods,
            $periods === 1 ? 'period' : 'periods',
            $origin !== '' ? ' The last attempt came' . $origin . '.' : ''
        );
    }
}

if (!function_exists('monitoring_security_alert_sources_clause')) {
    /**
     * "203.0.113.5 (120), 198.51.100.7 (20)" - the heaviest sources, so the
     * message stays one readable line however many there were.
     */
    function monitoring_security_alert_sources_clause(array $topSubjects): string
    {
        $parts = [];
        foreach ($topSubjects as $subject) {
            $label = trim((string)($subject['label'] ?? ''));
            if ($label === '') {
                continue;
            }

            $parts[] = $label . ' (' . max(0, (int)($subject['count'] ?? 0)) . ')';
        }

        return $parts ? ' Most active: ' . implode(', ', $parts) . '.' : '';
    }
}

if (!function_exists('monitoring_security_alert_window_clause')) {
    /**
     * The counts in an aggregate alert are meaningless without the interval they
     * cover, and the interval is the monitor's drain window rather than anything
     * derivable from the spool itself.
     */
    function monitoring_security_alert_window_clause(int $windowSeconds): string
    {
        if ($windowSeconds <= 0) {
            return '';
        }

        if ($windowSeconds < 120) {
            return sprintf(' in the last %d seconds', $windowSeconds);
        }

        $minutes = (int)round($windowSeconds / 60);

        return sprintf(' in the last %d %s', $minutes, $minutes === 1 ? 'minute' : 'minutes');
    }
}

if (!function_exists('monitoring_security_alert_distinct_subject_count')) {
    function monitoring_security_alert_distinct_subject_count(array $state): int
    {
        return count(is_array($state['subjects'] ?? null) ? $state['subjects'] : [])
            + max(0, (int)($state['overflow_subjects'] ?? 0));
    }
}

if (!function_exists('monitoring_security_alert_rate_limit_message')) {
    /**
     * @param array $state Drained spool state from monitoring_security_spool_drain().
     */
    function monitoring_security_alert_rate_limit_message(
        array $state,
        array $topSubjects = [],
        int $windowSeconds = 0
    ): string {
        $total = max(0, (int)($state['total'] ?? 0));
        $sourceCount = max(1, monitoring_security_alert_distinct_subject_count($state));

        return sprintf(
            '⚠️ %d %s rate-limited%s, from %d IP %s.%s',
            $total,
            $total === 1 ? 'request was' : 'requests were',
            monitoring_security_alert_window_clause($windowSeconds),
            $sourceCount,
            $sourceCount === 1 ? 'address' : 'addresses',
            monitoring_security_alert_sources_clause($topSubjects)
        );
    }
}

if (!function_exists('monitoring_security_alert_unknown_login_message')) {
    function monitoring_security_alert_unknown_login_message(
        array $state,
        array $topSubjects = [],
        int $windowSeconds = 0
    ): string {
        $total = max(0, (int)($state['total'] ?? 0));
        $addressCount = max(1, monitoring_security_alert_distinct_subject_count($state));

        return sprintf(
            '⚠️ %d sign-in %s%s used an email address with no account here, across %d email %s.%s',
            $total,
            $total === 1 ? 'attempt' : 'attempts',
            monitoring_security_alert_window_clause($windowSeconds),
            $addressCount,
            $addressCount === 1 ? 'address' : 'addresses',
            monitoring_security_alert_sources_clause($topSubjects)
        );
    }
}
