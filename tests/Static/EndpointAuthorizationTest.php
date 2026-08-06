<?php

declare(strict_types=1);

use PHPUnit\Framework\TestCase;

/**
 * Closes the fail-open gap in the backend's authorization model.
 *
 * There is no front controller. Every endpoint is responsible for calling one
 * of the `monitoring_require_*` gates itself, so a forgotten call does not
 * throw or warn - it just serves the data to anyone who asks. That is the
 * single most dangerous property of the current architecture, and it is the
 * kind of mistake that is invisible in review because it is an *absence*.
 *
 * This test makes the absence loud. Any file that boots the API pipeline must
 * either call a gate or be named below as deliberately public, with a reason.
 */
final class EndpointAuthorizationTest extends TestCase
{
    private const API = __DIR__ . '/../../backend/api';

    /**
     * Endpoints that are reachable without a session, on purpose.
     *
     * Adding a name here is a security decision, not a formality: it asserts
     * that serving this endpoint to an anonymous caller is intended.
     */
    private const PUBLIC_ENDPOINTS = [
        'login.php' => 'Issues the session; cannot require one.',
        'logout.php' => 'Must succeed even when the session is already gone.',
        'session_status.php' => 'Reports whether a session exists; answering "no" is its job.',
        'contact_form.php' => 'Public contact form on the landing page.',
        'password_reset_send_code.php' => 'Account recovery starts from a signed-out state.',
        'password_reset_verify_code.php' => 'Account recovery starts from a signed-out state.',
        'password_reset_update.php' => 'Account recovery starts from a signed-out state.',
        // Not a gap: it reads the session optionally and narrows its own result
        // set by role, because the landing page lists the service catalogue.
        'services_list.php' => 'Landing page catalogue; scopes rows by role when a session exists.',
    ];

    /** @return array<string,string> basename => source */
    private static function endpointSources(): array
    {
        $out = [];
        foreach (glob(self::API . '/*.php') ?: [] as $path) {
            $source = (string)file_get_contents($path);
            // Booting the request pipeline is what makes a file an endpoint;
            // helper libraries are `require`d and never do this.
            if (!str_contains($source, 'monitoring_bootstrap_api(')) {
                continue;
            }
            $out[basename($path)] = $source;
        }
        ksort($out);
        return $out;
    }

    public function testEveryEndpointEitherGatesItselfOrIsDeclaredPublic(): void
    {
        $ungated = [];
        foreach (self::endpointSources() as $name => $source) {
            if (preg_match('/monitoring_require_[a-z_]+\s*\(/', $source) === 1) {
                continue;
            }
            if (isset(self::PUBLIC_ENDPOINTS[$name])) {
                continue;
            }
            $ungated[] = $name;
        }

        $this->assertSame(
            [],
            $ungated,
            "These endpoints boot the API pipeline without calling a monitoring_require_* gate.\n"
            . "Authorization here is by convention, so a missing gate serves the data to anyone.\n"
            . "Add the gate, or declare the endpoint public in self::PUBLIC_ENDPOINTS with a reason:\n  "
            . implode("\n  ", $ungated)
        );
    }

    public function testTheAllowlistHasNoStaleEntries(): void
    {
        // An endpoint that has since gained a gate should drop off the list,
        // otherwise the list stops meaning anything.
        $stale = [];
        $sources = self::endpointSources();
        foreach (array_keys(self::PUBLIC_ENDPOINTS) as $name) {
            if (!isset($sources[$name])) {
                $stale[] = "{$name} (no longer an endpoint)";
                continue;
            }
            if (preg_match('/monitoring_require_[a-z_]+\s*\(/', $sources[$name]) === 1) {
                $stale[] = "{$name} (now calls a gate - remove it from the allowlist)";
            }
        }
        $this->assertSame([], $stale, implode("\n  ", $stale));
    }

    public function testTheSuiteIsActuallyLookingAtEndpoints(): void
    {
        // Guards against the detection above silently matching nothing, which
        // would make every assertion in this file vacuously true.
        $endpoints = self::endpointSources();
        $this->assertGreaterThan(50, count($endpoints));
        $this->assertArrayHasKey('login.php', $endpoints);
        $this->assertArrayHasKey('client_list.php', $endpoints);
    }

    public function testEveryEndpointRunsTheRateLimiterBeforeAnythingElse(): void
    {
        // rate_limit.php is required first on purpose: the limiter has to run
        // before an endpoint touches the session or the database, or an
        // unauthenticated flood still costs a connection per request.
        $late = [];
        foreach (self::endpointSources() as $name => $source) {
            if (!str_contains($source, 'monitoring_enforce_rate_limit()')) {
                $late[] = "{$name} (never calls it)";
                continue;
            }
            $limiter = strpos($source, "require_once __DIR__ . '/../rate_limit.php'");
            $connection = strpos($source, "require_once __DIR__ . '/connection-pdo.php'");
            if ($limiter === false) {
                $late[] = "{$name} (does not require rate_limit.php directly)";
                continue;
            }
            if ($connection !== false && $connection < $limiter) {
                $late[] = "{$name} (opens the database before rate limiting)";
            }
        }
        $this->assertSame([], $late, implode("\n  ", $late));
    }
}
