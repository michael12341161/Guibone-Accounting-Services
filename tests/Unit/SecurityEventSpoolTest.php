<?php

declare(strict_types=1);

use PHPUnit\Framework\TestCase;

/**
 * backend/security_event_spool.php
 *
 * The spool exists because the rate limiter has no database handle and must not
 * acquire one - see the header of the file under test. What matters here is that
 * it stays bounded and that draining is exact, because both properties are what
 * make it safe to write to from a path an anonymous caller controls:
 *
 *  - an unbounded spool is a disk-fill vector dressed up as an alert
 *  - a drain that does not clear would re-report the same burst every window
 *
 * The store is real files under a temporary directory, not a mock. The locking
 * and truncation are the parts most likely to be wrong, and a mock would assert
 * nothing about either.
 */
final class SecurityEventSpoolTest extends TestCase
{
    private string $spoolDir = '';

    public static function setUpBeforeClass(): void
    {
        require_once __DIR__ . '/../../backend/security_event_spool.php';
    }

    protected function setUp(): void
    {
        $this->spoolDir = sys_get_temp_dir() . DIRECTORY_SEPARATOR . 'monitoring_spool_test_' . bin2hex(random_bytes(6));
        if (!mkdir($this->spoolDir, 0775, true) && !is_dir($this->spoolDir)) {
            self::fail('Could not create the temporary spool directory.');
        }

        putenv('SECURITY_EVENT_SPOOL_DIR=' . $this->spoolDir);
    }

    protected function tearDown(): void
    {
        putenv('SECURITY_EVENT_SPOOL_DIR');

        foreach (glob($this->spoolDir . DIRECTORY_SEPARATOR . '*') ?: [] as $file) {
            @unlink($file);
        }
        @rmdir($this->spoolDir);
    }

    public function testEventsAccumulatePerSubjectUntilDrained(): void
    {
        monitoring_security_spool_record('rate_limit', '203.0.113.5');
        monitoring_security_spool_record('rate_limit', '203.0.113.5');
        monitoring_security_spool_record('rate_limit', '198.51.100.7');

        $state = monitoring_security_spool_drain('rate_limit');

        self::assertSame(3, $state['total']);
        self::assertSame(2, $state['subjects']['203.0.113.5']['count']);
        self::assertSame(1, $state['subjects']['198.51.100.7']['count']);
    }

    public function testDrainingClearsTheSpool(): void
    {
        monitoring_security_spool_record('rate_limit', '203.0.113.5');
        monitoring_security_spool_drain('rate_limit');

        $second = monitoring_security_spool_drain('rate_limit');

        self::assertSame(0, $second['total']);
        self::assertSame([], $second['subjects']);
    }

    public function testDrainingAnUntouchedSpoolIsEmptyRatherThanAnError(): void
    {
        $state = monitoring_security_spool_drain('never_used');

        self::assertSame(0, $state['total']);
        self::assertSame([], $state['subjects']);
    }

    public function testKindsAreSpooledIndependently(): void
    {
        monitoring_security_spool_record('rate_limit', '203.0.113.5');
        monitoring_security_spool_record('unknown_login', 'ghost@example.com');

        self::assertSame(1, monitoring_security_spool_drain('rate_limit')['total']);
        self::assertSame(1, monitoring_security_spool_drain('unknown_login')['total']);
    }

    public function testDistinctSubjectsAreCappedButEventsStillCount(): void
    {
        $overflowBy = 12;
        $total = MONITORING_SECURITY_SPOOL_MAX_SUBJECTS + $overflowBy;

        for ($i = 0; $i < $total; $i++) {
            monitoring_security_spool_record('rate_limit', '198.51.100.' . $i);
        }

        $state = monitoring_security_spool_drain('rate_limit');

        // The breakdown stops growing; the tally does not, so the alert can still
        // say how much traffic there was and how many sources it came from.
        self::assertCount(MONITORING_SECURITY_SPOOL_MAX_SUBJECTS, $state['subjects']);
        self::assertSame($total, $state['total']);
        self::assertSame($overflowBy, $state['overflow_subjects']);
    }

    public function testAKnownSubjectStillCountsAfterTheCapIsReached(): void
    {
        for ($i = 0; $i < MONITORING_SECURITY_SPOOL_MAX_SUBJECTS; $i++) {
            monitoring_security_spool_record('rate_limit', '198.51.100.' . $i);
        }
        monitoring_security_spool_record('rate_limit', '198.51.100.0');

        $state = monitoring_security_spool_drain('rate_limit');

        self::assertSame(2, $state['subjects']['198.51.100.0']['count']);
        self::assertSame(0, $state['overflow_subjects']);
    }

    public function testSubjectsAreStrippedOfControlCharactersAndTruncated(): void
    {
        // The subject is request data: an email typed at the login form, or an
        // address read from a header. Neither is trusted to be sane.
        monitoring_security_spool_record('unknown_login', "ghost\r\n@example.com");
        monitoring_security_spool_record('unknown_login', str_repeat('a', 400) . '@example.com');

        $state = monitoring_security_spool_drain('unknown_login');
        $subjects = array_keys($state['subjects']);

        self::assertContains('ghost@example.com', $subjects);
        foreach ($subjects as $subject) {
            self::assertLessThanOrEqual(190, strlen($subject));
            self::assertSame(0, preg_match('/[\x00-\x1F\x7F]/', $subject));
        }
    }

    public function testAnEmptySubjectIsRecordedRatherThanDropped(): void
    {
        monitoring_security_spool_record('rate_limit', '');

        $state = monitoring_security_spool_drain('rate_limit');

        self::assertSame(1, $state['total']);
        self::assertArrayHasKey('unknown', $state['subjects']);
    }

    public function testTheFirstAndLastTimesBracketTheWindow(): void
    {
        monitoring_security_spool_record('rate_limit', '203.0.113.5', '', 1_700_000_100);
        monitoring_security_spool_record('rate_limit', '203.0.113.5', '', 1_700_000_000);
        monitoring_security_spool_record('rate_limit', '203.0.113.5', '', 1_700_000_300);

        $state = monitoring_security_spool_drain('rate_limit');

        self::assertSame(1_700_000_000, $state['first_at']);
        self::assertSame(1_700_000_300, $state['last_at']);
    }

    public function testAnOversizedSpoolFileIsResetRatherThanGrown(): void
    {
        $path = monitoring_security_spool_path('rate_limit');
        file_put_contents($path, str_repeat('x', MONITORING_SECURITY_SPOOL_MAX_BYTES + 1));

        monitoring_security_spool_record('rate_limit', '203.0.113.5');
        $state = monitoring_security_spool_drain('rate_limit');

        self::assertSame(1, $state['total']);
        self::assertLessThanOrEqual(MONITORING_SECURITY_SPOOL_MAX_BYTES, filesize($path) ?: 0);
    }

    public function testCorruptSpoolContentsDoNotThrow(): void
    {
        file_put_contents(monitoring_security_spool_path('rate_limit'), 'not json at all');

        monitoring_security_spool_record('rate_limit', '203.0.113.5');

        self::assertSame(1, monitoring_security_spool_drain('rate_limit')['total']);
    }

    public function testKindNamesAreNormalisedIntoASafeFilename(): void
    {
        // The kind reaches a filesystem path, so traversal has to die here.
        $path = monitoring_security_spool_path('../../etc/passwd');

        self::assertStringStartsWith($this->spoolDir, $path);
        self::assertStringNotContainsString('..', $path);
    }

    public function testTopSubjectsAreRankedHeaviestFirst(): void
    {
        $state = [
            'subjects' => [
                'a' => ['count' => 5, 'label' => 'a'],
                'b' => ['count' => 90, 'label' => 'b'],
                'c' => ['count' => 40, 'label' => 'c'],
                'd' => ['count' => 1, 'label' => 'd'],
            ],
        ];

        self::assertSame(
            [['label' => 'b', 'count' => 90], ['label' => 'c', 'count' => 40], ['label' => 'a', 'count' => 5]],
            monitoring_security_spool_top_subjects($state, 3)
        );
    }

    public function testTopSubjectsOfAnEmptyStateIsEmpty(): void
    {
        self::assertSame([], monitoring_security_spool_top_subjects([]));
    }
}
