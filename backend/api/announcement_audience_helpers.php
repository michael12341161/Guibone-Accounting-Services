<?php
// Who an announcement is published to.
//
// Stored as one token in `announcements.audience`, defaulting to 'all' so every
// row written before the column existed stays visible to everyone.
//
// "staff" is deliberately defined as "any role that is not Client" rather than
// as a list of role ids. New roles are created through the New Role admin page,
// and a role added next month should count as an employee without anyone having
// to remember to edit this file.
//
// The filtering runs in announcement_list.php, not in the browser: a client must
// not receive a staff-only announcement at all, rather than be handed one and
// asked politely not to render it.

if (!defined('MONITORING_ANNOUNCEMENT_AUDIENCE_ALL')) {
    define('MONITORING_ANNOUNCEMENT_AUDIENCE_ALL', 'all');
    define('MONITORING_ANNOUNCEMENT_AUDIENCE_STAFF', 'staff');
    define('MONITORING_ANNOUNCEMENT_AUDIENCE_CLIENTS', 'clients');
}

if (!function_exists('monitoring_announcement_audience_values')) {
    function monitoring_announcement_audience_values(): array
    {
        return [
            MONITORING_ANNOUNCEMENT_AUDIENCE_ALL,
            MONITORING_ANNOUNCEMENT_AUDIENCE_STAFF,
            MONITORING_ANNOUNCEMENT_AUDIENCE_CLIENTS,
        ];
    }
}

if (!function_exists('monitoring_announcement_normalize_audience')) {
    /**
     * Anything unrecognised becomes 'all'. An audience that cannot be understood
     * must not silently hide an announcement from everyone.
     */
    function monitoring_announcement_normalize_audience($value): string
    {
        $normalized = strtolower(trim((string)($value ?? '')));

        return in_array($normalized, monitoring_announcement_audience_values(), true)
            ? $normalized
            : MONITORING_ANNOUNCEMENT_AUDIENCE_ALL;
    }
}

if (!function_exists('monitoring_announcement_audience_is_client_role')) {
    function monitoring_announcement_audience_is_client_role(int $roleId): bool
    {
        $clientRoleId = defined('MONITORING_ROLE_CLIENT') ? (int)MONITORING_ROLE_CLIENT : 4;

        return $roleId === $clientRoleId;
    }
}

if (!function_exists('monitoring_announcement_audience_visible_to')) {
    function monitoring_announcement_audience_visible_to($audience, int $roleId): bool
    {
        $normalized = monitoring_announcement_normalize_audience($audience);

        if ($normalized === MONITORING_ANNOUNCEMENT_AUDIENCE_ALL) {
            return true;
        }

        // A role we cannot place sees only the announcements meant for everyone.
        if ($roleId <= 0) {
            return false;
        }

        if ($normalized === MONITORING_ANNOUNCEMENT_AUDIENCE_CLIENTS) {
            return monitoring_announcement_audience_is_client_role($roleId);
        }

        return !monitoring_announcement_audience_is_client_role($roleId);
    }
}

if (!function_exists('monitoring_announcement_audience_can_manage')) {
    /**
     * Admin and Secretary write announcements, so they keep seeing every one of
     * them regardless of audience - otherwise posting "Clients only" would hide
     * the announcement from the only people who can edit or delete it. The list
     * endpoint labels each one so they can tell who it actually reaches.
     */
    function monitoring_announcement_audience_can_manage(int $roleId): bool
    {
        $adminRoleId = defined('MONITORING_ROLE_ADMIN') ? (int)MONITORING_ROLE_ADMIN : 1;
        $secretaryRoleId = defined('MONITORING_ROLE_SECRETARY') ? (int)MONITORING_ROLE_SECRETARY : 2;

        return $roleId === $adminRoleId || $roleId === $secretaryRoleId;
    }
}

if (!function_exists('monitoring_announcement_audience_label')) {
    function monitoring_announcement_audience_label($audience): string
    {
        switch (monitoring_announcement_normalize_audience($audience)) {
            case MONITORING_ANNOUNCEMENT_AUDIENCE_STAFF:
                return 'Employees only';
            case MONITORING_ANNOUNCEMENT_AUDIENCE_CLIENTS:
                return 'Clients only';
            default:
                return 'Everyone';
        }
    }
}

if (!function_exists('monitoring_announcements_have_audience_column')) {
    /**
     * The feature degrades instead of failing when monitoring.sql has not been
     * re-imported yet: every announcement reads as 'all', exactly the behaviour
     * that existed before the column.
     */
    function monitoring_announcements_have_audience_column(PDO $conn): bool
    {
        static $exists = null;
        if ($exists !== null) {
            return $exists;
        }

        try {
            $stmt = $conn->prepare('SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = \'announcements\' AND COLUMN_NAME LIKE :column_name LIMIT 1');
            $stmt->execute([':column_name' => 'audience']);
            $exists = (bool)$stmt->fetch(PDO::FETCH_ASSOC);
        } catch (Throwable $__) {
            $exists = false;
        }

        return $exists;
    }
}
