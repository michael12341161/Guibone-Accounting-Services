<?php

declare(strict_types=1);

use PHPUnit\Framework\TestCase;

/**
 * Guards the properties the information_schema port depends on.
 *
 * The runtime schema probes used to be `SHOW TABLES LIKE :table` / `SHOW COLUMNS
 * FROM x LIKE :column`, which MariaDB rejects under native prepared statements.
 * All 31 call sites are now information_schema queries - but information_schema
 * is server-wide where SHOW was implicitly scoped to the connected database, and
 * that difference stays invisible until a second database on the same server
 * happens to hold a table of the same name.
 *
 * Every check here is about a probe answering *wrongly* rather than failing.
 * These queries sit inside try/catch blocks that read an error as "not present",
 * so a mistake never surfaces as an exception - it surfaces as the application
 * taking a fallback branch it should not, which is exactly how the first attempt
 * at disabling emulation went wrong.
 *
 * SqlPlaceholderTest covers the other direction: that no `SHOW … LIKE :param`
 * comes back while emulation is off.
 */
final class SchemaIntrospectionTest extends TestCase
{
    private const BACKEND = __DIR__ . '/../../backend';

    /** @return string[] */
    private static function phpFiles(): array
    {
        return array_merge(
            glob(self::BACKEND . '/api/*.php') ?: [],
            glob(self::BACKEND . '/*.php') ?: []
        );
    }

    /**
     * SQL string literals, with `.` concatenation chains joined back together.
     *
     * Queries here are routinely built across several lines and several literals,
     * so a per-line scan would read `FROM information_schema.COLUMNS` without ever
     * seeing the `WHERE TABLE_SCHEMA = DATABASE()` that scopes it.
     *
     * @return string[]
     */
    private static function sqlLiterals(string $path): array
    {
        $out = [];
        $buffer = '';
        $sawConcat = false;

        $flush = static function () use (&$buffer, &$out, &$sawConcat): void {
            if (trim($buffer) !== '') {
                $out[] = $buffer;
            }
            $buffer = '';
            $sawConcat = false;
        };

        foreach (token_get_all((string)file_get_contents($path)) as $token) {
            if (is_array($token)) {
                [$id, $text] = $token;

                if ($id === T_CONSTANT_ENCAPSED_STRING) {
                    $buffer .= substr($text, 1, -1);
                    $sawConcat = false;
                    continue;
                }
                if ($id === T_ENCAPSED_AND_WHITESPACE) {
                    $buffer .= $text;
                    $sawConcat = false;
                    continue;
                }
                if (in_array($id, [T_WHITESPACE, T_COMMENT, T_DOC_COMMENT, T_VARIABLE], true)) {
                    continue;
                }
                if ($sawConcat) {
                    continue;
                }
                $flush();
                continue;
            }

            if ($token === '.') {
                $sawConcat = true;
                continue;
            }
            if ($token === ';') {
                $flush();
                continue;
            }
            if ($sawConcat) {
                continue;
            }
            $flush();
        }
        $flush();

        return $out;
    }

    /** @return array<int,array{0:string,1:string}> [file, sql] for every information_schema query */
    private static function schemaQueries(): array
    {
        $found = [];
        foreach (self::phpFiles() as $path) {
            foreach (self::sqlLiterals($path) as $sql) {
                if (stripos($sql, 'information_schema.') !== false) {
                    $found[] = [basename($path), preg_replace('/\s+/', ' ', trim($sql)) ?? ''];
                }
            }
        }
        return $found;
    }

    public function testTheSuiteIsActuallyLookingAtProbes(): void
    {
        // Without this, a broken extractor would make every assertion below pass
        // by finding nothing at all.
        //
        // The floor is deliberately well under the real count rather than pinned
        // to it. This guards the extractor, not the number of probes: the probes
        // are meant to keep going down. Most of the per-call ones were folded into
        // the single whole-schema query in connection-pdo.php, whose result the
        // monitoring_schema_* helpers serve to every caller - so the endpoints
        // that used to carry their own copy now have none, by design.
        $queries = self::schemaQueries();
        $this->assertGreaterThanOrEqual(12, count($queries));

        $files = array_unique(array_column($queries, 0));
        // The whole-schema query lives here; if this file stops probing, the
        // helpers have no source and the extractor is looking at the wrong thing.
        $this->assertContains('connection-pdo.php', $files);
        // A second, independent probe site that predates the port and does not go
        // through those helpers, so the anchor does not rest on one file.
        $this->assertContains('employee_specialization.php', $files);
    }

    public function testEveryProbeIsScopedToTheConnectedDatabase(): void
    {
        $unscoped = [];
        foreach (self::schemaQueries() as [$file, $sql]) {
            // TRIGGER_SCHEMA on information_schema.TRIGGERS, TABLE_SCHEMA elsewhere.
            if (preg_match('/\b(TABLE|TRIGGER|CONSTRAINT|ROUTINE)_SCHEMA\s*=\s*DATABASE\(\)/i', $sql) !== 1) {
                $unscoped[] = "{$file}: " . substr($sql, 0, 130);
            }
        }

        $this->assertSame(
            [],
            $unscoped,
            "An information_schema query is not scoped to the current database.\n"
            . "SHOW only ever saw the connected schema; information_schema sees every schema on\n"
            . "the server, so an unscoped probe reports a table or column as present because\n"
            . "some *other* database on the same server has one by that name.\n  "
            . implode("\n  ", $unscoped)
        );
    }

    /**
     * No test pins LIKE-versus-`=` on the identifier match, deliberately.
     *
     * The ported probes kept `LIKE` because that is what `SHOW … LIKE` did, and
     * employee_specialization.php's own information_schema probes - which predate
     * the port - use `=`. A guard was written for this and then removed: it failed
     * on that correct pre-existing code, and the distinction turns out not to be
     * load-bearing, because no call site anywhere passes a wildcard. Both forms
     * answer identically for every name this codebase probes. Asserting it would
     * have pinned a style, not a behaviour.
     */
    public function testNoProbeSplicesAnIdentifierIntoItsSql(): void
    {
        $interpolated = [];
        foreach (self::phpFiles() as $path) {
            $source = (string)file_get_contents($path);
            // The old form built `SHOW COLUMNS FROM ` . quoteIdentifier($table).
            // information_schema takes the table name as a value, so nothing needs
            // splicing in any more - and a bound name cannot be an injection point.
            if (preg_match('/information_schema[^;]{0,200}?\'\s*\.\s*[a-zA-Z_]/is', $source) === 1) {
                $interpolated[] = basename($path);
            }
        }

        $this->assertSame(
            [],
            $interpolated,
            "A schema probe splices a value into its SQL instead of binding it.\n"
            . "information_schema takes the table name as data, which is the reason the port\n"
            . "could drop the identifier-quoting these probes used to need:\n  "
            . implode("\n  ", $interpolated)
        );
    }

    public function testStatementEmulationIsOffOnEveryConnection(): void
    {
        // The point of the whole port. SqlPlaceholderTest asserts this from the
        // SHOW side; stating it directly makes a revert unmistakable.
        foreach (['api/connection-pdo.php', 'api/auth.php', 'rate_limit.php'] as $relative) {
            $source = (string)file_get_contents(self::BACKEND . '/' . $relative);
            $this->assertMatchesRegularExpression(
                '/PDO::ATTR_EMULATE_PREPARES\s*=>\s*false/',
                $source,
                "{$relative} no longer disables statement emulation."
            );
        }
    }
}
