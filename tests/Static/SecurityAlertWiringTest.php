<?php

declare(strict_types=1);

use PHPUnit\Framework\TestCase;

/**
 * Guards the split that makes administrator security alerts safe to raise.
 *
 * The rate limiter is the brake on abusive traffic. If reporting a blocked
 * request cost a database insert per administrator, an attacker could turn one
 * cheap HTTP request into several writes and the limiter would amplify the very
 * flood it exists to stop. The design avoids that by never touching the database
 * on the hot path: events fold into a file, and an ordinary authenticated
 * request drains them later.
 *
 * That property is invisible in review - it is an *absence* of a require, in a
 * file nobody reads twice - so it is asserted here. None of these tests execute
 * backend code; they read the sources.
 */
final class SecurityAlertWiringTest extends TestCase
{
    private const BACKEND = __DIR__ . '/../../backend';

    private static function source(string $relativePath): string
    {
        $path = self::BACKEND . '/' . $relativePath;
        self::assertFileExists($path, $relativePath . ' is missing.');

        return (string)file_get_contents($path);
    }

    /**
     * The same source with comments removed.
     *
     * The "must not touch the database" assertions below are the reason this
     * exists: both files explain that rule in prose, and a plain substring
     * search finds the explanation rather than a violation.
     */
    private static function code(string $relativePath): string
    {
        $out = '';
        foreach (token_get_all(self::source($relativePath)) as $token) {
            if (is_array($token)) {
                if ($token[0] === T_COMMENT || $token[0] === T_DOC_COMMENT) {
                    continue;
                }
                $out .= $token[1];
                continue;
            }
            $out .= $token;
        }

        return $out;
    }

    public function testTheSpoolNeverReachesTheDatabase(): void
    {
        $code = self::code('security_event_spool.php');

        // This is the load-bearing assertion of the whole feature.
        self::assertStringNotContainsString('connection-pdo', $code);
        self::assertStringNotContainsString('PDO', $code);
        self::assertSame(
            0,
            preg_match('/\bnew\s+PDO\b/', $code),
            'The spool must stay database-free; it runs before any connection exists.'
        );
    }

    public function testTheRateLimiterRecordsBlockedRequestsWithoutOpeningAConnection(): void
    {
        $code = self::code('rate_limit.php');

        self::assertStringContainsString("monitoring_security_spool_record('rate_limit'", $code);
        self::assertStringNotContainsString('connection-pdo', $code);
        self::assertStringNotContainsString('insertNotification', $code);
    }

    public function testTheRateLimiterSpoolsOnlyOnTheBlockedPath(): void
    {
        $source = self::source('rate_limit.php');

        // Recording every request rather than every *blocked* request would put a
        // locked file write on the hot path of the whole API.
        $spoolAt = strpos($source, 'monitoring_security_spool_record');
        $allowedReturnAt = strpos($source, 'if ($currentCount <= $maxRequests) {');

        self::assertIsInt($spoolAt);
        self::assertIsInt($allowedReturnAt);
        self::assertGreaterThan(
            $allowedReturnAt,
            $spoolAt,
            'The spool write must sit after the early return that lets an allowed request through.'
        );
    }

    public function testSpoolFailuresCannotBreakTheRateLimiter(): void
    {
        $source = self::source('rate_limit.php');

        self::assertSame(
            1,
            preg_match(
                '/try\s*\{[^}]*security_event_spool\.php.*?catch\s*\(\s*Throwable/s',
                $source
            ),
            'The spool write must be fenced; a broken spool must not turn into a failed request.'
        );
    }

    public function testLoginAlertsOnBothLockoutAndBlock(): void
    {
        $source = self::source('api/login.php');

        self::assertStringContainsString('monitoring_security_alert_account_locked_message(', $source);
        self::assertStringContainsString('monitoring_security_alert_account_blocked_message(', $source);
        self::assertStringContainsString('MONITORING_SECURITY_ALERT_ACCOUNT_LOCKED', $source);
        self::assertStringContainsString('MONITORING_SECURITY_ALERT_ACCOUNT_BLOCKED', $source);
    }

    public function testLoginSpoolsAttemptsAgainstAccountsThatDoNotExist(): void
    {
        $source = self::source('api/login.php');

        self::assertStringContainsString("monitoring_security_spool_record('unknown_login'", $source);
    }

    public function testAFailedAlertCannotChangeTheOutcomeOfASignIn(): void
    {
        $source = self::source('api/login.php');

        // Refusing a sign-in correctly matters more than telling anyone about it.
        self::assertStringContainsString('catch (Throwable $alertError)', $source);
        self::assertStringContainsString('catch (Throwable $spoolError)', $source);
    }

    public function testTheMonitorIsThrottledWhereItIsRun(): void
    {
        $source = self::source('api/notification_list.php');

        self::assertSame(
            1,
            preg_match(
                '/monitoring_monitor_should_run\(\s*\'security_alerts\'[^)]*\)\s*\)\s*\{\s*monitoring_run_security_alert_monitor\(/',
                $source
            ),
            'The security alert monitor must only run behind its throttle.'
        );
    }

    public function testTheMonitorCannotBreakANotificationPoll(): void
    {
        $source = self::source('api/notification_list.php');
        $monitorAt = strpos($source, 'monitoring_run_security_alert_monitor(');
        self::assertIsInt($monitorAt);

        $fence = substr($source, 0, $monitorAt);
        self::assertStringEndsWith(
            'try {',
            trim(substr($fence, strrpos($fence, 'try {') ?: 0, 5)),
            'The monitor call must sit inside a try block.'
        );
    }

    public function testAggregateAlertsAreNotWrittenPerEvent(): void
    {
        $monitor = self::source('api/security_alert_monitor.php');

        // The threshold is what stops a single stray 429 - or one typo'd email -
        // from becoming an administrator notification.
        self::assertStringContainsString('monitoring_security_alert_should_report(', $monitor);
        self::assertStringContainsString('MONITORING_SECURITY_ALERT_RATE_LIMIT_MIN_EVENTS', $monitor);
        self::assertStringContainsString('MONITORING_SECURITY_ALERT_UNKNOWN_LOGIN_MIN_EVENTS', $monitor);
    }

    public function testTheAlertHelpersAreTheOnlyWriterOfSecurityNotifications(): void
    {
        $helpers = self::source('api/security_alert_helpers.php');

        self::assertStringContainsString('function monitoring_security_alert_notify_admins(', $helpers);
        // Per-account dedupe: two different accounts locking in the same window
        // are two alerts, the same account twice is one.
        self::assertStringContainsString('monitoring_security_alert_recently_sent(', $helpers);
    }

    public function testTheFrontendTonesEverySecurityTypeFromOnePrefix(): void
    {
        $item = (string)file_get_contents(__DIR__ . '/../../src/components/notification/NotificationItem.jsx');

        self::assertStringContainsString('security_', $item);
        self::assertStringContainsString('isSecurityNotification', $item);
    }
}
