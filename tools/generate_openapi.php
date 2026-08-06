<?php

declare(strict_types=1);

/**
 * Generate `docs/openapi.json` from the endpoints themselves.
 *
 * Written as a generator rather than a hand-maintained file on purpose. A spec
 * that has to be edited by hand goes stale, and a stale spec is worse than none
 * - it is wrong with authority. This one is derived from the source every time,
 * and `tests/Static/OpenApiSpecTest.php` fails if the committed output no longer
 * matches what this script produces, so drift is caught by the suite instead of
 * by whoever trusted the document.
 *
 * What it reads, and why each is reliable:
 *
 *   - **Methods** from `monitoring_bootstrap_api(['GET', 'OPTIONS'])`. Every
 *     request handler calls it - that invariant has its own test - so the method
 *     list is present for all 65 and is the authoritative one, since it is what
 *     the CORS preflight actually advertises.
 *   - **Authentication** from `monitoring_require_auth()`.
 *   - **Authorization** from the role/module gates, which is the part worth
 *     publishing: the roles and module permissions are otherwise only described
 *     in RBAC.md prose, and prose cannot be diffed against the code.
 *   - **Rate limiting** from `monitoring_enforce_rate_limit()`.
 *
 * What it deliberately does NOT invent: request and response body schemas. They
 * are assembled at runtime from arrays with no declared shape, so any schema
 * here would be a guess presented as a contract. The spec describes what can be
 * verified - path, methods, auth, roles, throttling - and says so.
 *
 * Usage:  php tools/generate_openapi.php [--check]
 *         --check exits non-zero if docs/openapi.json is out of date.
 */

const API_DIR = __DIR__ . '/../backend/api';
const SPEC_PATH = __DIR__ . '/../docs/openapi.json';

/** Role constants mapped to the names used in the permissions UI. */
const ROLE_LABELS = [
    'ADMIN' => 'admin',
    'SECRETARY' => 'secretary',
    'ACCOUNTANT' => 'accountant',
    'CLIENT' => 'client',
];

function endpoint_sources(): array
{
    $files = glob(API_DIR . '/*.php') ?: [];
    $endpoints = [];

    foreach ($files as $path) {
        $source = (string)file_get_contents($path);
        $isEndpoint = preg_match('/\bmonitoring_bootstrap_api\s*\(/', $source) === 1
            || str_contains($source, '$_SERVER[\'REQUEST_METHOD\']');

        if ($isEndpoint) {
            $endpoints[basename($path)] = $source;
        }
    }

    ksort($endpoints);

    return $endpoints;
}

/** @return string[] HTTP methods the endpoint advertises, OPTIONS excluded. */
function extract_methods(string $source): array
{
    if (!preg_match('/\bmonitoring_bootstrap_api\s*\(\s*\[([^\]]*)\]/s', $source, $match)) {
        return ['POST'];
    }

    preg_match_all('/[\'"]([A-Z]+)[\'"]/', $match[1], $methodMatches);
    $methods = array_values(array_filter(
        array_unique($methodMatches[1]),
        static fn (string $method): bool => $method !== 'OPTIONS'
    ));

    sort($methods);

    return $methods !== [] ? $methods : ['POST'];
}

/**
 * Roles that satisfy the endpoint's gate on their own, and the module
 * permissions that satisfy it otherwise.
 *
 * @return array{roles: string[], modules: string[]}
 */
function extract_authorization(string $source): array
{
    $roles = [];
    $modules = [];
    $pattern = '/monitoring_(?:user_has|require)_role_or_any_module_access\s*\((.{0,700}?)\)\s*[;){]/s';

    if (preg_match_all($pattern, $source, $matches)) {
        foreach ($matches[1] as $args) {
            if (preg_match_all('/MONITORING_ROLE_([A-Z]+)/', $args, $roleMatches)) {
                foreach ($roleMatches[1] as $constant) {
                    $roles[] = ROLE_LABELS[$constant] ?? strtolower($constant);
                }
            }

            $tail = substr($args, (int)strpos($args, ']'));
            if (preg_match_all('/[\'"]([a-z0-9-]+)[\'"]/', $tail, $moduleMatches)) {
                foreach ($moduleMatches[1] as $module) {
                    if ($module !== 'module' && $module !== 'action') {
                        $modules[] = $module;
                    }
                }
            }
        }
    }

    $roles = array_values(array_unique($roles));
    $modules = array_values(array_unique($modules));
    sort($roles);
    sort($modules);

    return ['roles' => $roles, 'modules' => $modules];
}

function build_spec(): array
{
    $paths = [];

    foreach (endpoint_sources() as $file => $source) {
        $methods = extract_methods($source);
        $requiresAuth = str_contains($source, 'monitoring_require_auth');
        $rateLimited = str_contains($source, 'monitoring_enforce_rate_limit');
        $authorization = extract_authorization($source);
        $servesFiles = str_contains($source, "'send_json_header' => false");

        $description = [];
        $description[] = $requiresAuth
            ? 'Requires an authenticated session.'
            : 'No authentication required.';

        if ($authorization['roles'] !== []) {
            $description[] = 'Satisfied by role: ' . implode(', ', $authorization['roles'])
                . '. These roles pass without consulting module permissions, so the permissions '
                . 'matrix cannot deny them this endpoint.';
        }

        if ($authorization['modules'] !== []) {
            $description[] = 'Otherwise requires access to: ' . implode(', ', $authorization['modules']) . '.';
        }

        $description[] = $rateLimited ? 'Rate limited.' : 'Not rate limited.';

        if ($servesFiles) {
            $description[] = 'Responds with a file rather than JSON.';
        }

        $operations = [];
        foreach ($methods as $method) {
            $operation = [
                'operationId' => strtolower($method) . '_' . str_replace(['.php', '-'], ['', '_'], $file),
                'summary' => $file,
                'description' => implode(' ', $description),
                'responses' => [
                    '200' => ['description' => $servesFiles ? 'File contents.' : 'JSON body with a `success` flag.'],
                    '403' => ['description' => 'Access denied.'],
                ],
            ];

            if ($requiresAuth) {
                $operation['security'] = [['bearerAuth' => []], ['sessionCookie' => []]];
            }

            if ($authorization['roles'] !== [] || $authorization['modules'] !== []) {
                $operation['x-authorization'] = [
                    'rolesBypassingModuleChecks' => $authorization['roles'],
                    'moduleChecks' => $authorization['modules'],
                ];
            }

            $operations[strtolower($method)] = $operation;
        }

        $paths['/' . $file] = $operations;
    }

    ksort($paths);

    return [
        'openapi' => '3.1.0',
        'info' => [
            'title' => 'Monitoring API',
            'version' => '1.0.0',
            'description' => "Generated from backend/api by tools/generate_openapi.php - do not edit by hand.\n\n"
                . "Request and response body schemas are deliberately omitted: they are assembled at runtime "
                . "from arrays with no declared shape, so publishing one here would be a guess presented as a "
                . "contract. What is described is what the source states outright - path, methods, "
                . "authentication, authorization and throttling.\n\n"
                . "Note the `x-authorization` block. Endpoints authorise on role OR module access, so any role "
                . "listed under `rolesBypassingModuleChecks` reaches the endpoint regardless of the permissions "
                . "matrix. Row-level scoping, not the gate, is what limits the data those roles receive.",
        ],
        'servers' => [['url' => '/Monitoring/monitoring/backend/api', 'description' => 'XAMPP development host']],
        'components' => [
            'securitySchemes' => [
                'bearerAuth' => ['type' => 'http', 'scheme' => 'bearer', 'bearerFormat' => 'JWT'],
                'sessionCookie' => ['type' => 'apiKey', 'in' => 'cookie', 'name' => 'PHPSESSID'],
            ],
        ],
        'paths' => $paths,
    ];
}

$spec = build_spec();
$json = json_encode($spec, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) . "\n";

$checkOnly = in_array('--check', $argv, true);
$current = is_file(SPEC_PATH) ? (string)file_get_contents(SPEC_PATH) : '';

if ($checkOnly) {
    if ($current !== $json) {
        fwrite(STDERR, "docs/openapi.json is out of date. Run: php tools/generate_openapi.php\n");
        exit(1);
    }

    fwrite(STDOUT, "docs/openapi.json is up to date (" . count($spec['paths']) . " paths).\n");
    exit(0);
}

file_put_contents(SPEC_PATH, $json);
fwrite(STDOUT, 'Wrote docs/openapi.json with ' . count($spec['paths']) . " paths.\n");
