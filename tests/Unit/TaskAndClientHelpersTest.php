<?php

declare(strict_types=1);

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * The pure halves of backend/api/task_record_helpers.php and
 * backend/api/client_record_helpers.php.
 *
 * The database-backed functions in those files live in tests/Integration.
 */
final class TaskAndClientHelpersTest extends TestCase
{
    public static function setUpBeforeClass(): void
    {
        monitoring_test_require('task_record_helpers.php');
        monitoring_test_require('client_record_helpers.php');
    }

    // -------------------------------------------------------- extractProgress

    /**
     * Progress is stored as a `[Progress] N` line inside the task description
     * rather than its own column, so the parser is the only thing standing
     * between a description edit and a wrong percentage on the dashboard.
     */
    #[DataProvider('progressDescriptions')]
    public function testReadsProgressFromTheDescriptionMetaLine(string $description, int $expected): void
    {
        $this->assertSame($expected, extractProgress($description));
    }

    public static function progressDescriptions(): array
    {
        return [
            'only line' => ["[Progress] 45", 45],
            'among other lines' => ["Do the thing\n[Progress] 45\nNotes here", 45],
            'leading whitespace' => ["   [Progress] 45", 45],
            'padded value' => ["[Progress]    45   ", 45],
            'case insensitive' => ["[progress] 45", 45],
            'zero' => ["[Progress] 0", 0],
            'hundred' => ["[Progress] 100", 100],
            'absent' => ["Just a description", 0],
            'empty' => ["", 0],
            // Over 100 is clamped rather than rejected: a stale meta line
            // should not render a progress bar past the end of its track.
            'clamped above 100' => ["[Progress] 999", 100],
            // Four digits do not match the 1-3 digit pattern at all.
            'four digits do not match' => ["[Progress] 1000", 0],
            // A trailing token means the line is not a bare progress marker.
            'trailing text disqualifies' => ["[Progress] 45 percent", 0],
            'no bracket' => ["Progress 45", 0],
        ];
    }

    public function testTakesTheFirstProgressLineWhenSeveralArePresent(): void
    {
        $this->assertSame(10, extractProgress("[Progress] 10\n[Progress] 90"));
    }

    // ------------------------------------------------ normalizeStoredUploadPath

    /**
     * Upload paths are written by Windows and read back to build URLs, so the
     * separator style and any leading slash have to be flattened before the
     * value reaches the database.
     */
    #[DataProvider('uploadPaths')]
    public function testNormalizesStoredUploadPaths(string $input, string $expected): void
    {
        $this->assertSame($expected, normalizeStoredUploadPath($input));
    }

    public static function uploadPaths(): array
    {
        return [
            'windows separators' => ['uploads\\clients\\1\\permit.pdf', 'uploads/clients/1/permit.pdf'],
            'already posix' => ['uploads/clients/1/permit.pdf', 'uploads/clients/1/permit.pdf'],
            'leading slash removed' => ['/uploads/permit.pdf', 'uploads/permit.pdf'],
            'leading backslash removed' => ['\\uploads\\permit.pdf', 'uploads/permit.pdf'],
            'several leading slashes removed' => ['///uploads/permit.pdf', 'uploads/permit.pdf'],
            'surrounding whitespace trimmed' => ['  uploads/permit.pdf  ', 'uploads/permit.pdf'],
            'trailing slash kept' => ['uploads/clients/', 'uploads/clients/'],
            'blank' => ['', ''],
        ];
    }

    public function testNormalizingAnAlreadyNormalizedPathIsAStableOperation(): void
    {
        $once = normalizeStoredUploadPath('\\uploads\\clients\\1\\permit.pdf');
        $this->assertSame($once, normalizeStoredUploadPath($once));
    }
}
