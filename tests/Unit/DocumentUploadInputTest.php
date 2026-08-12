<?php

declare(strict_types=1);

use PHPUnit\Framework\TestCase;

/**
 * backend/api/document_upload_input_helpers.php
 *
 * The Documents page can send every slot in one request, which arrives as three
 * parallel arrays - files, document type ids, validity terms - matched up by
 * position. That pairing is the reason these tests exist: a file put against
 * the wrong document type is stored successfully, reported successfully, and
 * discovered only when somebody opens a client's BIR slot and finds their DTI
 * certificate in it.
 */
final class DocumentUploadInputTest extends TestCase
{
    public static function setUpBeforeClass(): void
    {
        monitoring_test_require('document_upload_input_helpers.php');
    }

    /** Builds the nested shape PHP gives $_FILES for a `files[]` field. */
    private function batchFiles(array $names): array
    {
        return [
            'files' => [
                'name' => $names,
                'type' => array_fill(0, count($names), 'application/pdf'),
                'tmp_name' => array_map(static fn (string $name): string => '/tmp/' . $name, $names),
                'error' => array_fill(0, count($names), UPLOAD_ERR_OK),
                'size' => array_fill(0, count($names), 1024),
            ],
        ];
    }

    // ------------------------------ monitoring_document_upload_collect_requests

    public function testReadsTheSingleFileShapeTheSignupFormSends(): void
    {
        $requests = monitoring_document_upload_collect_requests(
            ['document_type_id' => '4', 'duration_days' => '365'],
            ['file' => ['name' => 'permit.pdf', 'tmp_name' => '/tmp/permit.pdf', 'error' => 0, 'size' => 10]]
        );

        $this->assertCount(1, $requests);
        $this->assertSame('4', $requests[0]['document_type_id']);
        $this->assertSame('365', $requests[0]['duration_days']);
        $this->assertSame('permit.pdf', $requests[0]['file']['name']);
    }

    public function testPairsEachBatchedFileWithTheDocumentTypeAtTheSamePosition(): void
    {
        $requests = monitoring_document_upload_collect_requests(
            [
                'document_type_ids' => ['4', '5', '7'],
                'duration_days' => ['365', '1825', ''],
            ],
            $this->batchFiles(['permit.pdf', 'dti.pdf', 'bir.pdf'])
        );

        $this->assertCount(3, $requests);
        $this->assertSame(
            [['4', '365', 'permit.pdf'], ['5', '1825', 'dti.pdf'], ['7', '', 'bir.pdf']],
            array_map(
                static fn (array $request): array => [
                    $request['document_type_id'],
                    $request['duration_days'],
                    $request['file']['name'],
                ],
                $requests
            )
        );
    }

    public function testKeepsThePairingWhenTheArraysArriveWithNonSequentialKeys(): void
    {
        // A form that removed an entry client-side can leave gaps in the keys.
        // Read positionally the pairing survives; read by key it silently shifts.
        $files = $this->batchFiles(['permit.pdf', 'dti.pdf']);
        $files['files']['name'] = [2 => 'permit.pdf', 5 => 'dti.pdf'];
        $files['files']['tmp_name'] = [2 => '/tmp/permit.pdf', 5 => '/tmp/dti.pdf'];

        $requests = monitoring_document_upload_collect_requests(
            ['document_type_ids' => [3 => '4', 9 => '5'], 'duration_days' => [3 => '365', 9 => '1825']],
            $files
        );

        $this->assertCount(2, $requests);
        $this->assertSame('4', $requests[0]['document_type_id']);
        $this->assertSame('permit.pdf', $requests[0]['file']['name']);
        $this->assertSame('5', $requests[1]['document_type_id']);
        $this->assertSame('dti.pdf', $requests[1]['file']['name']);
    }

    public function testKeepsAFileWhoseDocumentTypeIsMissingSoTheCallerCanRejectIt(): void
    {
        // Dropping it would store fewer documents than were sent and report
        // success; an empty id fails validation by position instead.
        $requests = monitoring_document_upload_collect_requests(
            ['document_type_ids' => ['4']],
            $this->batchFiles(['permit.pdf', 'orphan.pdf'])
        );

        $this->assertCount(2, $requests);
        $this->assertSame('4', $requests[0]['document_type_id']);
        $this->assertSame('', $requests[1]['document_type_id']);
    }

    public function testDefaultsAMissingValidityTermToEmptyRatherThanShifting(): void
    {
        $requests = monitoring_document_upload_collect_requests(
            ['document_type_ids' => ['4', '5'], 'duration_days' => ['365']],
            $this->batchFiles(['permit.pdf', 'dti.pdf'])
        );

        $this->assertSame('365', $requests[0]['duration_days']);
        $this->assertSame('', $requests[1]['duration_days']);
    }

    public function testTrimsTheValuesTheFormSends(): void
    {
        $requests = monitoring_document_upload_collect_requests(
            ['document_type_ids' => ['  4  '], 'duration_days' => ['  365  ']],
            $this->batchFiles(['permit.pdf'])
        );

        $this->assertSame('4', $requests[0]['document_type_id']);
        $this->assertSame('365', $requests[0]['duration_days']);
    }

    public function testIgnoresAnArrayValidityTermSentWithTheSingleFileShape(): void
    {
        // Mixing the two shapes' keys used to make trim() choke on an array.
        $requests = monitoring_document_upload_collect_requests(
            ['document_type_id' => '4', 'duration_days' => ['365']],
            ['file' => ['name' => 'permit.pdf', 'tmp_name' => '/tmp/permit.pdf', 'error' => 0, 'size' => 10]]
        );

        $this->assertCount(1, $requests);
        $this->assertSame('', $requests[0]['duration_days']);
    }

    public function testReturnsNothingWhenNoFileWasAttached(): void
    {
        $this->assertSame([], monitoring_document_upload_collect_requests(['client_id' => '1'], []));
    }

    public function testPrefersTheBatchShapeWhenBothAreSomehowPresent(): void
    {
        $files = $this->batchFiles(['permit.pdf', 'dti.pdf']);
        $files['file'] = ['name' => 'stray.pdf', 'tmp_name' => '/tmp/stray.pdf', 'error' => 0, 'size' => 10];

        $requests = monitoring_document_upload_collect_requests(
            ['document_type_ids' => ['4', '5'], 'document_type_id' => '9'],
            $files
        );

        $this->assertCount(2, $requests);
        $this->assertSame(['permit.pdf', 'dti.pdf'], array_column(array_column($requests, 'file'), 'name'));
    }

    // ---------------------------------- monitoring_document_upload_file_problem

    public function testAcceptsAFileWhoseBytesMatchItsExtension(): void
    {
        $path = $this->writeTempFile('%PDF-1.4' . "\n%\xE2\xE3\xCF\xD3\n", '.pdf');

        $this->assertSame('', monitoring_document_upload_file_problem([
            'name' => 'permit.pdf',
            'tmp_name' => $path,
            'error' => UPLOAD_ERR_OK,
            'size' => filesize($path),
        ]));
    }

    public function testRejectsAFileRenamedToLookLikeAPdf(): void
    {
        $path = $this->writeTempFile('<?php echo "not a pdf";', '.pdf');

        $this->assertSame(
            'Invalid or spoofed file content type.',
            monitoring_document_upload_file_problem([
                'name' => 'payload.pdf',
                'tmp_name' => $path,
                'error' => UPLOAD_ERR_OK,
                'size' => filesize($path),
            ])
        );
    }

    public function testRejectsAnExtensionThatIsNotOnTheList(): void
    {
        $problem = monitoring_document_upload_file_problem([
            'name' => 'script.exe',
            'tmp_name' => '/tmp/script.exe',
            'error' => UPLOAD_ERR_OK,
            'size' => 10,
        ]);

        $this->assertStringStartsWith('Invalid file extension.', $problem);
    }

    public function testRejectsAFileOverTheSizeCapBeforeLookingAtItsBytes(): void
    {
        $problem = monitoring_document_upload_file_problem([
            'name' => 'huge.pdf',
            'tmp_name' => '/tmp/huge.pdf',
            'error' => UPLOAD_ERR_OK,
            'size' => MONITORING_DOCUMENT_UPLOAD_MAX_BYTES + 1,
        ]);

        $this->assertSame('File too large. Max 10MB', $problem);
    }

    public function testExplainsAServerSideUploadLimitInWordsRatherThanAnErrorCode(): void
    {
        $this->assertSame(
            'The file is larger than the server upload limit.',
            monitoring_document_upload_file_problem([
                'name' => 'huge.pdf',
                'tmp_name' => '',
                'error' => UPLOAD_ERR_INI_SIZE,
                'size' => 0,
            ])
        );
    }

    public function testReportsAnEmptySlotAsNoFileAttached(): void
    {
        $this->assertSame(
            'No file was attached.',
            monitoring_document_upload_file_problem([
                'name' => '',
                'tmp_name' => '',
                'error' => UPLOAD_ERR_NO_FILE,
                'size' => 0,
            ])
        );
    }

    private function writeTempFile(string $contents, string $suffix): string
    {
        $path = tempnam(sys_get_temp_dir(), 'monitoring_doc') . $suffix;
        file_put_contents($path, $contents);
        // PHPUnit runs each test in the same process, so clean up as we go.
        register_shutdown_function(static function () use ($path): void {
            if (is_file($path)) {
                @unlink($path);
            }
        });

        return $path;
    }
}
