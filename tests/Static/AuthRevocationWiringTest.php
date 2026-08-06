<?php

declare(strict_types=1);

use PHPUnit\Framework\TestCase;

/**
 * Guards the four places that make logging out actually end a session.
 *
 * The revocation store is only as good as its call sites, and every one of them
 * fails silently if it is removed: a destroy that does not revoke still returns
 * "logged out", a decode that does not check still returns a valid user, and a
 * long-held request that still refreshes the cookie re-plants it seconds after the
 * logout that cleared it. None of that shows up as an error - it shows up as a user
 * opening a new tab and landing back in the dashboard, which is the bug this
 * wiring exists to fix. These are source-level checks because reproducing the race
 * needs a browser and a 25-second wait.
 */
final class AuthRevocationWiringTest extends TestCase
{
    private const API = __DIR__ . '/../../backend/api';

    private static function source(string $file): string
    {
        $path = self::API . '/' . $file;
        self::assertFileExists($path);

        return (string)file_get_contents($path);
    }

    /** The body of a top-level function, from its opening brace to the matching one. */
    private static function functionBody(string $source, string $name): string
    {
        $signature = preg_quote('function ' . $name . '(', '/');
        if (preg_match('/' . $signature . '/', $source, $match, PREG_OFFSET_CAPTURE) !== 1) {
            self::fail("Function {$name}() no longer exists.");
        }

        $open = strpos($source, '{', (int)$match[0][1]);
        self::assertIsInt($open, "Could not find the body of {$name}().");

        $depth = 0;
        $length = strlen($source);
        for ($i = (int)$open; $i < $length; $i++) {
            if ($source[$i] === '{') {
                $depth++;
            } elseif ($source[$i] === '}') {
                $depth--;
                if ($depth === 0) {
                    return substr($source, (int)$open, $i - (int)$open + 1);
                }
            }
        }

        self::fail("Unbalanced braces while reading {$name}().");
    }

    public function testDestroyingASessionRevokesTheTokenItIssued(): void
    {
        $body = self::functionBody(self::source('auth.php'), 'monitoring_destroy_session');

        $this->assertStringContainsString(
            'monitoring_revoke_current_auth_session',
            $body,
            "monitoring_destroy_session() no longer revokes the session's token.\n"
            . "The JWT cookie is self-contained and is tried before the PHP session, so\n"
            . "clearing state alone does not end a login: a request already in flight\n"
            . "answers later with the Set-Cookie it queued at its start and re-plants it."
        );

        // Revoking after the session is emptied would find nothing left to revoke.
        $revokeAt = strpos($body, 'monitoring_revoke_current_auth_session');
        $clearAt = strpos($body, '$_SESSION = []');
        $this->assertIsInt($revokeAt);
        $this->assertIsInt($clearAt);
        $this->assertLessThan(
            $clearAt,
            $revokeAt,
            'The session must be revoked before it is emptied; the session id lives in $_SESSION.'
        );
    }

    public function testTokensAreMintedWithARevocableSessionId(): void
    {
        $body = self::functionBody(self::source('auth_jwt.php'), 'monitoring_build_jwt_payload');

        $this->assertMatchesRegularExpression(
            "/'sid'\s*=>/",
            $body,
            "Tokens no longer carry a session id.\n"
            . "jti is unique per token and every request mints a fresh one, so it cannot be\n"
            . 'revoked usefully. The shared sid is what gives logout something to kill.'
        );
    }

    public function testAPresentedTokenIsCheckedAgainstTheRevocationStore(): void
    {
        $body = self::functionBody(self::source('auth_jwt.php'), 'monitoring_decode_jwt');

        $this->assertStringContainsString(
            'monitoring_is_auth_session_revoked',
            $body,
            "monitoring_decode_jwt() no longer checks the revocation store, which makes\n"
            . 'every revocation decorative: a logged-out cookie would decode as valid again.'
        );

        $this->assertMatchesRegularExpression(
            "/\\\$sessionId\s*===\s*''\s*\|\|/",
            $body,
            "A token with no sid must be refused. It predates server-side revocation and\n"
            . 'so cannot be ended by a logout; the PHP session path re-issues one that can.'
        );
    }

    public function testARequestThatHoldsDoesNotRefreshTheAuthCookie(): void
    {
        $source = self::source('system_changes.php');

        $this->assertStringContainsString(
            'monitoring_suppress_jwt_refresh(true)',
            $source,
            "The long-poll no longer suppresses the auth-cookie refresh.\n"
            . "It writes Set-Cookie at the start and answers up to 25 seconds later, so a\n"
            . 'logout inside that window is undone the moment the response arrives.'
        );

        // Suppression has to be set before the gate that queues the header.
        $suppressAt = strpos($source, 'monitoring_suppress_jwt_refresh(true)');
        $authAt = strpos($source, 'monitoring_require_auth()');
        $this->assertIsInt($suppressAt);
        $this->assertIsInt($authAt);
        $this->assertLessThan(
            $authAt,
            $suppressAt,
            'Suppression must be set before monitoring_require_auth(), which is what queues the cookie.'
        );
    }

    public function testTheRevocationStoreStaysFreeOfLoadTimeSideEffects(): void
    {
        // It is required from auth_jwt.php on every single request, and logout has
        // to work when the database is down.
        $source = self::source('auth_revocation.php');

        $this->assertStringNotContainsString('new PDO', $source);
        $this->assertStringNotContainsString('monitoring_enforce_rate_limit()', $source);
        $this->assertStringNotContainsString('require_once', $source);
    }
}
