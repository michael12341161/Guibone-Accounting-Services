<?php

declare(strict_types=1);

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * backend/api/appointment_status_helpers.php and the pure half of
 * backend/api/payment_status_helpers.php.
 *
 * Both map free-form status text onto the fixed vocabulary stored in the
 * polymorphic `status` table. Getting an alias wrong does not throw - it just
 * files a record under the wrong status - so the alias tables are asserted
 * exhaustively rather than by example.
 */
final class StatusNormalizerTest extends TestCase
{
    public static function setUpBeforeClass(): void
    {
        monitoring_test_require('appointment_status_helpers.php');
        monitoring_test_require('payment_status_helpers.php');
    }

    // -------------------------------------------- normalizeAppointmentStatus

    #[DataProvider('appointmentStatusAliases')]
    public function testMapsAppointmentStatusAliases(string $input, string $expected): void
    {
        $this->assertSame($expected, normalizeAppointmentStatus($input));
    }

    public static function appointmentStatusAliases(): array
    {
        return [
            // Everything that means "this went ahead" collapses to approved.
            'approve' => ['approve', 'approved'],
            'active' => ['active', 'approved'],
            'started' => ['started', 'approved'],
            'in progress' => ['in progress', 'approved'],
            'complete' => ['complete', 'approved'],
            'completed' => ['completed', 'approved'],
            'done' => ['done', 'approved'],
            // Everything that means "this did not" collapses to rejected,
            // including both spellings of cancelled.
            'reject' => ['reject', 'rejected'],
            'rejected' => ['rejected', 'rejected'],
            'decline' => ['decline', 'rejected'],
            'declined' => ['declined', 'rejected'],
            'cancelled' => ['cancelled', 'rejected'],
            'canceled' => ['canceled', 'rejected'],
            'not started' => ['not started', 'pending'],
        ];
    }

    public function testAppointmentStatusIsCaseAndWhitespaceInsensitive(): void
    {
        $this->assertSame('approved', normalizeAppointmentStatus('  COMPLETED  '));
        $this->assertSame('rejected', normalizeAppointmentStatus('Declined'));
    }

    public function testUnknownAppointmentStatusPassesThroughLowercased(): void
    {
        $this->assertSame('pending', normalizeAppointmentStatus('Pending'));
        $this->assertSame('something else', normalizeAppointmentStatus('Something Else'));
    }

    // ------------------------------------------- normalizePaymentStatusInput

    #[DataProvider('paymentStatusAliases')]
    public function testMapsPaymentStatusAliases(string $input, string $expected): void
    {
        $this->assertSame($expected, normalizePaymentStatusInput($input));
    }

    public static function paymentStatusAliases(): array
    {
        return [
            'approved means paid' => ['approved', 'paid'],
            'complete means paid' => ['complete', 'paid'],
            'completed means paid' => ['completed', 'paid'],
            'rejected' => ['rejected', 'reject'],
            'declined' => ['declined', 'reject'],
            'decline' => ['decline', 'reject'],
            'extension' => ['extension', 'last day extension'],
        ];
    }

    #[DataProvider('paymentSeparatorForms')]
    public function testPaymentStatusAcceptsAnySeparatorStyle(string $input, string $expected): void
    {
        // The same status arrives as snake_case from the database, kebab-case
        // from query strings and spaced text from the UI.
        $this->assertSame($expected, normalizePaymentStatusInput($input));
    }

    public static function paymentSeparatorForms(): array
    {
        return [
            ['due_today', 'due today'],
            ['due-today', 'due today'],
            ['Due Today', 'due today'],
            ['DueToday', 'due today'],
            ['last_day_extension', 'last day extension'],
            ['last-day-extension', 'last day extension'],
            ['LastDayExtension', 'last day extension'],
        ];
    }

    public function testPaymentStatusCollapsesRepeatedWhitespace(): void
    {
        $this->assertSame('due today', normalizePaymentStatusInput("  Due \t  Today  "));
    }

    public function testUnknownPaymentStatusPassesThroughNormalized(): void
    {
        $this->assertSame('penalty', normalizePaymentStatusInput('Penalty'));
        $this->assertSame('processing', normalizePaymentStatusInput('PROCESSING'));
        $this->assertSame('', normalizePaymentStatusInput('   '));
    }

    // ----------------------------------------- processing document catalogue

    public function testProcessingDocumentCatalogueCoversTheSevenPermitTypes(): void
    {
        $catalog = processingDocumentCatalog();
        $this->assertSame(
            ['business_permit', 'dti', 'sec', 'bir', 'philhealth', 'pag_ibig', 'sss'],
            array_keys($catalog)
        );
        $this->assertSame('Pag-IBIG', $catalog['pag_ibig']);
        $this->assertSame('Business Permit', $catalog['business_permit']);
    }

    #[DataProvider('documentKeyForms')]
    public function testNormalizesProcessingDocumentKeys(string $input, string $expected): void
    {
        $this->assertSame($expected, normalizeProcessingDocumentKey($input));
    }

    public static function documentKeyForms(): array
    {
        return [
            'display label' => ['Business Permit', 'business_permit'],
            // The one special case in the function: a label with the space
            // already removed still has to reach the same key.
            'no separator' => ['BusinessPermit', 'business_permit'],
            'hyphenated' => ['Pag-IBIG', 'pag_ibig'],
            'already a key' => ['pag_ibig', 'pag_ibig'],
            'uppercase' => ['SSS', 'sss'],
            'punctuation stripped' => ['B.I.R.', 'b_i_r'],
            'edges trimmed' => ['  --DTI--  ', 'dti'],
            'blank' => ['', ''],
        ];
    }

    public function testEveryCatalogueKeyIsStableUnderItsOwnNormalizer(): void
    {
        // If a catalogue key did not survive normalization, lookups built from
        // the catalogue would miss on every request.
        foreach (array_keys(processingDocumentCatalog()) as $key) {
            $this->assertSame($key, normalizeProcessingDocumentKey($key));
        }
    }

    public function testEveryCatalogueLabelNormalizesBackToItsKey(): void
    {
        foreach (processingDocumentCatalog() as $key => $label) {
            $this->assertSame($key, normalizeProcessingDocumentKey($label), "label '{$label}'");
        }
    }
}
