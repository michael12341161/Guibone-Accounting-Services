<?php
/**
 * The password reset throttle - one row per address, kept in the database.
 *
 * This used to live in $_SESSION, which made it a limit in name only: a session
 * is the caller's to discard. Signing out clears it outright, and so does
 * deleting a cookie or opening the card in another browser, so an address that
 * had just used up its guesses could be sent a fresh code straight away from the
 * next page over. The state has to outlive the session that earned it, which is
 * why it is here.
 *
 * Keyed by a hash of the address rather than the address itself: the point of
 * the row is to count, and a table of plain addresses in reset trouble is a
 * better prize than it needs to be.
 *
 * The trade this accepts is the one the sign-in lockout already accepts. A limit
 * that follows the address can be spent by somebody who is not its owner, so
 * wrong codes aimed at a known address will hold that address out of the reset
 * flow for the cooldown. The alternative - a limit the guesser resets at will -
 * is not a limit.
 */

// Deliberately no connection-pdo.php require: every function here is handed the
// connection it should use, which is what lets the suite load this file without
// a database behind it.

if (!defined('MONITORING_PASSWORD_RESET_THROTTLE_TABLE')) {
    define('MONITORING_PASSWORD_RESET_THROTTLE_TABLE', 'password_reset_throttle');
}

if (!function_exists('monitoring_password_reset_throttle_ensure_table')) {
    /**
     * Creates the store on first use.
     *
     * The table ships in database/monitoring.sql, but an install that imported an
     * older dump would otherwise fail every password reset with a server error
     * nobody can act on.
     */
    function monitoring_password_reset_throttle_ensure_table(PDO $conn): void
    {
        static $ensured = false;
        if ($ensured) {
            return;
        }

        // The schema map is connection-pdo.php's, and it is cached across
        // requests, so consulting it keeps the usual request clear of DDL
        // entirely. Its absence only costs one CREATE ... IF NOT EXISTS.
        $schemaCached = function_exists('monitoring_schema_table_exists');
        if ($schemaCached && monitoring_schema_table_exists($conn, MONITORING_PASSWORD_RESET_THROTTLE_TABLE)) {
            $ensured = true;
            return;
        }

        $conn->exec(
            'CREATE TABLE IF NOT EXISTS `password_reset_throttle` ('
            . ' `Password_reset_throttle_ID` INT(11) NOT NULL AUTO_INCREMENT,'
            . ' `email_hash` CHAR(64) NOT NULL,'
            . ' `failed_attempts` INT(11) NOT NULL DEFAULT 0,'
            . ' `blocked_until` DATETIME NULL,'
            . ' `send_count` INT(11) NOT NULL DEFAULT 0,'
            . ' `send_window_started_at` DATETIME NULL,'
            . ' `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,'
            . ' PRIMARY KEY (`Password_reset_throttle_ID`),'
            // One row per address, which is what makes the counter a counter
            // rather than a growing pile of attempts nobody adds up.
            . ' UNIQUE KEY `password_reset_throttle_email_idx` (`email_hash`),'
            . ' KEY `password_reset_throttle_updated_idx` (`updated_at`)'
            . ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci'
        );

        // The cached map was taken before the table existed, so without this the
        // table stays invisible to every later monitoring_schema_* call.
        if ($schemaCached) {
            monitoring_schema_forget($conn);
        }

        $ensured = true;
    }
}

if (!function_exists('monitoring_password_reset_throttle_key')) {
    function monitoring_password_reset_throttle_key(string $email): string
    {
        // Addresses are matched case-insensitively everywhere else in the reset
        // flow (the user lookup is a LOWER() comparison), so the key has to be
        // too - otherwise User@example.com would carry its own budget.
        return hash('sha256', strtolower(trim($email)));
    }
}

if (!function_exists('monitoring_password_reset_throttle_row')) {
    /**
     * The stored row for an address, or null when it has none yet.
     *
     * @return array<string, mixed>|null
     */
    function monitoring_password_reset_throttle_row(PDO $conn, string $email): ?array
    {
        monitoring_password_reset_throttle_ensure_table($conn);

        $stmt = $conn->prepare(
            'SELECT failed_attempts, blocked_until, send_count, send_window_started_at
             FROM password_reset_throttle
             WHERE email_hash = :hash
             LIMIT 1'
        );
        $stmt->execute([':hash' => monitoring_password_reset_throttle_key($email)]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);

        return is_array($row) ? $row : null;
    }
}

if (!function_exists('monitoring_password_reset_throttle_seconds_left')) {
    /**
     * Seconds left on a stored deadline, judged by PHP's clock.
     *
     * Deliberately not a NOW() comparison in SQL: the lockout columns on `user`
     * are written and read the same way, so a database on a different clock or
     * timezone from PHP cannot make a wait longer or shorter than it looks.
     */
    function monitoring_password_reset_throttle_seconds_left($deadline): int
    {
        $raw = trim((string)($deadline ?? ''));
        if ($raw === '') {
            return 0;
        }

        $timestamp = strtotime($raw);
        if ($timestamp === false) {
            return 0;
        }

        return max(0, $timestamp - time());
    }
}

if (!function_exists('monitoring_password_reset_block_seconds')) {
    /** How long this address must wait before it may ask for a code again. */
    function monitoring_password_reset_block_seconds(PDO $conn, string $email): int
    {
        $row = monitoring_password_reset_throttle_row($conn, $email);
        if ($row === null) {
            return 0;
        }

        return monitoring_password_reset_throttle_seconds_left($row['blocked_until'] ?? null);
    }
}

if (!function_exists('monitoring_password_reset_register_failed_code')) {
    /**
     * Counts one rejected code and reports what the address has left.
     *
     * The last attempt writes the cooldown, which password_reset_send_code.php
     * honours as well - a new code would hand back a fresh budget, so a cooldown
     * only the verify endpoint respected would cost a guesser one extra request.
     *
     * @return array{attempts_remaining: int, blocked_seconds: int}
     */
    function monitoring_password_reset_register_failed_code(
        PDO $conn,
        string $email,
        int $maxAttempts,
        int $cooldownSeconds
    ): array {
        monitoring_password_reset_throttle_ensure_table($conn);

        $key = monitoring_password_reset_throttle_key($email);
        $limit = max(1, $maxAttempts);
        $cooldown = max(1, $cooldownSeconds);

        // The increment is done by the database rather than read-modify-written
        // here, so two guesses racing each other still cost two attempts.
        $stmt = $conn->prepare(
            'INSERT INTO password_reset_throttle (email_hash, failed_attempts, send_count)
             VALUES (:hash, 1, 0)
             ON DUPLICATE KEY UPDATE failed_attempts = failed_attempts + 1'
        );
        $stmt->execute([':hash' => $key]);

        $readStmt = $conn->prepare(
            'SELECT failed_attempts FROM password_reset_throttle WHERE email_hash = :hash LIMIT 1'
        );
        $readStmt->execute([':hash' => $key]);
        $attemptsUsed = max(1, (int)$readStmt->fetchColumn());

        if ($attemptsUsed < $limit) {
            return [
                'attempts_remaining' => $limit - $attemptsUsed,
                'blocked_seconds' => 0,
            ];
        }

        $blockStmt = $conn->prepare(
            'UPDATE password_reset_throttle
             SET blocked_until = :blocked_until
             WHERE email_hash = :hash'
        );
        $blockStmt->execute([
            ':blocked_until' => date('Y-m-d H:i:s', time() + $cooldown),
            ':hash' => $key,
        ]);

        return [
            'attempts_remaining' => 0,
            'blocked_seconds' => $cooldown,
        ];
    }
}

if (!function_exists('monitoring_password_reset_register_send')) {
    /**
     * Books one code against the address's send allowance.
     *
     * An allowed send clears the wrong-code count: the budget belongs to the code
     * in the user's inbox, not to the address for all time.
     *
     * @return array{allowed: bool, retry_after: int, sends_remaining: int}
     */
    function monitoring_password_reset_register_send(
        PDO $conn,
        string $email,
        int $maxSends,
        int $windowSeconds
    ): array {
        monitoring_password_reset_throttle_ensure_table($conn);

        $key = monitoring_password_reset_throttle_key($email);
        $limit = max(1, $maxSends);
        $window = max(1, $windowSeconds);
        $row = monitoring_password_reset_throttle_row($conn, $email);

        $windowStartedAt = trim((string)($row['send_window_started_at'] ?? ''));
        $windowStarted = $windowStartedAt !== '' ? strtotime($windowStartedAt) : false;
        $windowEndsIn = $windowStarted !== false
            ? max(0, ($windowStarted + $window) - time())
            : 0;
        $sendsUsed = $windowEndsIn > 0 ? max(0, (int)($row['send_count'] ?? 0)) : 0;

        if ($sendsUsed >= $limit) {
            return [
                'allowed' => false,
                'retry_after' => max(1, $windowEndsIn),
                'sends_remaining' => 0,
            ];
        }

        // A window that has run out starts again from this send, so the count is
        // always the number of codes sent since the timestamp beside it.
        $nextWindowStartedAt = $windowEndsIn > 0 && $windowStarted !== false
            ? date('Y-m-d H:i:s', $windowStarted)
            : date('Y-m-d H:i:s');

        $stmt = $conn->prepare(
            'INSERT INTO password_reset_throttle
                 (email_hash, failed_attempts, blocked_until, send_count, send_window_started_at)
             VALUES (:hash, 0, NULL, 1, :window_started_at)
             ON DUPLICATE KEY UPDATE
                 failed_attempts = 0,
                 blocked_until = NULL,
                 send_count = :send_count,
                 send_window_started_at = :window_started_at_update'
        );
        $stmt->execute([
            ':hash' => $key,
            ':window_started_at' => $nextWindowStartedAt,
            ':send_count' => $sendsUsed + 1,
            ':window_started_at_update' => $nextWindowStartedAt,
        ]);

        return [
            'allowed' => true,
            'retry_after' => 0,
            'sends_remaining' => $limit - ($sendsUsed + 1),
        ];
    }
}

if (!function_exists('monitoring_password_reset_clear_throttle')) {
    /**
     * Forgets an address once it has proved it owns the mailbox. Nothing about a
     * completed reset should count against the next one.
     */
    function monitoring_password_reset_clear_throttle(PDO $conn, string $email): void
    {
        monitoring_password_reset_throttle_ensure_table($conn);

        $stmt = $conn->prepare('DELETE FROM password_reset_throttle WHERE email_hash = :hash');
        $stmt->execute([':hash' => monitoring_password_reset_throttle_key($email)]);
    }
}
