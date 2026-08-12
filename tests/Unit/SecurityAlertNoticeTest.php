<?php

declare(strict_types=1);

use PHPUnit\Framework\TestCase;

/**
 * backend/api/security_alert_helpers.php - the wording of administrator alerts.
 *
 * These messages are the whole product of the feature. An administrator acts on
 * what the sentence says, so the parts worth pinning are the ones that decide
 * whether the alert is actionable: who the account was, whether the lock clears
 * by itself, and over what interval an aggregate count was measured.
 *
 * The builders are pure for exactly this reason - none of it needs a database,
 * a session or a spool file to be checked.
 */
final class SecurityAlertNoticeTest extends TestCase
{
    public static function setUpBeforeClass(): void
    {
        monitoring_test_require('security_alert_helpers.php');
        // The spool lives outside backend/api because the rate limiter loads it
        // before there is any API context to speak of.
        require_once __DIR__ . '/../../backend/security_event_spool.php';
    }

    private const ACCOUNT = [
        'user_id' => 12,
        'email' => 'maria@example.com',
        'username' => 'msantos',
        'first_name' => 'Maria',
        'last_name' => 'Santos',
    ];

    public function testAnAccountIsNamedByPersonAndEmail(): void
    {
        self::assertSame(
            'Maria Santos (maria@example.com)',
            monitoring_security_alert_describe_account(self::ACCOUNT)
        );
    }

    public function testAnAccountWithoutANameFallsBackToItsUsername(): void
    {
        self::assertSame(
            'msantos (maria@example.com)',
            monitoring_security_alert_describe_account([
                'user_id' => 12,
                'email' => 'maria@example.com',
                'username' => 'msantos',
            ])
        );
    }

    public function testAnAccountWithNothingButAnIdIsStillIdentifiable(): void
    {
        self::assertSame(
            'User #12',
            monitoring_security_alert_describe_account(['user_id' => 12])
        );
    }

    public function testTheLockoutAlertSaysItClearsByItselfAndWhen(): void
    {
        $message = monitoring_security_alert_account_locked_message(self::ACCOUNT, 6, 15, '203.0.113.5');

        self::assertSame(
            '🔒 Maria Santos (maria@example.com) was temporarily locked out after 6 failed sign-in attempts'
            . ' from 203.0.113.5. The lock clears automatically in 15 minutes.',
            $message
        );
    }

    public function testTheBlockAlertSaysItDoesNotClearByItself(): void
    {
        $message = monitoring_security_alert_account_blocked_message(self::ACCOUNT, 3, '203.0.113.5');

        // The distinction between this and a lockout is the entire point of the
        // alert: one resolves on its own, the other waits on a human.
        self::assertStringContainsString('has been blocked after 3 lockout periods.', $message);
        self::assertStringContainsString('The last attempt came from 203.0.113.5.', $message);
        self::assertStringContainsString('an administrator must restore access', $message);
    }

    public function testASingleLockoutPeriodIsNotPluralised(): void
    {
        $message = monitoring_security_alert_account_blocked_message(self::ACCOUNT, 1);

        self::assertStringContainsString('after 1 lockout period.', $message);
    }

    public function testAMissingIpIsOmittedRatherThanLeftDangling(): void
    {
        $message = monitoring_security_alert_account_locked_message(self::ACCOUNT, 6, 15, '');

        self::assertStringNotContainsString(' from .', $message);
        self::assertStringContainsString('after 6 failed sign-in attempts. The lock clears', $message);
    }

    public function testTheRateLimitAlertCountsRequestsSourcesAndTheWindow(): void
    {
        $state = [
            'total' => 148,
            'subjects' => [
                '203.0.113.5' => ['count' => 120, 'label' => '203.0.113.5'],
                '198.51.100.7' => ['count' => 20, 'label' => '198.51.100.7'],
                '192.0.2.9' => ['count' => 8, 'label' => '192.0.2.9'],
            ],
        ];

        $message = monitoring_security_alert_rate_limit_message(
            $state,
            monitoring_security_spool_top_subjects($state),
            900
        );

        self::assertSame(
            '⚠️ 148 requests were rate-limited in the last 15 minutes, from 3 IP addresses.'
            . ' Most active: 203.0.113.5 (120), 198.51.100.7 (20), 192.0.2.9 (8).',
            $message
        );
    }

    public function testSubjectsDroppedByTheSpoolCapStillCountTowardsTheSourceTotal(): void
    {
        // Otherwise a randomised-source flood would be reported as coming from
        // the handful of addresses that happened to arrive first.
        $message = monitoring_security_alert_rate_limit_message(
            [
                'total' => 900,
                'subjects' => ['203.0.113.5' => ['count' => 50, 'label' => '203.0.113.5']],
                'overflow_subjects' => 49,
            ],
            [],
            900
        );

        self::assertStringContainsString('from 50 IP addresses', $message);
    }

    public function testTheUnknownAccountAlertNamesTheAddressesTried(): void
    {
        $state = [
            'total' => 24,
            'subjects' => [
                'ghost@example.com' => ['count' => 20, 'label' => 'ghost@example.com'],
                'nobody@example.com' => ['count' => 4, 'label' => 'nobody@example.com'],
            ],
        ];

        $message = monitoring_security_alert_unknown_login_message(
            $state,
            monitoring_security_spool_top_subjects($state),
            900
        );

        self::assertSame(
            '⚠️ 24 sign-in attempts in the last 15 minutes used an email address with no account here,'
            . ' across 2 email addresses. Most active: ghost@example.com (20), nobody@example.com (4).',
            $message
        );
    }

    public function testAWindowUnderTwoMinutesIsReportedInSeconds(): void
    {
        self::assertSame(' in the last 45 seconds', monitoring_security_alert_window_clause(45));
        self::assertSame(' in the last 2 minutes', monitoring_security_alert_window_clause(120));
        self::assertSame(' in the last 15 minutes', monitoring_security_alert_window_clause(900));
        // A disabled window drops the clause rather than claiming "0 minutes".
        self::assertSame('', monitoring_security_alert_window_clause(0));
    }

    public function testAnEmptySourceListLeavesNoTrailingClause(): void
    {
        self::assertSame('', monitoring_security_alert_sources_clause([]));
        self::assertSame('', monitoring_security_alert_sources_clause([['label' => '  ', 'count' => 4]]));
    }

    public function testEveryAlertTypeFitsTheNotificationsTypeColumn(): void
    {
        // notifications.type is varchar(50) and these carry an account id, so a
        // long user id must not silently truncate the type and break the
        // frontend's `security_` prefix match or the cooldown lookup.
        $longestWithId = MONITORING_SECURITY_ALERT_ACCOUNT_BLOCKED . ':' . PHP_INT_MAX;

        self::assertLessThanOrEqual(50, strlen($longestWithId));
        foreach ([
            MONITORING_SECURITY_ALERT_ACCOUNT_LOCKED,
            MONITORING_SECURITY_ALERT_ACCOUNT_BLOCKED,
            MONITORING_SECURITY_ALERT_RATE_LIMIT,
            MONITORING_SECURITY_ALERT_UNKNOWN_LOGIN,
        ] as $type) {
            self::assertLessThanOrEqual(50, strlen($type));
            self::assertStringStartsWith('security_', $type);
        }
    }
}
