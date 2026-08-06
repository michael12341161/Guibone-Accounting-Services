<?php

declare(strict_types=1);

use PHPUnit\Framework\TestCase;

/**
 * Guards against a byte-order mark creeping into source files.
 *
 * A BOM before `<?php` is not a comment - PHP emits those three bytes to the
 * client before any `header()` call runs. For a JSON endpoint that means the
 * response body starts with stray bytes and a strict parser rejects it; worse,
 * output having already started can defeat the `Set-Cookie` the auth layer
 * depends on, so a login silently fails to stick.
 *
 * This is not hypothetical. `specialization_type_list.php` acquired one from a
 * `Set-Content -Encoding utf8` round-trip - Windows PowerShell 5.1 writes a BOM
 * for that encoding - and served `\xEF\xBB\xBF{"success":false,...}` until it
 * was caught by probing the endpoint over HTTP. Neither `php -l` nor the test
 * suite noticed, because the file parses perfectly well.
 */
final class SourceEncodingTest extends TestCase
{
    private const BOM = "\xEF\xBB\xBF";
    private const ROOT = __DIR__ . '/../..';

    /** @return string[] */
    private static function sourceFiles(): array
    {
        $found = [];
        $iterator = new RecursiveIteratorIterator(
            new RecursiveDirectoryIterator(self::ROOT, FilesystemIterator::SKIP_DOTS)
        );

        foreach ($iterator as $file) {
            $path = str_replace('\\', '/', $file->getPathname());

            // vendor/ and node_modules/ are not ours to police; backups are
            // database dumps rather than source.
            if (
                str_contains($path, '/node_modules/')
                || str_contains($path, '/vendor/')
                || str_contains($path, '/data/backups/')
                || str_contains($path, '/build/')
            ) {
                continue;
            }

            if (preg_match('/\.(php|js|jsx|json)$/i', $path) === 1) {
                $found[] = $path;
            }
        }

        return $found;
    }

    public function testTheScanReachesRealFiles(): void
    {
        // Without this, a broken iterator would make the assertion below pass by
        // finding nothing at all.
        $files = self::sourceFiles();
        $this->assertGreaterThan(300, count($files));

        $names = array_map('basename', $files);
        $this->assertContains('auth.php', $names);
        $this->assertContains('AppRoutes.jsx', $names);
    }

    public function testNoSourceFileStartsWithAByteOrderMark(): void
    {
        $offenders = [];
        foreach (self::sourceFiles() as $path) {
            if (file_get_contents($path, false, null, 0, 3) === self::BOM) {
                $offenders[] = str_replace(str_replace('\\', '/', realpath(self::ROOT)) . '/', '', $path);
            }
        }

        $this->assertSame(
            [],
            $offenders,
            "A source file begins with a UTF-8 BOM.\n"
            . "PHP writes those three bytes to the response before any header() runs, which\n"
            . "corrupts JSON bodies and can break Set-Cookie. The file will still pass php -l.\n"
            . "Usual cause on Windows: Set-Content -Encoding utf8, which writes a BOM.\n  "
            . implode("\n  ", $offenders)
        );
    }
}
