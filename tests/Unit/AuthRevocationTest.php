<?php

declare(strict_types=1);

use PHPUnit\Framework\TestCase;

/**
 * The store behind logging out for real.
 *
 * The auth JWT is self-contained and is tried ahead of the PHP session, so
 * destroying the session does not end a login on its own. This store is the only
 * thing that can, which puts two properties under test: a revoked id must stay
 * revoked for as long as a token could still carry it, and a failure to read the
 * store must never revoke an id that was not revoked - that would lock out a user
 * who did nothing wrong.
 */
final class AuthRevocationTest extends TestCase
{
    private string $directory = '';

    public static function setUpBeforeClass(): void
    {
        monitoring_test_require('auth_revocation.php');
    }

    protected function setUp(): void
    {
        $this->directory = sys_get_temp_dir() . DIRECTORY_SEPARATOR
            . 'monitoring_revocation_test_' . bin2hex(random_bytes(8));
        putenv('MONITORING_AUTH_REVOCATION_DIR=' . $this->directory);
    }

    protected function tearDown(): void
    {
        foreach (glob($this->directory . DIRECTORY_SEPARATOR . '*') ?: [] as $path) {
            @unlink($path);
        }
        @rmdir($this->directory);
        putenv('MONITORING_AUTH_REVOCATION_DIR');
    }

    private function sessionId(): string
    {
        return monitoring_generate_auth_session_id();
    }

    public function testGeneratedSessionIdsAreUniqueAndOpaque(): void
    {
        $ids = [];
        for ($i = 0; $i < 50; $i++) {
            $ids[] = monitoring_generate_auth_session_id();
        }

        $this->assertCount(50, array_unique($ids));
        foreach ($ids as $id) {
            $this->assertMatchesRegularExpression('/^[0-9a-f]{32}$/', $id);
        }
    }

    public function testAnUntouchedSessionIsNotRevoked(): void
    {
        $this->assertFalse(monitoring_is_auth_session_revoked($this->sessionId()));
    }

    public function testRevokingMarksOnlyThatSession(): void
    {
        $revoked = $this->sessionId();
        $untouched = $this->sessionId();

        $this->assertTrue(monitoring_revoke_auth_session($revoked, time() + 1800));

        $this->assertTrue(monitoring_is_auth_session_revoked($revoked));
        // Signing out on one device must not sign the user out on another.
        $this->assertFalse(monitoring_is_auth_session_revoked($untouched));
    }

    public function testRevocationSurvivesRepeatedChecks(): void
    {
        $sessionId = $this->sessionId();
        monitoring_revoke_auth_session($sessionId, time() + 1800);

        // The re-planted cookie is presented on every later request, so a
        // revocation that only held once would let the login back in.
        for ($i = 0; $i < 5; $i++) {
            $this->assertTrue(monitoring_is_auth_session_revoked($sessionId));
        }
    }

    public function testRevokingIsIdempotent(): void
    {
        $sessionId = $this->sessionId();

        $this->assertTrue(monitoring_revoke_auth_session($sessionId, time() + 1800));
        $this->assertTrue(monitoring_revoke_auth_session($sessionId, time() + 1800));
        $this->assertTrue(monitoring_is_auth_session_revoked($sessionId));
    }

    public function testAnEmptySessionIdIsNeitherRevocableNorRevoked(): void
    {
        // A blank id must not become a wildcard that matches every caller.
        $this->assertFalse(monitoring_revoke_auth_session('', time() + 1800));
        $this->assertFalse(monitoring_is_auth_session_revoked(''));
        $this->assertFalse(monitoring_is_auth_session_revoked('   '));
    }

    public function testARecordIsKeptPastTheTokenExpiryItWasGiven(): void
    {
        $sessionId = $this->sessionId();
        // Expiring exactly at the token's own exp would leave a clock-skew window
        // in which the token passes its expiry check but the revocation is gone.
        monitoring_revoke_auth_session($sessionId, time() + 5);

        $this->assertTrue(monitoring_is_auth_session_revoked($sessionId));
    }

    public function testARecordPastItsKeepUntilStopsCounting(): void
    {
        $sessionId = $this->sessionId();
        monitoring_revoke_auth_session($sessionId, time() + 60);

        $path = $this->directory . DIRECTORY_SEPARATOR . monitoring_auth_revocation_filename($sessionId);
        $this->assertFileExists($path);

        // Past this point the token fails its own exp check, so the record is only
        // dead weight and is dropped on read.
        file_put_contents($path, json_encode(['expires_at' => time() - 10]));

        $this->assertFalse(monitoring_is_auth_session_revoked($sessionId));
        $this->assertFileDoesNotExist($path);
    }

    public function testAnAlreadyExpiredTokenNeedsNoRecord(): void
    {
        $sessionId = $this->sessionId();

        // Nothing to store: it cannot pass its own expiry check either way.
        $this->assertTrue(monitoring_revoke_auth_session($sessionId, time() - 100000));
        $this->assertFalse(monitoring_is_auth_session_revoked($sessionId));
    }

    public function testAnUnreadableRecordKeepsItsRevocation(): void
    {
        $sessionId = $this->sessionId();
        monitoring_revoke_auth_session($sessionId, time() + 1800);

        $path = $this->directory . DIRECTORY_SEPARATOR . monitoring_auth_revocation_filename($sessionId);
        file_put_contents($path, 'not json at all');

        // The file existing is already proof the session was killed. Only a
        // well-formed, expired record may release it.
        $this->assertTrue(monitoring_is_auth_session_revoked($sessionId));
    }

    public function testTheStoreNeverHoldsAUsableSessionIdAtRest(): void
    {
        $sessionId = $this->sessionId();
        monitoring_revoke_auth_session($sessionId, time() + 1800);

        $this->assertStringNotContainsString($sessionId, monitoring_auth_revocation_filename($sessionId));
        foreach (glob($this->directory . DIRECTORY_SEPARATOR . '*.json') ?: [] as $path) {
            $this->assertStringNotContainsString($sessionId, (string)file_get_contents($path));
        }
    }

    public function testGarbageCollectionDropsExpiredRecordsOnly(): void
    {
        $live = $this->sessionId();
        $dead = $this->sessionId();
        monitoring_revoke_auth_session($live, time() + 1800);
        monitoring_revoke_auth_session($dead, time() + 1800);

        file_put_contents(
            $this->directory . DIRECTORY_SEPARATOR . monitoring_auth_revocation_filename($dead),
            json_encode(['expires_at' => time() - 10])
        );

        $this->assertSame(1, monitoring_gc_auth_revocations());
        $this->assertTrue(monitoring_is_auth_session_revoked($live));
        $this->assertFalse(monitoring_is_auth_session_revoked($dead));
    }

    public function testAMissingStoreReadsAsNotRevoked(): void
    {
        // Fail open on read: the behaviour before this store existed. A directory
        // that cannot be created must not sign everybody out.
        putenv('MONITORING_AUTH_REVOCATION_DIR=' . $this->directory . DIRECTORY_SEPARATOR . 'absent');

        $this->assertFalse(monitoring_is_auth_session_revoked($this->sessionId()));
    }
}
