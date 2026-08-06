<?php

declare(strict_types=1);

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * backend/api/disposable_email_helpers.php
 *
 * This control failed silently once already: the mailchecker package was
 * declared in composer.json and recorded as installed, but absent from disk.
 * The call site guards with class_exists() and returns false when the class is
 * missing, so registration simply accepted throwaway addresses with nothing in
 * the logs. See system_analysis.md finding 6.
 *
 * These tests fail loudly if that happens again.
 */
final class DisposableEmailTest extends TestCase
{
    public static function setUpBeforeClass(): void
    {
        monitoring_test_require('disposable_email_helpers.php');
    }

    public function testMailCheckerIsActuallyInstalled(): void
    {
        $this->assertTrue(
            class_exists('\Fgribreau\MailChecker'),
            'fgribreau/mailchecker is missing - run `composer install`. '
            . 'Without it, disposable-email blocking silently falls back to the '
            . 'curated list alone, which covers only a couple of dozen domains.'
        );
    }

    #[DataProvider('throwawayDomains')]
    public function testBlocksWellKnownThrowawayProviders(string $email): void
    {
        $this->assertTrue(
            monitoring_email_is_blocked_by_temp_mail_rules($email),
            "{$email} should be blocked"
        );
    }

    public static function throwawayDomains(): array
    {
        // None of these are in backend/data/temp_mail_blocklist.json, so each
        // one passing proves the mailchecker list is doing the work.
        return [
            ['someone@mailinator.com'],
            ['someone@guerrillamail.com'],
            ['someone@yopmail.com'],
            ['someone@10minutemail.com'],
            ['someone@trashmail.com'],
        ];
    }

    #[DataProvider('realDomains')]
    public function testAllowsOrdinaryMailboxes(string $email): void
    {
        $this->assertFalse(
            monitoring_email_is_blocked_by_temp_mail_rules($email),
            "{$email} should be allowed"
        );
    }

    public static function realDomains(): array
    {
        return [
            ['juan@gmail.com'],
            ['juan@yahoo.com'],
            ['juan@outlook.com'],
            ['accounts@guibone.example'],
        ];
    }

    public function testIsCaseAndWhitespaceInsensitive(): void
    {
        $this->assertTrue(monitoring_email_is_blocked_by_temp_mail_rules('  SomeOne@MAILINATOR.com  '));
    }

    public function testBlankInputIsNotTreatedAsBlocked(): void
    {
        $this->assertFalse(monitoring_email_is_blocked_by_temp_mail_rules(''));
        $this->assertFalse(monitoring_email_is_blocked_by_temp_mail_rules('   '));
    }

    public function testRegistrationCheckDelegatesToTheSameRules(): void
    {
        $this->assertTrue(monitoring_email_is_disposable_for_registration('someone@mailinator.com'));
        $this->assertFalse(monitoring_email_is_disposable_for_registration('juan@gmail.com'));
    }

    public function testTheCuratedBlocklistStillLoads(): void
    {
        // Admin-curated content, not generated state - it is deliberately
        // committed, so an unreadable or malformed file is a real failure.
        $path = MONITORING_API_DIR . '/../data/temp_mail_blocklist.json';
        $this->assertFileExists($path);
        $this->assertIsArray(json_decode((string)file_get_contents($path), true));
    }
}
