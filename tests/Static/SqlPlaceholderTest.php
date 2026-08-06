<?php

declare(strict_types=1);

use PHPUnit\Framework\TestCase;

/**
 * Guards the one precondition for turning off PDO's statement emulation.
 *
 * `PDO::ATTR_EMULATE_PREPARES => false` is the better default - the driver
 * sends the SQL and the parameters separately instead of interpolating them
 * client-side. The catch is that native prepares reject SQL that uses the same
 * named placeholder twice, whereas emulation silently accepts it. That single
 * incompatibility is what has kept the setting off in connection-pdo.php.
 *
 * This test decides the question mechanically, and keeps deciding it: if
 * someone later writes `WHERE a = :id OR b = :id`, the suite fails before the
 * query reaches a native-prepare connection.
 *
 * SQL is extracted with PHP's own tokenizer rather than a regex over the
 * source. An earlier regex attempt matched comment prose and doc blocks as if
 * they were queries and reported two dozen phantom hits; token_get_all() only
 * ever yields real string literals.
 */
final class SqlPlaceholderTest extends TestCase
{
    private const BACKEND = __DIR__ . '/../../backend';

    /** @return string[] absolute paths */
    private static function phpFiles(): array
    {
        $files = [];
        $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator(self::BACKEND));
        foreach ($it as $file) {
            if ($file->isFile() && strtolower($file->getExtension()) === 'php') {
                $files[] = $file->getPathname();
            }
        }
        sort($files);
        return $files;
    }

    /**
     * Returns every SQL-looking string literal in a file, with the fragments of
     * a concatenation chain joined back together.
     *
     * Joining matters: queries here are routinely assembled as
     * `'SELECT ' . userDisplayNameSql('u') . ' FROM user WHERE id = :id'`, and a
     * placeholder repeated across two fragments is exactly the case a per-literal
     * scan would miss. Accumulation stops at a statement boundary so unrelated
     * strings are never merged.
     *
     * @return string[]
     */
    private static function sqlLiterals(string $path): array
    {
        // Statements that carry at least one named placeholder, which is all
        // the repeated-placeholder rule can apply to.
        return array_values(array_filter(
            self::joinedLiterals($path),
            static function (string $sql): bool {
                return preg_match('/\b(SELECT|INSERT|UPDATE|DELETE|REPLACE)\b/i', $sql) === 1
                    && preg_match('/:[a-z_][a-z0-9_]*/i', $sql) === 1;
            }
        ));
    }

    /**
     * Every string literal in a file, with concatenation chains joined.
     *
     * Unfiltered on purpose: the SHOW-statement check below needs literals that
     * the SELECT-family filter in sqlLiterals() would discard.
     *
     * @return string[]
     */
    private static function joinedLiterals(string $path): array
    {
        $tokens = token_get_all((string)file_get_contents($path));
        $out = [];
        $buffer = '';
        $sawConcat = false;

        $flush = static function () use (&$buffer, &$out, &$sawConcat): void {
            if ($buffer !== '') {
                $out[] = $buffer;
            }
            $buffer = '';
            $sawConcat = false;
        };

        foreach ($tokens as $token) {
            if (is_array($token)) {
                [$id, $text] = $token;

                if ($id === T_CONSTANT_ENCAPSED_STRING) {
                    // Strip the surrounding quotes; escape sequences are left
                    // as-is because they cannot form a placeholder.
                    $buffer .= substr($text, 1, -1);
                    $sawConcat = false;
                    continue;
                }
                // Heredoc/interpolated bodies count as SQL text too.
                if ($id === T_ENCAPSED_AND_WHITESPACE) {
                    $buffer .= $text;
                    $sawConcat = false;
                    continue;
                }
                // Whitespace, comments and variables inside a concatenation
                // chain do not break it.
                if (in_array($id, [T_WHITESPACE, T_COMMENT, T_DOC_COMMENT, T_VARIABLE], true)) {
                    continue;
                }
                if ($sawConcat) {
                    // A function call or constant inside the chain: keep going.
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

    public function testNoQueryReusesANamedPlaceholder(): void
    {
        $offenders = [];
        $statements = 0;

        foreach (self::phpFiles() as $path) {
            foreach (self::sqlLiterals($path) as $sql) {
                $statements++;
                preg_match_all('/:([a-z_][a-z0-9_]*)/i', $sql, $matches);
                foreach (array_count_values($matches[1]) as $name => $count) {
                    if ($count > 1) {
                        $offenders[] = sprintf(
                            '%s: :%s appears %dx in "%s"',
                            basename($path),
                            $name,
                            $count,
                            substr(preg_replace('/\s+/', ' ', $sql) ?? '', 0, 120)
                        );
                    }
                }
            }
        }

        $this->assertGreaterThan(
            100,
            $statements,
            'Extraction found almost no SQL, so a green result would be meaningless.'
        );
        $this->assertSame(
            [],
            $offenders,
            "Native prepared statements reject repeated named placeholders.\n"
            . "Give each occurrence its own placeholder, or PDO::ATTR_EMULATE_PREPARES\n"
            . "cannot be turned off in connection-pdo.php:\n  "
            . implode("\n  ", $offenders)
        );
    }

    /** Executable tokens only - the comments here quote the constants they discuss. */
    private static function codeWithoutComments(string $path): string
    {
        $code = '';
        foreach (token_get_all((string)file_get_contents($path)) as $token) {
            if (is_array($token)) {
                if ($token[0] === T_COMMENT || $token[0] === T_DOC_COMMENT) {
                    continue;
                }
                $code .= $token[1];
                continue;
            }
            $code .= $token;
        }
        return $code;
    }

    /**
     * Encodes the actual blocker on native prepared statements, and its exit
     * condition.
     *
     * MariaDB does not accept parameters in SHOW statements. `SHOW TABLES LIKE
     * :table` and `SHOW COLUMNS FROM x LIKE :column` are a syntax error under
     * native prepares, and the runtime schema-introspection layer is built on
     * exactly that pattern. Every one of those probes sits inside a try/catch
     * that reads a failure as "not present", so disabling emulation does not
     * crash - it silently reports the schema as missing and takes wrong
     * fallback branches. That is worse than an outright failure.
     *
     * While any such call site exists, emulation has to stay on. Once they are
     * ported to information_schema (which does accept parameters), this test
     * flips: it will then require emulation to be disabled.
     */
    public function testEmulationStaysOnWhileShowStatementsTakeParameters(): void
    {
        $showWithParameters = [];
        foreach (self::phpFiles() as $path) {
            foreach (self::joinedLiterals($path) as $sql) {
                if (preg_match('/\bSHOW\s+(TABLES|COLUMNS)\b.*?LIKE\s+:[a-z_]/is', $sql) === 1) {
                    $showWithParameters[] = basename($path);
                }
            }
        }

        $connections = ['api/connection-pdo.php', 'api/auth.php', 'rate_limit.php'];
        $disabled = [];
        foreach ($connections as $relative) {
            $code = self::codeWithoutComments(self::BACKEND . '/' . $relative);
            if (preg_match('/ATTR_EMULATE_PREPARES\s*=>\s*false/', $code) === 1) {
                $disabled[] = $relative;
            }
        }

        if ($showWithParameters !== []) {
            $this->assertSame(
                [],
                $disabled,
                sprintf(
                    "Statement emulation is disabled on %s, but %d `SHOW … LIKE :param` call sites remain "
                    . "across %d files. MariaDB rejects parameters in SHOW, and every one of these probes "
                    . "swallows the error and reports the table or column as absent.\n"
                    . "Port them to information_schema first, then disable emulation.",
                    implode(', ', $disabled),
                    count($showWithParameters),
                    count(array_unique($showWithParameters))
                )
            );
            return;
        }

        $this->assertSame(
            $connections,
            $disabled,
            'No SHOW statement takes a parameter any more, so nothing blocks native prepared '
            . 'statements. Set PDO::ATTR_EMULATE_PREPARES => false on every connection.'
        );
    }

    public function testTheWireFormatIsNotStringifiedBackToStrings(): void
    {
        // Since PHP 8.1, pdo_mysql returns native column types under both
        // emulation modes, so turning emulation off left every JSON response
        // byte-identical. Setting STRINGIFY_FETCHES is what would change it -
        // every integer in every payload would become a quoted string, and the
        // React client compares plenty of ids.
        foreach (['api/connection-pdo.php', 'api/auth.php', 'rate_limit.php'] as $relative) {
            $this->assertStringNotContainsString(
                'ATTR_STRINGIFY_FETCHES',
                self::codeWithoutComments(self::BACKEND . '/' . $relative),
                "{$relative}: stringifying fetches would change the shape of every API response."
            );
        }
    }

    public function testTheEmulationDecisionStaysDocumentedWhereItIsMade(): void
    {
        // The reasoning cost real investigation to produce; it belongs next to
        // the setting, not only in the analysis document.
        $source = (string)file_get_contents(self::BACKEND . '/api/connection-pdo.php');

        $this->assertStringContainsString('ATTR_EMULATE_PREPARES', $source);
        $this->assertStringContainsString(
            'SHOW',
            $source,
            'The note must name the actual blocker (parameters in SHOW statements), '
            . 'not just say the setting was skipped.'
        );
    }
}
