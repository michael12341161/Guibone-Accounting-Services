<?php

declare(strict_types=1);

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * backend/api/field_validation_helpers.php
 *
 * These are the rules that actually protect the database - the browser copy in
 * src/utils/field_validation.js is a convenience the client can skip. Each
 * validator returns '' when the value is acceptable and a human-readable
 * message otherwise, so every assertion here checks one or the other.
 */
final class FieldValidationTest extends TestCase
{
    public static function setUpBeforeClass(): void
    {
        monitoring_test_require('field_validation_helpers.php');
    }

    // ---------------------------------------------------------------- fv_text

    public function testTextTrimsAndCoercesNullToEmptyString(): void
    {
        $this->assertSame('Juan', fv_text('  Juan  '));
        $this->assertSame('', fv_text(null));
        $this->assertSame('42', fv_text(42));
    }

    public function testDigitsStripsEverythingElse(): void
    {
        $this->assertSame('341234567', fv_digits('34-123-4567'));
        $this->assertSame('', fv_digits('no digits here'));
    }

    // --------------------------------------------------------- optional/required

    /**
     * Every validator shares this contract: blank is accepted unless $required.
     * A regression here would let empty required fields through, so it is
     * checked across all of them rather than on a single example.
     */
    #[DataProvider('blankValueValidators')]
    public function testBlankIsAcceptedUnlessRequired(string $fn, string $expectedRequiredMessage): void
    {
        $this->assertSame('', $fn('   '), "{$fn} should accept blank when optional");
        $this->assertSame($expectedRequiredMessage, $fn('   ', true));
    }

    public static function blankValueValidators(): array
    {
        return [
            'email' => ['fv_validate_email', 'Email is required.'],
            'person name' => ['fv_validate_person_name', 'Name is required.'],
            'username' => ['fv_validate_username', 'Username is required.'],
            'phone' => ['fv_validate_phone', 'Phone number is required.'],
            'sss' => ['fv_validate_sss', 'SSS number is required.'],
            'pagibig' => ['fv_validate_pagibig', 'Pag-IBIG number is required.'],
            'philhealth' => ['fv_validate_philhealth', 'PhilHealth number is required.'],
            'tin' => ['fv_validate_tin', 'TIN is required.'],
            'date of birth' => ['fv_validate_date_of_birth', 'Date of birth is required.'],
            'postal code' => ['fv_validate_postal_code', 'Postal code is required.'],
            'street address' => ['fv_validate_street_address', 'Street address is required.'],
            'trade name' => ['fv_validate_trade_name', 'Trade name is required.'],
        ];
    }

    // ----------------------------------------------------------------- email

    #[DataProvider('validEmails')]
    public function testAcceptsValidEmail(string $email): void
    {
        $this->assertSame('', fv_validate_email($email));
    }

    public static function validEmails(): array
    {
        return [
            ['juan@example.com'],
            ['juan.dela.cruz+tag@sub.example.co.uk'],
            ['a1@b2.io'],
        ];
    }

    #[DataProvider('invalidEmails')]
    public function testRejectsInvalidEmail(string $email): void
    {
        $this->assertNotSame('', fv_validate_email($email));
    }

    public static function invalidEmails(): array
    {
        return [
            'no at sign' => ['juanexample.com'],
            'no domain dot' => ['juan@example'],
            'single-char tld' => ['juan@example.c'],
            'space inside' => ['juan dela@example.com'],
            'trailing dot only' => ['juan@example.'],
        ];
    }

    public function testRejectsEmailOverTwoHundredFiftyFourCharacters(): void
    {
        $long = str_repeat('a', 250) . '@example.com';
        $this->assertSame('Email is too long.', fv_validate_email($long));
    }

    public function testEmailMessageUsesTheSuppliedLabel(): void
    {
        $this->assertSame(
            'Enter a valid contact email address (e.g. juan@example.com).',
            fv_validate_email('nope', false, 'Contact email')
        );
    }

    // ------------------------------------------------------------ person name

    public function testAcceptsNamesWithAccentsHyphensApostrophesAndPeriods(): void
    {
        $this->assertSame('', fv_validate_person_name('Juan Dela Cruz'));
        $this->assertSame('', fv_validate_person_name("O'Brien-Santos"));
        $this->assertSame('', fv_validate_person_name('José Ñuñez'));
        $this->assertSame('', fv_validate_person_name('Jr.'));
    }

    public function testRejectsNamesWithDigitsOrSymbols(): void
    {
        $expected = 'Name can only contain letters, spaces, hyphens, apostrophes, and periods.';
        $this->assertSame($expected, fv_validate_person_name('Juan2'));
        $this->assertSame($expected, fv_validate_person_name('Juan_Cruz'));
        $this->assertSame($expected, fv_validate_person_name('<script>'));
    }

    public function testRejectsNameWithNoLetters(): void
    {
        // Reachable only through the punctuation-only branch: '..' passes the
        // character-class test above but carries no letters at all.
        $this->assertSame('Name must contain letters.', fv_validate_person_name('..'));
    }

    public function testEnforcesNameLengthBounds(): void
    {
        $this->assertSame('Name must be at least 2 characters.', fv_validate_person_name('J'));
        $this->assertSame('', fv_validate_person_name(str_repeat('a', 50)));
        $this->assertSame(
            'Name must be 50 characters or fewer.',
            fv_validate_person_name(str_repeat('a', 51))
        );
    }

    // -------------------------------------------------------------- username

    public function testAcceptsUsernameStartingWithLetter(): void
    {
        $this->assertSame('', fv_validate_username('juan.cruz'));
        $this->assertSame('', fv_validate_username('a_1.b'));
    }

    public function testRejectsUsernameNotStartingWithLetter(): void
    {
        $this->assertSame('Username must start with a letter.', fv_validate_username('1juan'));
        $this->assertSame('Username must start with a letter.', fv_validate_username('_juan'));
    }

    public function testRejectsUsernameWithDisallowedCharacters(): void
    {
        $expected = 'Username can only contain letters, numbers, dots, and underscores.';
        $this->assertSame($expected, fv_validate_username('juan cruz'));
        $this->assertSame($expected, fv_validate_username('juan-cruz'));
        $this->assertSame($expected, fv_validate_username('juan@cruz'));
    }

    public function testEnforcesUsernameLengthBounds(): void
    {
        $this->assertSame('Username must be at least 4 characters.', fv_validate_username('abc'));
        $this->assertSame('', fv_validate_username(str_repeat('a', 30)));
        $this->assertSame(
            'Username must be 30 characters or fewer.',
            fv_validate_username(str_repeat('a', 31))
        );
    }

    // ----------------------------------------------------------------- phone

    #[DataProvider('phoneNormalizations')]
    public function testNormalizesPhoneToLocalFormat(string $input, string $expected): void
    {
        $this->assertSame($expected, fv_normalize_phone($input));
    }

    public static function phoneNormalizations(): array
    {
        return [
            'plus-63 mobile' => ['+639171234567', '09171234567'],
            'bare 63 mobile' => ['639171234567', '09171234567'],
            'ten digits starting 9' => ['9171234567', '09171234567'],
            'already local' => ['09171234567', '09171234567'],
            'formatted with separators' => ['+63 (917) 123-4567', '09171234567'],
            'landline untouched' => ['0281234567', '0281234567'],
        ];
    }

    #[DataProvider('validPhones')]
    public function testAcceptsValidPhilippineNumbers(string $phone): void
    {
        $this->assertSame('', fv_validate_phone($phone));
    }

    public static function validPhones(): array
    {
        return [
            ['09171234567'],
            ['+639171234567'],
            ['+63 917 123 4567'],
            ['0281234567'],
            ['(02) 8123 4567'],
        ];
    }

    public function testRejectsPhoneWithLettersBeforeNormalizing(): void
    {
        $this->assertSame(
            'Phone number can only contain digits, spaces, and + ( ) - characters.',
            fv_validate_phone('0917ABC4567')
        );
    }

    public function testRejectsPhoneOfTheWrongLength(): void
    {
        $expected = 'Enter a valid phone number (e.g. 09171234567 or +639171234567).';
        $this->assertSame($expected, fv_validate_phone('0917123'));
        $this->assertSame($expected, fv_validate_phone('091712345678901'));
    }

    // ------------------------------------------------------- government IDs

    public function testAcceptsGovernmentIdsAtTheirExactDigitLength(): void
    {
        $this->assertSame('', fv_validate_sss('34-1234567-8'));         // 10
        $this->assertSame('', fv_validate_pagibig('1234-5678-9012'));   // 12
        $this->assertSame('', fv_validate_philhealth('12-345678901-2')); // 12
    }

    public function testRejectsGovernmentIdsOfTheWrongLength(): void
    {
        $this->assertSame(
            'Enter a valid SSS number — it must be 10 digits (e.g. 34-1234567-8).',
            fv_validate_sss('123456789')
        );
        $this->assertSame(
            'Enter a valid Pag-IBIG number — it must be 12 digits (e.g. 1234-5678-9012).',
            fv_validate_pagibig('12345678901')
        );
    }

    public function testRejectsAllZeroGovernmentIds(): void
    {
        $this->assertSame('Enter a valid SSS number.', fv_validate_sss('00-0000000-0'));
        $this->assertSame('Enter a valid Pag-IBIG number.', fv_validate_pagibig('000000000000'));
    }

    public function testRejectsGovernmentIdsContainingLetters(): void
    {
        $this->assertSame(
            'SSS number can only contain digits and hyphens.',
            fv_validate_sss('34-ABCDEFG-8')
        );
    }

    // ------------------------------------------------------------------- TIN

    public function testAcceptsTinWithNineOrTwelveDigits(): void
    {
        $this->assertSame('', fv_validate_tin('123-456-789'));
        $this->assertSame('', fv_validate_tin('123-456-789-000'));
    }

    public function testRejectsTinOfAnyOtherLength(): void
    {
        $expected = 'Enter a valid TIN — it must be 9 digits, or 12 with the branch code (e.g. 123-456-789-000).';
        $this->assertSame($expected, fv_validate_tin('12345678'));
        $this->assertSame($expected, fv_validate_tin('1234567890'));
    }

    public function testRejectsAllZeroTin(): void
    {
        $this->assertSame('Enter a valid TIN.', fv_validate_tin('000-000-000'));
    }

    // --------------------------------------------------------- date of birth

    public function testAcceptsDateOfBirthInsideTheAgeWindow(): void
    {
        $thirty = (new DateTimeImmutable('today'))->modify('-30 years')->format('Y-m-d');
        $this->assertSame('', fv_validate_date_of_birth($thirty));
    }

    public function testRejectsSomeoneUnderTheMinimumAge(): void
    {
        $seventeen = (new DateTimeImmutable('today'))->modify('-17 years')->format('Y-m-d');
        $this->assertSame('This person must be at least 18 years old.', fv_validate_date_of_birth($seventeen));
    }

    public function testRejectsSomeoneOverTheMaximumAge(): void
    {
        $ancient = (new DateTimeImmutable('today'))->modify('-101 years')->format('Y-m-d');
        $this->assertSame(
            'Enter a date of birth within the last 100 years.',
            fv_validate_date_of_birth($ancient)
        );
    }

    public function testAcceptsExactlyTheMinimumAgeOnTheBirthday(): void
    {
        // The boundary is the case a naive year-subtraction gets wrong.
        $exactly18 = (new DateTimeImmutable('today'))->modify('-18 years')->format('Y-m-d');
        $this->assertSame('', fv_validate_date_of_birth($exactly18));

        $dayShy = (new DateTimeImmutable('today'))->modify('-18 years')->modify('+1 day')->format('Y-m-d');
        $this->assertSame(
            'This person must be at least 18 years old.',
            fv_validate_date_of_birth($dayShy)
        );
    }

    public function testRejectsFutureDateOfBirth(): void
    {
        $tomorrow = (new DateTimeImmutable('tomorrow'))->format('Y-m-d');
        $this->assertSame('Date of birth cannot be in the future.', fv_validate_date_of_birth($tomorrow));
    }

    #[DataProvider('malformedDates')]
    public function testRejectsMalformedOrImpossibleDates(string $value): void
    {
        $this->assertSame(
            'Enter a valid date of birth (YYYY-MM-DD).',
            fv_validate_date_of_birth($value)
        );
    }

    public static function malformedDates(): array
    {
        return [
            'slashes' => ['1990/01/01'],
            'day first' => ['01-01-1990'],
            'month 13' => ['1990-13-01'],
            'day 31 in June' => ['1990-06-31'],
            'non-leap 29 Feb' => ['1990-02-29'],
            'not a date' => ['yesterday'],
        ];
    }

    public function testAcceptsLeapDayInALeapYear(): void
    {
        $this->assertSame('', fv_validate_date_of_birth('1992-02-29'));
    }

    public function testHonoursCustomAgeBoundsAndSubject(): void
    {
        $ten = (new DateTimeImmutable('today'))->modify('-10 years')->format('Y-m-d');
        $this->assertSame('', fv_validate_date_of_birth($ten, false, 'Date of birth', 5, 100));
        $this->assertSame(
            'The client must be at least 21 years old.',
            fv_validate_date_of_birth($ten, false, 'Date of birth', 21, 100, 'The client')
        );
    }

    // ---------------------------------------------------- postal / address

    public function testAcceptsOnlyFourDigitPostalCodes(): void
    {
        $this->assertSame('', fv_validate_postal_code('1000'));
        $expected = 'Enter a valid 4-digit postal code (e.g. 1000).';
        $this->assertSame($expected, fv_validate_postal_code('100'));
        $this->assertSame($expected, fv_validate_postal_code('10000'));
        $this->assertSame($expected, fv_validate_postal_code('1O00'));
    }

    public function testEnforcesStreetAddressLengthBounds(): void
    {
        $this->assertSame('Street address must be at least 3 characters.', fv_validate_street_address('12'));
        $this->assertSame('', fv_validate_street_address('12 Rizal St.'));
        $this->assertSame('', fv_validate_street_address(str_repeat('a', 255)));
        $this->assertSame(
            'Street address must be 255 characters or fewer.',
            fv_validate_street_address(str_repeat('a', 256))
        );
    }

    // ----------------------------------------------------------- trade name

    public function testAcceptsTradeNamesWithBusinessPunctuation(): void
    {
        $this->assertSame('', fv_validate_trade_name('Dela Cruz & Sons, Inc.'));
        $this->assertSame('', fv_validate_trade_name('A+ Bookkeeping (Cebu)'));
        $this->assertSame('', fv_validate_trade_name("Juan's Sari-Sari / Store"));
    }

    public function testRejectsTradeNamesWithDisallowedCharacters(): void
    {
        $expected = 'Trade name contains characters that are not allowed.';
        $this->assertSame($expected, fv_validate_trade_name('Acme <b>Corp</b>'));
        $this->assertSame($expected, fv_validate_trade_name('Acme #1'));
    }

    public function testEnforcesTradeNameLengthBounds(): void
    {
        $this->assertSame('Trade name must be at least 2 characters.', fv_validate_trade_name('A'));
        $this->assertSame('', fv_validate_trade_name(str_repeat('a', 150)));
        $this->assertSame(
            'Trade name must be 150 characters or fewer.',
            fv_validate_trade_name(str_repeat('a', 151))
        );
    }

    // ------------------------------------------------------- fv_first_error

    public function testFirstErrorReturnsTheEarliestNonEmptyMessageWithItsField(): void
    {
        $this->assertSame(
            ['field' => 'email', 'message' => 'Email is required.'],
            fv_first_error([
                'first_name' => '',
                'email' => 'Email is required.',
                'phone' => 'Phone number is required.',
            ])
        );
    }

    public function testFirstErrorReturnsNullWhenEverythingPasses(): void
    {
        $this->assertNull(fv_first_error(['first_name' => '', 'email' => '']));
        $this->assertNull(fv_first_error([]));
    }
}
