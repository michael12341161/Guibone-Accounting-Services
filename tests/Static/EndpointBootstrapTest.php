<?php

declare(strict_types=1);

use PHPUnit\Framework\TestCase;

/**
 * The request-handling layer, enforced instead of assumed.
 *
 * `monitoring_bootstrap_api()` is this backend's middleware: it sends the JSON
 * content type, resolves CORS against the allow-list, answers preflight, and
 * declares the permitted methods. There is no framework calling it - every
 * endpoint has to call it itself, which makes it a convention, and conventions
 * fail quietly. An endpoint that forgets it still works from the same origin
 * and fails only from a browser on a different one, which is the hardest kind
 * of failure to notice in local development.
 *
 * This is the same move that took authorization from "checked in review" to
 * "checked by the suite" (finding 8). The invariant already holds - all 65
 * endpoints bootstrap today - so this file is not a fix. It is what stops the
 * 66th from being the exception.
 *
 * The split it relies on is real rather than nominal: of 98 files under
 * `backend/api`, 65 handle requests and 33 are libraries that are `require`d
 * into them. A library must NOT bootstrap - sending headers from an include
 * would emit them twice, or emit them before the including endpoint has decided
 * whether it wants them (three endpoints opt out with `send_json_header` because
 * they serve files, not JSON).
 */
final class EndpointBootstrapTest extends TestCase
{
    private const API = __DIR__ . '/../../backend/api';

    /**
     * Files that respond to a browser but deliberately do not bootstrap.
     *
     * `connection-pdo.php` is the only one: it is a library, and its single
     * `echo json_encode` is the last-resort branch for a database that will not
     * open - at which point no endpoint has been reached to send headers, and
     * bootstrapping from inside the connection helper would be worse than the
     * bare body it emits.
     */
    private const KNOWN_NON_BOOTSTRAPPING_RESPONDERS = ['connection-pdo.php'];

    /**
     * Whether the source actually *calls* the bootstrap.
     *
     * The trailing `(` is load-bearing, and a mutation proved it: the first
     * version of this file used `str_contains($source, 'monitoring_bootstrap_api')`,
     * which happily matched `monitoring_bootstrap_api_DISABLED`. Renaming the
     * call in an endpoint left every test green - the substring survived inside
     * the broken name, so the check confirmed its own bypass.
     */
    private static function callsBootstrap(string $source): bool
    {
        return preg_match('/\bmonitoring_bootstrap_api\s*\(/', $source) === 1;
    }

    /**
     * @return array{endpoints: string[], libraries: string[]}
     */
    private function classifyApiFiles(): array
    {
        $endpoints = [];
        $libraries = [];

        foreach (glob(self::API . '/*.php') ?: [] as $path) {
            $source = (string)file_get_contents($path);
            $name = basename($path);

            // An endpoint is defined by what it does - handle a request - not by
            // its filename, so a new one cannot dodge this test by being named
            // like a helper.
            $handlesRequests = str_contains($source, '$_SERVER[\'REQUEST_METHOD\']')
                || str_contains($source, '$_SERVER["REQUEST_METHOD"]')
                || self::callsBootstrap($source);

            if ($handlesRequests) {
                $endpoints[] = $name;
            } else {
                $libraries[] = $name;
            }
        }

        sort($endpoints);
        sort($libraries);

        return ['endpoints' => $endpoints, 'libraries' => $libraries];
    }

    public function testTheClassifierStillSeesBothKinds(): void
    {
        // Without this, a classifier that matched nothing would make every
        // assertion below vacuously true.
        ['endpoints' => $endpoints, 'libraries' => $libraries] = $this->classifyApiFiles();

        $this->assertGreaterThanOrEqual(
            50,
            count($endpoints),
            'The endpoint classifier found ' . count($endpoints) . ' request handlers, which is too few to be right.'
        );
        $this->assertGreaterThanOrEqual(
            20,
            count($libraries),
            'The endpoint classifier found ' . count($libraries) . ' libraries, which is too few to be right.'
        );
    }

    public function testEveryEndpointGoesThroughTheBootstrap(): void
    {
        $missing = [];

        foreach ($this->classifyApiFiles()['endpoints'] as $name) {
            $source = (string)file_get_contents(self::API . '/' . $name);
            if (!self::callsBootstrap($source)) {
                $missing[] = $name;
            }
        }

        $this->assertSame(
            [],
            $missing,
            "These endpoints handle requests without calling monitoring_bootstrap_api():\n  "
            . implode("\n  ", $missing)
            . "\n\nThey will answer same-origin requests and fail cross-origin ones, because nothing "
            . "sent the CORS headers or the JSON content type.\nAdd the bootstrap call; if the endpoint "
            . 'serves files rather than JSON, pass send_json_header => false rather than skipping it.'
        );
    }

    public function testLibrariesDoNotSendHeadersOfTheirOwn(): void
    {
        // The other half of the invariant. A `require`d file that bootstraps
        // would send headers on behalf of whichever endpoint included it,
        // before that endpoint had chosen its own options.
        $offenders = [];

        foreach ($this->classifyApiFiles()['libraries'] as $name) {
            $source = (string)file_get_contents(self::API . '/' . $name);
            if (self::callsBootstrap($source)) {
                $offenders[] = $name;
            }
        }

        $this->assertSame([], $offenders, 'These libraries call the request bootstrap: ' . implode(', ', $offenders));
    }

    public function testOnlyTheKnownLibraryWritesAResponseBodyDirectly(): void
    {
        // Endpoints answer through monitoring_respond(); a library echoing JSON
        // is writing a response nobody set headers for. One does, for a reason
        // recorded above - a second would be a genuine finding.
        $responders = [];

        foreach ($this->classifyApiFiles()['libraries'] as $name) {
            $source = (string)file_get_contents(self::API . '/' . $name);
            if (str_contains($source, 'echo json_encode')) {
                $responders[] = $name;
            }
        }

        sort($responders);
        $expected = self::KNOWN_NON_BOOTSTRAPPING_RESPONDERS;
        sort($expected);

        $this->assertSame(
            $expected,
            $responders,
            "A library under backend/api now writes a JSON body directly.\n"
            . 'Route it through the including endpoint instead, so the response carries the headers '
            . 'that endpoint already negotiated.'
        );
    }
}
