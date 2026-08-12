<?php

declare(strict_types=1);

use PHPUnit\Framework\TestCase;

/**
 * backend/api/account_status_helpers.php - the wrong-code budget for password resets.
 *
 * A reset code is six digits and lives for five minutes, so the only thing
 * standing between it and a guessing script is the number of tries allowed.
 * password_reset_verify_code.php spends that budget; what is pinned here is the
 * bookkeeping and the wording it does it with.
 *
 * The wording matters more than usual: the same sentence has to come back for a
 * wrong code, an expired code and a code that was never issued, because an
 * address that answers differently from the others is an address an attacker
 * has confirmed is registered.
 */
final class PasswordResetCodeLimitTest extends TestCase
{
    public static function setUpBeforeClass(): void
    {
        monitoring_test_require('account_status_helpers.php');
        monitoring_test_require('password_reset_throttle.php');
    }

    public function testTheSameAddressAlwaysLandsOnTheSameRow(): void
    {
        // The user lookup matches addresses case-insensitively, so a key that
        // did not would hand User@example.com a budget of its own.
        self::assertSame(
            monitoring_password_reset_throttle_key('user@example.com'),
            monitoring_password_reset_throttle_key('  User@Example.COM  ')
        );
    }

    public function testTheStoredKeyIsNotTheAddress(): void
    {
        $key = monitoring_password_reset_throttle_key('user@example.com');

        self::assertMatchesRegularExpression('/^[a-f0-9]{64}$/', $key);
        self::assertStringNotContainsString('user@example.com', $key);
    }

    public function testAnAddressWithNoDeadlineIsNotWaiting(): void
    {
        self::assertSame(0, monitoring_password_reset_throttle_seconds_left(null));
        self::assertSame(0, monitoring_password_reset_throttle_seconds_left(''));
    }

    public function testADeadlineInTheFutureIsTheTimeLeftOnIt(): void
    {
        $deadline = date('Y-m-d H:i:s', time() + 300);

        // Judged by PHP's clock on purpose - the same way the lockout columns on
        // `user` are read - so a database on another timezone cannot stretch or
        // shorten the wait.
        self::assertEqualsWithDelta(300, monitoring_password_reset_throttle_seconds_left($deadline), 2);
    }

    public function testAnElapsedDeadlineIsOverRatherThanNegative(): void
    {
        self::assertSame(
            0,
            monitoring_password_reset_throttle_seconds_left(date('Y-m-d H:i:s', time() - 30))
        );
    }

    public function testAnUnreadableDeadlineDoesNotBlockAnybody(): void
    {
        // Whatever wrote this was not this feature. Refusing every reset until
        // somebody notices would be the wrong way to react to it.
        self::assertSame(0, monitoring_password_reset_throttle_seconds_left('not a date'));
    }

    public function testTheRemainingAttemptsAreCountedInTheSentence(): void
    {
        self::assertSame(
            'Invalid or expired code. 3 attempts left before you have to request a new one.',
            monitoring_password_reset_code_attempts_message(3)
        );
    }

    public function testTheLastAttemptIsAnnouncedInTheSingular(): void
    {
        self::assertSame(
            'Invalid or expired code. 1 attempt left before you have to request a new one.',
            monitoring_password_reset_code_attempts_message(1)
        );
    }

    public function testTheCountNeverGoesNegative(): void
    {
        self::assertStringContainsString('0 attempts left', monitoring_password_reset_code_attempts_message(-4));
    }

    public function testTheLockoutSaysTheCodeIsDeadAndHowLongTheWaitIs(): void
    {
        $message = monitoring_password_reset_code_lockout_message(5, 15 * 60);

        // Telling somebody to try again would be wrong twice over: the code is
        // gone, and the send endpoint refuses a new one until the wait is up.
        self::assertStringContainsString('(5 allowed)', $message);
        self::assertStringContainsString('no longer valid', $message);
        self::assertStringContainsString('15 minutes', $message);
    }

    public function testAShortWaitIsCountedInSecondsRatherThanRoundedUpToAMinute(): void
    {
        self::assertStringContainsString('45 seconds', monitoring_password_reset_code_lockout_message(5, 45));
    }
}
