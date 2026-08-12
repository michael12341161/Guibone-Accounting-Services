<?php
/**
 * The one clock this system runs on.
 *
 * The business is in the Philippines and the code says so in about a dozen
 * places - every expiry date, every "due today", every appointment window is
 * computed with an explicit `new DateTimeZone('Asia/Manila')`. Two clocks were
 * never told:
 *
 *  - PHP's default timezone, which is whatever php.ini says. On XAMPP that is
 *    Europe/Berlin; on most Linux hosts it is UTC. Every bare `date()` call -
 *    the certificate issue date, the "Completed on" line in a client email, the
 *    audit-log date filters - was formatted in that zone, six hours off here.
 *  - The database session timezone, which decides what `current_timestamp()`
 *    writes into `uploaded_at`, `created_at` and the rest. MySQL defaults to
 *    SYSTEM, so those columns follow the server's clock.
 *
 * On a developer machine set to Manila time the second one happens to be right
 * and the first is quietly wrong. On a UTC server both are wrong, and the
 * symptom is a document uploaded at 9am appearing to the client as 1am - the
 * frontend parses `"YYYY-MM-DD HH:MM:SS"` as local time, so whatever the
 * database recorded is shown as if it were already the reader's own clock.
 *
 * Requiring this file sets PHP's default zone. connection-pdo.php sets the
 * database session to the matching offset. After that all three agree, and the
 * explicit Asia/Manila constructions elsewhere agree with them.
 */

if (!function_exists('monitoring_resolve_timezone')) {
    /**
     * The configured timezone, or Asia/Manila when there isn't a usable one.
     *
     * A typo in APP_TIMEZONE must not take the site down, and it must not
     * silently leave PHP on the host's default either - that is the exact
     * failure this file exists to remove. So an unusable value falls back to
     * the business timezone and says so in the log.
     */
    function monitoring_resolve_timezone(?string $candidate): string
    {
        $requested = trim((string)$candidate);
        if ($requested === '') {
            return MONITORING_DEFAULT_TIMEZONE;
        }

        try {
            new DateTimeZone($requested);
            return $requested;
        } catch (Throwable $__) {
            error_log('Unknown APP_TIMEZONE "' . $requested . '"; falling back to ' . MONITORING_DEFAULT_TIMEZONE . '.');
            return MONITORING_DEFAULT_TIMEZONE;
        }
    }
}

if (!defined('MONITORING_DEFAULT_TIMEZONE')) {
    define('MONITORING_DEFAULT_TIMEZONE', 'Asia/Manila');
}

if (!defined('MONITORING_TIMEZONE')) {
    define('MONITORING_TIMEZONE', monitoring_resolve_timezone(getenv('APP_TIMEZONE') ?: ''));
}

if (!function_exists('monitoring_timezone')) {
    function monitoring_timezone(): DateTimeZone
    {
        return new DateTimeZone(MONITORING_TIMEZONE);
    }
}

if (!function_exists('monitoring_timezone_sql_offset')) {
    /**
     * The timezone as a `+HH:MM` offset for MySQL's `SET time_zone`.
     *
     * A numeric offset rather than the name on purpose. `SET time_zone =
     * 'Asia/Manila'` fails with "Unknown or incorrect time zone" on any server
     * where nobody has loaded the timezone tables with mysql_tzinfo_to_sql -
     * which is most shared hosts. A numeric offset is always understood.
     *
     * The trade is daylight saving: an offset is fixed, so a zone that observes
     * DST would be correct at connection time and an hour out after the next
     * transition. The Philippines has not observed DST since 1978, so for the
     * default this is exactly right; a deployment that sets APP_TIMEZONE to a
     * DST zone should know that.
     */
    function monitoring_timezone_sql_offset(?string $timezone = null): string
    {
        $zone = new DateTimeZone($timezone !== null ? $timezone : MONITORING_TIMEZONE);
        $offsetSeconds = $zone->getOffset(new DateTimeImmutable('now', new DateTimeZone('UTC')));

        $sign = $offsetSeconds < 0 ? '-' : '+';
        $absolute = abs($offsetSeconds);

        return sprintf('%s%02d:%02d', $sign, intdiv($absolute, 3600), intdiv($absolute % 3600, 60));
    }
}

date_default_timezone_set(MONITORING_TIMEZONE);
