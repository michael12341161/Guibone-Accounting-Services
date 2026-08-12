<?php

declare(strict_types=1);

use PHPUnit\Framework\TestCase;

/**
 * Guards the wrong-code budget at its call sites.
 *
 * The budget itself is a handful of session keys, and every one of them is easy
 * to walk around by accident: a rejection branch added later that answers 400
 * directly spends nothing, and a cooldown that only the verify endpoint honours
 * costs the guesser one extra request to fetch a fresh code.
 *
 * None of that is visible from the application - the reset flow still works, and
 * the only symptom is a limit that no longer limits - so it is checked here,
 * where it can be seen.
 */
final class PasswordResetCodeLimitWiringTest extends TestCase
{
    private const API = __DIR__ . '/../../backend/api';

    private static function source(string $file): string
    {
        $path = self::API . '/' . $file;
        self::assertFileExists($path);

        return (string)file_get_contents($path);
    }

    public function testBothResetEndpointsHonourTheCooldown(): void
    {
        // The send endpoint matters as much as the verify one: a new code resets
        // the attempt counter, so a cooldown it ignored would only be a pause.
        foreach (['password_reset_send_code.php', 'password_reset_verify_code.php'] as $file) {
            $this->assertStringContainsString(
                'monitoring_password_reset_block_seconds($conn, $email)',
                self::source($file),
                "{$file} does not check the password reset cooldown before doing its work."
            );
        }
    }

    public function testNothingCountedAgainstAnAddressIsKeptInTheSession(): void
    {
        // The whole point of the throttle table: a session is the caller's to
        // discard, so a counter kept in one is reset by signing out, by clearing
        // a cookie, or by opening the card in a second browser. Only the code
        // itself - which is useless to whoever cannot read the mailbox - stays
        // in $_SESSION.
        foreach (['password_reset_send_code.php', 'password_reset_verify_code.php'] as $file) {
            $sessionKeys = [];
            preg_match_all("/\\\$_SESSION\['([a-z_]+)'\]/", self::source($file), $sessionKeys);

            foreach (array_unique($sessionKeys[1]) as $key) {
                $this->assertSame(
                    'pw_reset',
                    $key,
                    "{$file} keeps \$_SESSION['{$key}'] - a limit stored in the session is not a limit."
                );
            }
        }
    }

    public function testEveryRejectedCodeIsCounted(): void
    {
        $source = self::source('password_reset_verify_code.php');

        // Four ways in: no code was issued, it was issued to another address, it
        // expired, it is wrong. All four answer the same and all four cost an
        // attempt, so none of them can be used to measure the others.
        $this->assertGreaterThanOrEqual(
            4,
            preg_match_all('/\$rejectVerification\(\)/', $source),
            'A rejection path in password_reset_verify_code.php stopped going through the attempt counter.'
        );

        $this->assertStringNotContainsString(
            "'Invalid or expired code.'",
            $source,
            'password_reset_verify_code.php answers a rejected code directly instead of counting it first.'
        );
    }

    public function testTheLastAttemptTakesTheCodeWithIt(): void
    {
        $source = self::source('password_reset_verify_code.php');

        $this->assertMatchesRegularExpression(
            "/unset\(\\\$_SESSION\['pw_reset'\]\);\s*\n\s*monitoring_respond\(429/",
            $source,
            'Exhausting the attempts must discard the code as well, or the cooldown is just a pause'
            . ' in the same run of guesses.'
        );
    }

    public function testANewCodeComesWithAFreshBudget(): void
    {
        // monitoring_password_reset_register_send() zeroes failed_attempts, so
        // the budget belongs to the code in the inbox rather than to the address
        // for all time.
        $this->assertStringContainsString(
            'monitoring_password_reset_register_send(',
            self::source('password_reset_send_code.php'),
            'Sending a code must go through the throttle, which is what books it against the'
            . ' allowance and resets the wrong-code count.'
        );

        $this->assertMatchesRegularExpression(
            '/ON DUPLICATE KEY UPDATE\s+failed_attempts = 0/',
            self::source('password_reset_throttle.php'),
            'An allowed send must clear the attempts spent on the previous code.'
        );
    }

    public function testAVerifiedCodeStopsCountingAgainstTheAddress(): void
    {
        $this->assertStringContainsString(
            'monitoring_password_reset_clear_throttle(',
            self::source('password_reset_verify_code.php'),
            'Proving the mailbox must clear the throttle, or a completed reset still counts'
            . ' against the next one.'
        );
    }

    public function testTheCooldownIsNotReportedAsAGlobalRateLimit(): void
    {
        // The API client treats a `retry_after` in a 429 body as a backoff for
        // every request it makes next, so this one is deliberately named
        // differently - see retryRateLimitedRequest() in src/services/api.js.
        foreach (['password_reset_send_code.php', 'password_reset_verify_code.php'] as $file) {
            $this->assertStringNotContainsString(
                "'retry_after' =>",
                self::source($file),
                "{$file} would stall unrelated requests behind the password reset cooldown."
            );
        }
    }
}
