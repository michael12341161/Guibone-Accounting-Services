<?php

declare(strict_types=1);

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * backend/api/document_upload_email_helpers.php
 *
 * The wording a client receives when staff file documents for them. Two things
 * here are worth pinning rather than eyeballing:
 *
 *  - The label map is the PHP half of formatDocumentTypeLabel() in
 *    src/utils/document_management.js. The JS half is pinned against the
 *    document_type table by src/Pages/shared/document_label_parity.test.js; this
 *    is the other end of that pair, so a document type added to one list and
 *    not the other shows up as a failure instead of as "Pag_ibig" in a client's
 *    inbox.
 *  - Whether a batch is described as uploaded, updated or filed turns on
 *    counting replacements. Getting it wrong is not cosmetic: telling a client
 *    a document was "uploaded" when their previous copy was overwritten hides
 *    the one thing they would want to check.
 */
final class DocumentUploadNoticeTest extends TestCase
{
    public static function setUpBeforeClass(): void
    {
        monitoring_test_require('document_upload_email_helpers.php');
    }

    // --------------------------------------- monitoring_document_upload_type_label

    /** @return array<string, array{string, string}> */
    public static function documentTypeRows(): array
    {
        // Exactly the Document_name values stored in the document_type table.
        return [
            'valid_id' => ['valid_id', 'Valid ID'],
            'birth_certificate' => ['birth_certificate', 'PSA Birth Certificate'],
            'marriage_contract' => ['marriage_contract', 'Marriage Contract'],
            'business_permit' => ['business_permit', 'Business Permit'],
            'dti' => ['dti', 'DTI'],
            'sec' => ['sec', 'SEC'],
            'bir' => ['bir', 'BIR'],
            'sss' => ['sss', 'SSS'],
            'philhealth' => ['philhealth', 'PhilHealth'],
            'pag_ibig' => ['pag_ibig', 'Pag-IBIG'],
        ];
    }

    #[DataProvider('documentTypeRows')]
    public function testLabelsEveryValueStoredInTheDocumentTypeTable(string $name, string $expected): void
    {
        $this->assertSame($expected, monitoring_document_upload_type_label($name));
    }

    public function testResolvesTheAliasSpellingsTheColumnHasCarried(): void
    {
        $this->assertSame('Valid ID', monitoring_document_upload_type_label('validid'));
        $this->assertSame('PSA Birth Certificate', monitoring_document_upload_type_label('psa_birth_certificate'));
        $this->assertSame('Pag-IBIG', monitoring_document_upload_type_label('pagibig'));
    }

    public function testNormalisesPunctuationSpacingAndCasingBeforeMatching(): void
    {
        $this->assertSame('Pag-IBIG', monitoring_document_upload_type_label('Pag-IBIG'));
        $this->assertSame('Business Permit', monitoring_document_upload_type_label('  business permit  '));
        $this->assertSame('Valid ID', monitoring_document_upload_type_label('VALID_ID'));
    }

    public function testPassesAnUnrecognisedValueThroughAsAReadableLabel(): void
    {
        $this->assertSame('Some New Document', monitoring_document_upload_type_label('some_new_document'));
    }

    public function testFallsBackToDocumentRatherThanAnEmptyLabel(): void
    {
        // An empty label would produce "Your  has been uploaded".
        $this->assertSame('Document', monitoring_document_upload_type_label(''));
        $this->assertSame('Document', monitoring_document_upload_type_label(null));
        $this->assertSame('Document', monitoring_document_upload_type_label('---'));
    }

    // --------------------------------------- monitoring_document_upload_label_list

    public function testListsOneTwoAndThreeLabelsAsEnglish(): void
    {
        $one = [['label' => 'DTI']];
        $two = [['label' => 'DTI'], ['label' => 'BIR']];
        $three = [['label' => 'Business Permit'], ['label' => 'DTI'], ['label' => 'BIR']];

        $this->assertSame('DTI', monitoring_document_upload_label_list($one));
        $this->assertSame('DTI and BIR', monitoring_document_upload_label_list($two));
        $this->assertSame('Business Permit, DTI, and BIR', monitoring_document_upload_label_list($three));
    }

    public function testSkipsBlankLabelsRatherThanLeavingDanglingCommas(): void
    {
        $documents = [['label' => 'DTI'], ['label' => ''], ['label' => 'BIR']];

        $this->assertSame('DTI and BIR', monitoring_document_upload_label_list($documents));
    }

    // ----------------------------------------- monitoring_document_upload_documents

    public function testReadsTheBatchShape(): void
    {
        $documents = monitoring_document_upload_documents([
            'documents' => [
                ['label' => 'DTI', 'filename' => 'dti.pdf', 'expiration_date' => '2031-08-09', 'replaced' => true],
            ],
        ]);

        $this->assertCount(1, $documents);
        $this->assertSame('DTI', $documents[0]['label']);
        $this->assertSame('dti.pdf', $documents[0]['filename']);
        $this->assertSame('2031-08-09', $documents[0]['expiration_date']);
        $this->assertTrue($documents[0]['replaced']);
    }

    public function testStillReadsTheFlatSingleDocumentShape(): void
    {
        // Callers holding one document should not have to wrap it in a list.
        $documents = monitoring_document_upload_documents([
            'document_label' => 'Business Permit',
            'filename' => 'permit.pdf',
            'expiration_date' => '2027-08-09',
            'replaced' => false,
        ]);

        $this->assertCount(1, $documents);
        $this->assertSame('Business Permit', $documents[0]['label']);
        $this->assertSame('permit.pdf', $documents[0]['filename']);
        $this->assertFalse($documents[0]['replaced']);
    }

    // ------------------------------------------ monitoring_document_upload_summary

    public function testCountsAllNewDocumentsAsUploaded(): void
    {
        $summary = monitoring_document_upload_summary([
            ['label' => 'DTI', 'replaced' => false],
            ['label' => 'BIR', 'replaced' => false],
        ]);

        $this->assertSame(2, $summary['count']);
        $this->assertSame('uploaded', $summary['mode']);
    }

    public function testCountsAllReplacementsAsUpdated(): void
    {
        $summary = monitoring_document_upload_summary([
            ['label' => 'DTI', 'replaced' => true],
            ['label' => 'BIR', 'replaced' => true],
        ]);

        $this->assertSame('updated', $summary['mode']);
    }

    public function testCallsAMixOfNewAndReplacedDocumentsMixed(): void
    {
        $summary = monitoring_document_upload_summary([
            ['label' => 'DTI', 'replaced' => true],
            ['label' => 'BIR', 'replaced' => false],
        ]);

        $this->assertSame('mixed', $summary['mode']);
    }

    // ------------------------- monitoring_document_upload_notification_message

    public function testTellsTheClientASingleDocumentWasUploaded(): void
    {
        $message = monitoring_document_upload_notification_message([
            'documents' => [['label' => 'Business Permit', 'replaced' => false]],
        ]);

        $this->assertSame(
            'Your Business Permit has been uploaded to your account. Open Documents to view the file.',
            $message
        );
    }

    public function testTellsTheClientASingleDocumentWasReplacedRatherThanAdded(): void
    {
        $message = monitoring_document_upload_notification_message([
            'documents' => [['label' => 'Business Permit', 'replaced' => true]],
        ]);

        $this->assertStringContainsString('has been updated with a newer file', $message);
        $this->assertStringNotContainsString('uploaded to your account', $message);
    }

    public function testCarriesTheExpiryDateWhenTheDocumentHasOne(): void
    {
        $message = monitoring_document_upload_notification_message([
            'documents' => [[
                'label' => 'Business Permit',
                'replaced' => false,
                'expiration_date' => '2027-08-09',
            ]],
        ]);

        $this->assertStringContainsString('It is valid until Aug 9, 2027.', $message);
    }

    public function testNamesEveryDocumentInABatchInOneMessage(): void
    {
        $message = monitoring_document_upload_notification_message([
            'documents' => [
                ['label' => 'Business Permit', 'replaced' => false],
                ['label' => 'DTI', 'replaced' => false],
                ['label' => 'BIR', 'replaced' => false],
            ],
        ]);

        $this->assertSame(
            '3 documents have been uploaded to your account: Business Permit, DTI, and BIR.'
            . ' Open Documents to view them.',
            $message
        );
    }

    public function testSaysUpdatedWhenEveryDocumentInABatchReplacedOne(): void
    {
        $message = monitoring_document_upload_notification_message([
            'documents' => [
                ['label' => 'Business Permit', 'replaced' => true],
                ['label' => 'DTI', 'replaced' => true],
            ],
        ]);

        $this->assertStringContainsString('2 documents on your account have been updated:', $message);
    }

    public function testAvoidsClaimingUploadedOrUpdatedForAMixedBatch(): void
    {
        $message = monitoring_document_upload_notification_message([
            'documents' => [
                ['label' => 'Business Permit', 'replaced' => true],
                ['label' => 'DTI', 'replaced' => false],
            ],
        ]);

        $this->assertStringContainsString('2 documents have been filed to your account:', $message);
    }

    public function testSaysNothingWhenThereAreNoDocuments(): void
    {
        // An empty notification row would be worse than none at all.
        $this->assertSame('', monitoring_document_upload_notification_message(['documents' => []]));
    }

    // ---------------------------- monitoring_document_upload_email_content

    /** @return array{subject:string,headline:string,html:string,text:string} */
    private function content(array $documents, array $overrides = []): array
    {
        return monitoring_document_upload_email_content(
            $overrides + [
                'client_name' => 'Juan Dela Cruz',
                'uploaded_at' => '2026-08-09 10:30:00',
                'uploaded_by' => 'Maria Santos',
                'documents' => $documents,
            ],
            'Guibone Accounting'
        );
    }

    public function testASingleUploadKeepsItsPlainSubjectLine(): void
    {
        $content = $this->content([['label' => 'Business Permit', 'filename' => 'permit.pdf']]);

        $this->assertSame(
            'Guibone Accounting - Your Business Permit has been uploaded',
            $content['subject']
        );
    }

    public function testTheSubjectCarriesNoSpamTriggers(): void
    {
        // Caps, exclamation marks and "free" are what content filters score
        // against, and a subject is the cheapest place to lose that argument.
        $subject = $this->content([
            ['label' => 'Business Permit'],
            ['label' => 'DTI'],
        ])['subject'];

        $this->assertStringNotContainsString('!', $subject);
        $this->assertDoesNotMatchRegularExpression('/\b[A-Z]{4,}\b/', $subject);
    }

    public function testABatchSubjectCountsTheDocuments(): void
    {
        $content = $this->content([
            ['label' => 'Business Permit'],
            ['label' => 'DTI'],
            ['label' => 'BIR'],
        ]);

        $this->assertSame(
            'Guibone Accounting - 3 documents have been uploaded to your account',
            $content['subject']
        );
        $this->assertSame('Documents Filed', $content['headline']);
    }

    public function testABatchOfReplacementsSaysUpdatedInTheSubjectAndHeadline(): void
    {
        $content = $this->content([
            ['label' => 'Business Permit', 'replaced' => true],
            ['label' => 'DTI', 'replaced' => true],
        ]);

        $this->assertStringContainsString('2 documents on your account have been updated', $content['subject']);
        $this->assertSame('Documents Updated', $content['headline']);
    }

    public function testEveryDocumentInABatchAppearsInBothBodies(): void
    {
        $content = $this->content([
            ['label' => 'Business Permit', 'filename' => 'permit.pdf', 'expiration_date' => '2027-08-09'],
            ['label' => 'DTI', 'filename' => 'dti.pdf', 'expiration_date' => '2031-08-09'],
            ['label' => 'BIR', 'filename' => 'bir.pdf'],
        ]);

        foreach (['Business Permit', 'permit.pdf', 'DTI', 'dti.pdf', 'BIR', 'bir.pdf'] as $expected) {
            $this->assertStringContainsString($expected, $content['html'], "missing from the HTML body: {$expected}");
            $this->assertStringContainsString($expected, $content['text'], "missing from the text body: {$expected}");
        }

        $this->assertStringContainsString('valid until Aug 9, 2027', $content['text']);
        $this->assertStringContainsString('valid until Aug 9, 2031', $content['text']);
    }

    public function testASingleDocumentStillGetsItsOwnLabelledRows(): void
    {
        $content = $this->content([[
            'label' => 'Business Permit',
            'filename' => 'permit.pdf',
            'expiration_date' => '2027-08-09',
        ]]);

        $this->assertStringContainsString("Document: Business Permit\n", $content['text']);
        $this->assertStringContainsString("File: permit.pdf\n", $content['text']);
        $this->assertStringContainsString("Valid until: Aug 9, 2027\n", $content['text']);
    }

    public function testCarriesTheFilingDateAndTheStaffMemberWhoSentIt(): void
    {
        $content = $this->content([['label' => 'DTI']]);

        $this->assertStringContainsString('Aug 9, 2026', $content['html']);
        $this->assertStringContainsString("Filed on: Aug 9, 2026\n", $content['text']);
        $this->assertStringContainsString("Filed by: Maria Santos\n", $content['text']);
    }

    public function testLeavesOutTheFiledByRowWhenNobodyIsNamed(): void
    {
        $content = $this->content([['label' => 'DTI']], ['uploaded_by' => '']);

        $this->assertStringNotContainsString('Filed by', $content['html']);
        $this->assertStringNotContainsString('Filed by', $content['text']);
    }

    public function testAlwaysProducesAPlainTextAlternative(): void
    {
        // HTML-only mail is one of the oldest and cheapest spam signals there
        // is, so the text body must never come back empty.
        $content = $this->content([['label' => 'DTI']]);

        $this->assertNotSame('', trim($content['text']));
        $this->assertStringNotContainsString('<', $content['text']);
    }

    public function testEscapesAClientNameThatWouldOtherwiseBreakTheMarkup(): void
    {
        $content = $this->content(
            [['label' => 'DTI', 'filename' => '<script>alert(1)</script>.pdf']],
            ['client_name' => 'Juan <b>Dela Cruz</b>']
        );

        $this->assertStringNotContainsString('<script>', $content['html']);
        $this->assertStringNotContainsString('Juan <b>', $content['html']);
        $this->assertStringContainsString('Juan &lt;b&gt;Dela Cruz&lt;/b&gt;', $content['html']);
    }
}
