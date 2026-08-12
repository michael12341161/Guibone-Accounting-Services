<?php
require_once __DIR__ . '/../rate_limit.php';
monitoring_enforce_rate_limit();

require_once __DIR__ . '/../security_event_spool.php';
require_once __DIR__ . '/security_alert_helpers.php';

/**
 * Turns spooled security events into administrator notifications.
 *
 * This is the second half of the split described in security_event_spool.php.
 * The events are recorded by code that has no database handle and must stay
 * cheap under load; this runs from an ordinary authenticated request, behind
 * monitoring_monitor_should_run(), and writes at most one notification per kind
 * per window.
 *
 * Draining is destructive by design. Whatever this pass reports is cleared, so
 * the next window starts from zero and the counts in a message always describe
 * a real interval rather than a running total since installation.
 */

/**
 * How often the spools are drained. This is also the interval an alert message
 * describes, so changing it changes the "in the last N minutes" wording.
 */
const MONITORING_SECURITY_ALERT_WINDOW_SECONDS = 900; // 15 minutes

/** Below these counts a window is background noise and no alert is raised. */
const MONITORING_SECURITY_ALERT_RATE_LIMIT_MIN_EVENTS = 20;
const MONITORING_SECURITY_ALERT_UNKNOWN_LOGIN_MIN_EVENTS = 5;

if (!function_exists('monitoring_security_alert_threshold')) {
    function monitoring_security_alert_threshold(string $envKey, int $fallback): int
    {
        $configured = filter_var(getenv($envKey), FILTER_VALIDATE_INT);
        if ($configured === false || $configured < 1) {
            return $fallback;
        }

        return (int)$configured;
    }
}

if (!function_exists('monitoring_security_alert_should_report')) {
    /**
     * Pure so the threshold rule can be tested without a spool or a database.
     */
    function monitoring_security_alert_should_report(array $state, int $minimumEvents): bool
    {
        return max(0, (int)($state['total'] ?? 0)) >= max(1, $minimumEvents);
    }
}

if (!function_exists('monitoring_run_security_alert_monitor')) {
    /**
     * Drains both spools and notifies administrators about whichever crossed its
     * threshold. Never throws: the caller is a notification poll, and a failure
     * to report abuse must not break the panel for everyone.
     */
    function monitoring_run_security_alert_monitor(PDO $conn): void
    {
        $kinds = [
            [
                'spool' => 'rate_limit',
                'type' => MONITORING_SECURITY_ALERT_RATE_LIMIT,
                'minimum' => monitoring_security_alert_threshold(
                    'SECURITY_ALERT_RATE_LIMIT_MIN_EVENTS',
                    MONITORING_SECURITY_ALERT_RATE_LIMIT_MIN_EVENTS
                ),
                'builder' => 'monitoring_security_alert_rate_limit_message',
            ],
            [
                'spool' => 'unknown_login',
                'type' => MONITORING_SECURITY_ALERT_UNKNOWN_LOGIN,
                'minimum' => monitoring_security_alert_threshold(
                    'SECURITY_ALERT_UNKNOWN_LOGIN_MIN_EVENTS',
                    MONITORING_SECURITY_ALERT_UNKNOWN_LOGIN_MIN_EVENTS
                ),
                'builder' => 'monitoring_security_alert_unknown_login_message',
            ],
        ];

        foreach ($kinds as $kind) {
            try {
                $state = monitoring_security_spool_drain($kind['spool']);
                if (!monitoring_security_alert_should_report($state, $kind['minimum'])) {
                    continue;
                }

                $message = $kind['builder'](
                    $state,
                    monitoring_security_spool_top_subjects($state),
                    MONITORING_SECURITY_ALERT_WINDOW_SECONDS
                );

                // The window itself is the throttle here, so the row-level
                // cooldown is switched off - two consecutive busy windows should
                // each be reported.
                monitoring_security_alert_notify_admins($conn, $kind['type'], $message, 0);
            } catch (Throwable $e) {
                error_log('Security alert monitor skipped ' . $kind['spool'] . ': ' . $e->getMessage());
            }
        }
    }
}
