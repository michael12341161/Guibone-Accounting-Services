<?php

declare(strict_types=1);

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * backend/api/person_name_helpers.php
 *
 * These functions were byte-identical copies inside the user, client and task
 * endpoints before being consolidated. The tests pin the behaviour that was
 * moved, so a future edit to the shared copy cannot silently change what three
 * endpoints do.
 */
final class PersonNameHelpersTest extends TestCase
{
    public static function setUpBeforeClass(): void
    {
        monitoring_test_require('person_name_helpers.php');
    }

    // ------------------------------------------------------- buildPersonName

    public function testJoinsThePartsThatArePresent(): void
    {
        $this->assertSame('Juan Santos Dela Cruz', buildPersonName('Juan', 'Santos', 'Dela Cruz'));
    }

    public function testSkipsBlankAndNullParts(): void
    {
        $this->assertSame('Juan Dela Cruz', buildPersonName('Juan', '', 'Dela Cruz'));
        $this->assertSame('Juan Dela Cruz', buildPersonName('Juan', null, 'Dela Cruz'));
        $this->assertSame('Juan Dela Cruz', buildPersonName('Juan', '   ', 'Dela Cruz'));
    }

    public function testTrimsEachPartSoNoDoubleSpacesSurvive(): void
    {
        $this->assertSame('Juan Dela Cruz', buildPersonName('  Juan  ', null, '  Dela Cruz  '));
    }

    public function testReturnsEmptyStringWhenNothingIsSupplied(): void
    {
        $this->assertSame('', buildPersonName(null, null, null));
        $this->assertSame('', buildPersonName('', ' ', ''));
    }

    // ------------------------------------------------- inferNamesFromUsername

    #[DataProvider('usernameInferences')]
    public function testInfersFirstMiddleLastFromAUsername(string $username, array $expected): void
    {
        $this->assertSame($expected, inferNamesFromUsername($username));
    }

    public static function usernameInferences(): array
    {
        return [
            // A single token becomes both the first and last name - the branch
            // that is easy to break when refactoring.
            'single token' => ['juan', ['Juan', '', 'Juan']],
            'two tokens' => ['juan.cruz', ['Juan', '', 'Cruz']],
            'three tokens' => ['juan.santos.cruz', ['Juan', 'Santos', 'Cruz']],
            // Everything between the first and last token becomes the middle
            // name. Note the capitalization: ucfirst() is applied to the joined
            // string, not to each token, so only the first word is capitalized.
            // See testMultiWordMiddleNameIsOnlyCapitalizedOnce below.
            'four tokens collapse into the middle' => [
                'juan.p.santos.cruz',
                ['Juan', 'P santos', 'Cruz'],
            ],
            'underscores separate' => ['juan_cruz', ['Juan', '', 'Cruz']],
            'hyphens separate' => ['juan-cruz', ['Juan', '', 'Cruz']],
            'spaces separate' => ['juan cruz', ['Juan', '', 'Cruz']],
            'mixed separators' => ['juan._-cruz', ['Juan', '', 'Cruz']],
            'empty' => ['', ['', '', '']],
            'separators only' => ['...', ['', '', '']],
        ];
    }

    public function testUppercaseUsernameIsTitleCased(): void
    {
        $this->assertSame(['Juan', '', 'Cruz'], inferNamesFromUsername('JUAN.CRUZ'));
    }

    /**
     * Latent cosmetic defect, pinned rather than fixed.
     *
     * The middle name is built with ucfirst(strtolower(implode(' ', ...))),
     * which capitalizes the joined string once instead of capitalizing each
     * token. A username with two middle tokens therefore yields
     * 'Santos reyes'. First and last names are unaffected because each is
     * ucfirst'd on its own.
     *
     * Impact is limited: this only runs when an account is created without
     * explicit name fields, and the value is editable afterwards. Fixing it
     * means changing stored output, so it is left alone until there is a
     * reason to touch this path.
     */
    public function testMultiWordMiddleNameIsOnlyCapitalizedOnce(): void
    {
        $this->assertSame(['Juan', 'Santos reyes', 'Cruz'], inferNamesFromUsername('juan.santos.reyes.cruz'));
    }

    // ------------------------------------------------- normalizeOptionalString

    public function testOptionalStringReturnsNullForBlankAndTrimsOtherwise(): void
    {
        $this->assertNull(normalizeOptionalString(null));
        $this->assertNull(normalizeOptionalString(''));
        $this->assertNull(normalizeOptionalString('   '));
        $this->assertSame('value', normalizeOptionalString('  value  '));
        $this->assertSame('0', normalizeOptionalString('0'), '"0" is a real value, not blank');
    }

    // ------------------------------------------------- normalizeAccountNumber

    public function testAccountNumberBehavesLikeTheOptionalStringNormalizer(): void
    {
        $this->assertNull(normalizeAccountNumber(null));
        $this->assertNull(normalizeAccountNumber('  '));
        $this->assertSame('34-1234567-8', normalizeAccountNumber(' 34-1234567-8 '));
    }

    // ------------------------------------- extractGovernmentAccountNumbers

    public function testMapsTheThreeGovernmentIdsOntoTheirTypeIds(): void
    {
        $this->assertSame(
            [1 => '01-2345678-9', 2 => '1234-5678-9012', 3 => '12-345678901-2'],
            extractGovernmentAccountNumbers([
                'sss_account_number' => '01-2345678-9',
                'pagibig_account_number' => '1234-5678-9012',
                'philhealth_account_number' => '12-345678901-2',
            ])
        );
    }

    public function testOmitsIdsThatWereNotSupplied(): void
    {
        $this->assertSame(
            [2 => '1234-5678-9012'],
            extractGovernmentAccountNumbers([
                'sss_account_number' => '   ',
                'pagibig_account_number' => '1234-5678-9012',
            ])
        );
    }

    public function testReturnsAnEmptyMapWhenNothingIsSupplied(): void
    {
        $this->assertSame([], extractGovernmentAccountNumbers([]));
    }

    // ------------------------------------------------------ userDisplayNameSql

    public function testBuildsDisplayNameSqlAgainstTheGivenAlias(): void
    {
        $sql = userDisplayNameSql('u');
        $this->assertStringContainsString('u.first_name', $sql);
        $this->assertStringContainsString('u.middle_name', $sql);
        $this->assertStringContainsString('u.last_name', $sql);
        $this->assertStringContainsString('CONCAT_WS', $sql);
    }

    public function testDisplayNameSqlCollapsesToNullRatherThanAnEmptyString(): void
    {
        // The outer NULLIF is what stops a row with three blank name columns
        // from rendering as '' in the UI. Losing it would be invisible in a
        // diff but visible on every list screen.
        $this->assertStringStartsWith("NULLIF(TRIM(CONCAT_WS(' '", userDisplayNameSql('u'));
        $this->assertStringEndsWith("), '')", userDisplayNameSql('u'));
    }
}
