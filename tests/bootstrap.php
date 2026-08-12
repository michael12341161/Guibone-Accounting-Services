<?php
/**
 * PHPUnit bootstrap.
 *
 * The backend is procedural: helper files declare global functions rather than
 * classes, so there is nothing for an autoloader to resolve. Each test case
 * requires the specific helper it exercises via monitoring_test_require().
 *
 * Only files that are free of load-time side effects can be pulled in this way.
 * Anything that opens a database connection, enforces the rate limiter, or
 * sends headers when required will abort the test run instead, which is why the
 * gate below exists rather than a blanket "require every helper".
 */

require_once __DIR__ . '/../vendor/autoload.php';

// The same clock the endpoints run on, set here rather than left to php.ini.
// Two reasons: a test process on Europe/Berlin is not testing what production
// does, and without this the default zone would depend on test order - it would
// be whatever php.ini says until TimezoneTest loaded the file, and Asia/Manila
// for everything that happened to run after it.
require_once __DIR__ . '/../backend/timezone.php';

define('MONITORING_API_DIR', __DIR__ . '/../backend/api');

/**
 * Loads a backend helper into the test process.
 *
 * @param string $file Filename relative to backend/api/, e.g. 'task_record_helpers.php'
 */
function monitoring_test_require(string $file): void
{
    $path = MONITORING_API_DIR . '/' . $file;
    if (!is_file($path)) {
        throw new RuntimeException("Helper not found: {$file}");
    }
    require_once $path;
}
