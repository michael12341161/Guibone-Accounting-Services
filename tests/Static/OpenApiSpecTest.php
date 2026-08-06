<?php

declare(strict_types=1);

use PHPUnit\Framework\TestCase;

/**
 * The published API spec, kept honest.
 *
 * `docs/openapi.json` is generated from `backend/api` by
 * `tools/generate_openapi.php`. The reason it is generated rather than written
 * is the reason this test exists: documentation that has to be updated by hand
 * drifts, and a spec that is confidently wrong is worse than no spec, because
 * it is trusted. Four of the corrections made to `system_analysis.md` during
 * this work were stale numbers in prose nobody had re-measured.
 *
 * So the contract is: the committed spec must be byte-identical to what the
 * generator produces from the current source. Add an endpoint and forget to
 * regenerate, and this fails.
 */
final class OpenApiSpecTest extends TestCase
{
    private const SPEC = __DIR__ . '/../../docs/openapi.json';
    private const GENERATOR = __DIR__ . '/../../tools/generate_openapi.php';
    private const API = __DIR__ . '/../../backend/api';

    /** @return array<string, mixed> */
    private function spec(): array
    {
        $this->assertFileExists(self::SPEC, 'docs/openapi.json is missing. Run: php tools/generate_openapi.php');
        $decoded = json_decode((string)file_get_contents(self::SPEC), true);
        $this->assertIsArray($decoded, 'docs/openapi.json is not valid JSON.');

        return $decoded;
    }

    public function testTheCommittedSpecMatchesTheCurrentSource(): void
    {
        // The whole point. Running the real command rather than reimplementing
        // it here, so the test cannot pass against a generator that is broken.
        $command = escapeshellarg(PHP_BINARY) . ' ' . escapeshellarg(self::GENERATOR) . ' --check';
        exec($command . ' 2>&1', $output, $exitCode);

        $this->assertSame(
            0,
            $exitCode,
            "docs/openapi.json no longer matches backend/api.\n"
            . implode("\n", $output)
            . "\n\nRegenerate it with: php tools/generate_openapi.php"
        );
    }

    public function testEveryEndpointAppearsInTheSpec(): void
    {
        $spec = $this->spec();
        $paths = array_keys($spec['paths'] ?? []);
        $missing = [];

        foreach (glob(self::API . '/*.php') ?: [] as $path) {
            $source = (string)file_get_contents($path);
            $isEndpoint = preg_match('/\bmonitoring_bootstrap_api\s*\(/', $source) === 1
                || str_contains($source, '$_SERVER[\'REQUEST_METHOD\']');

            if ($isEndpoint && !in_array('/' . basename($path), $paths, true)) {
                $missing[] = basename($path);
            }
        }

        $this->assertSame([], $missing, 'Endpoints missing from the spec: ' . implode(', ', $missing));
    }

    public function testTheSpecIsNotEmpty(): void
    {
        // A generator that silently produced nothing would satisfy the sync test
        // above, since an empty spec matches an empty regeneration.
        $spec = $this->spec();

        $this->assertGreaterThanOrEqual(
            60,
            count($spec['paths'] ?? []),
            'The spec describes fewer paths than this backend has endpoints.'
        );
    }

    public function testAuthenticatedEndpointsDeclareASecurityScheme(): void
    {
        $spec = $this->spec();
        $undeclared = [];

        foreach ($spec['paths'] as $path => $operations) {
            $source = (string)file_get_contents(self::API . '/' . ltrim($path, '/'));
            if (!str_contains($source, 'monitoring_require_auth')) {
                continue;
            }

            foreach ($operations as $method => $operation) {
                if (!isset($operation['security'])) {
                    $undeclared[] = strtoupper($method) . ' ' . $path;
                }
            }
        }

        $this->assertSame(
            [],
            $undeclared,
            "These operations require authentication but declare no security scheme:\n  "
            . implode("\n  ", $undeclared)
        );
    }

    public function testTheSpecCarriesTheRoleBypassAudit(): void
    {
        // The one piece of information here that is not obvious from reading an
        // endpoint: which roles reach it without the permissions matrix being
        // consulted. It is published as `x-authorization` so the finding travels
        // with the spec instead of living only in an analysis document.
        $spec = $this->spec();
        $taskList = $spec['paths']['/task_list.php']['get'] ?? null;

        $this->assertIsArray($taskList, 'task_list.php is missing from the spec.');
        $this->assertArrayHasKey(
            'x-authorization',
            $taskList,
            'task_list.php no longer publishes its authorization shape.'
        );

        $roles = $taskList['x-authorization']['rolesBypassingModuleChecks'] ?? [];
        sort($roles);

        $this->assertSame(
            ['accountant', 'admin', 'client', 'secretary'],
            $roles,
            "task_list.php's role list changed.\n"
            . 'The spec advertises which roles bypass the permissions matrix; if that set moved, '
            . 'the change is a real access decision and RoleBypassAuditTest should have caught it too.'
        );
    }
}
