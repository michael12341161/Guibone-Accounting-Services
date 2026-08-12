<?php
require_once __DIR__ . '/../rate_limit.php';
require_once __DIR__ . '/../timezone.php';
monitoring_enforce_rate_limit();
    $servername = getenv('DB_HOST') ?: "localhost";
    $dbusername = getenv('DB_USER') ?: "root";
    $dbpassword = getenv('DB_PASS') ?: "";
    $dbname = getenv('DB_NAME') ?: "dbmonitoring";

    try {
        // charset is declared explicitly rather than inherited from the server.
        // This machine already defaults to utf8mb4 so the setting changes
        // nothing here, but a differently configured server would otherwise
        // transcode on the wire and corrupt non-ASCII text.
        //
        // EMULATE_PREPARES is off: values go to the server as bound parameters
        // rather than being interpolated into SQL by PDO first.
        //
        // This was tried once before and reverted, because MariaDB rejects
        // parameters in SHOW statements - and the schema introspection below was
        // built on `SHOW TABLES LIKE :table` / `SHOW COLUMNS FROM x LIKE :column`,
        // across 31 call sites in 19 files. That failed *silently*: every probe
        // sits in a try/catch that reads an error as "not present", so the app
        // quietly decided its own schema was missing and took fallback branches.
        //
        // All 31 are now information_schema queries, which do take parameters.
        // tests/Static/SqlPlaceholderTest.php holds the line in both directions:
        // it fails if a `SHOW … LIKE :param` comes back while this is off, and it
        // fails if this is switched back on while none exists.
        //
        // The other preconditions, each re-checked rather than assumed:
        //   - no statement reuses a named placeholder (SqlPlaceholderTest)
        //   - all 5 LIMIT/OFFSET placeholders bind PDO::PARAM_INT, so none is
        //     sent as a quoted string, which is a syntax error natively
        //   - no parameter sits in an identifier position
        //   - the wire format is unchanged: since PHP 8.1 pdo_mysql returns
        //     native column types under both modes, so responses are identical
        $conn = new PDO(
            "mysql:host={$servername};dbname={$dbname};charset=utf8mb4",
            $dbusername,
            $dbpassword,
            [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_EMULATE_PREPARES => false,
            ]
        );
    } catch(PDOException $e) {
        error_log('Database connection failed: ' . $e->getMessage());
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Database connection failed.']);
        exit;
    }

    // Put the session on the same clock PHP is on, so `current_timestamp()`
    // columns - uploaded_at, created_at, Registered_at - are written in the
    // business timezone rather than the host's. Without it a UTC server records
    // a 9am upload as 01:00, and the frontend, which parses those strings as
    // local time, shows the client "1:00 am".
    //
    // A failure here is logged rather than fatal: an unset session timezone
    // leaves the server default in place, which is what every previous release
    // ran on. Losing the timestamps' timezone must not lose the whole site.
    try {
        $conn->exec("SET time_zone = '" . monitoring_timezone_sql_offset() . "'");
    } catch (Throwable $timezoneError) {
        error_log('Could not set the database session timezone: ' . $timezoneError->getMessage());
    }

    if (!function_exists('monitoring_schema_quote_identifier')) {
        function monitoring_schema_quote_identifier(string $name): string
        {
            return '`' . str_replace('`', '``', $name) . '`';
        }
    }

    /**
     * The whole schema, as `['table' => ['column' => 'column_type', ...], ...]`
     * with every key lower-cased.
     *
     * The three helpers below used to ask information_schema one question at a
     * time and memoise the answer in a `static`. PHP is shared-nothing, so that
     * static dies with the request and every probe was paid again on the next
     * one - and there are ~31 probe sites across 19 files, several of them on
     * endpoints the sidebar polls continuously. Measured on the dev machine, one
     * information_schema.COLUMNS lookup costs ~14ms against ~1ms for a real data
     * query, so a list endpoint was spending an order of magnitude more time
     * asking about its own shape than reading rows.
     *
     * Reading the entire schema costs one round trip - the same ~14ms once - and
     * answers every subsequent question for free. That alone is the fix; the file
     * cache below just removes the remaining round trip from most requests.
     */
    if (!function_exists('monitoring_schema_map')) {
        function monitoring_schema_cache_file(PDO $conn): ?string
        {
            $directories = [
                __DIR__ . '/../data/schema_cache',
                rtrim(sys_get_temp_dir(), "\\/") . DIRECTORY_SEPARATOR . 'monitoring_schema_cache',
            ];

            // Keyed by database name so switching DB_NAME cannot read the other
            // schema's map. A failed lookup just means an unkeyed shared file is
            // never used - the map is re-queried instead.
            static $database = null;
            if ($database === null) {
                try {
                    $database = trim((string)$conn->query('SELECT DATABASE()')->fetchColumn());
                } catch (Throwable $__) {
                    $database = '';
                }
            }
            if ($database === '') {
                return null;
            }

            foreach ($directories as $directory) {
                if (!is_dir($directory) && !@mkdir($directory, 0775, true) && !is_dir($directory)) {
                    continue;
                }
                if (!is_writable($directory)) {
                    continue;
                }

                return rtrim($directory, "\\/") . DIRECTORY_SEPARATOR . hash('sha256', $database) . '.json';
            }

            return null;
        }

        /**
         * How long a cached map is trusted.
         *
         * The schema only moves when a migration runs or someone edits it by
         * hand, and the two code paths that alter it at runtime call
         * monitoring_schema_forget() so they never wait this out. The window is
         * what covers a change made outside the app - importing monitoring.sql,
         * or a column added in phpMyAdmin.
         */
        function monitoring_schema_cache_ttl(): int
        {
            $configured = filter_var(getenv('SCHEMA_CACHE_SECONDS'), FILTER_VALIDATE_INT);
            if ($configured === false || $configured < 0) {
                return 300;
            }

            return (int)$configured;
        }

        function monitoring_schema_query_map(PDO $conn): array
        {
            $map = [];
            $stmt = $conn->query(
                'SELECT TABLE_NAME, COLUMN_NAME, COLUMN_TYPE
                 FROM information_schema.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE()'
            );

            foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
                $table = strtolower(trim((string)($row['TABLE_NAME'] ?? '')));
                $column = strtolower(trim((string)($row['COLUMN_NAME'] ?? '')));
                if ($table === '' || $column === '') {
                    continue;
                }

                if (!isset($map[$table])) {
                    $map[$table] = [];
                }
                $map[$table][$column] = strtolower(trim((string)($row['COLUMN_TYPE'] ?? '')));
            }

            return $map;
        }

        function monitoring_schema_map(PDO $conn, bool $refresh = false): array
        {
            static $map = null;

            if (!$refresh && is_array($map)) {
                return $map;
            }

            $path = monitoring_schema_cache_file($conn);
            $ttl = monitoring_schema_cache_ttl();

            if (!$refresh && $path !== null && $ttl > 0 && is_file($path)) {
                $raw = @file_get_contents($path);
                $cached = is_string($raw) ? json_decode($raw, true) : null;
                if (
                    is_array($cached)
                    && is_array($cached['tables'] ?? null)
                    && is_int($cached['saved_at'] ?? null)
                    && (time() - $cached['saved_at']) <= $ttl
                ) {
                    $map = $cached['tables'];
                    return $map;
                }
            }

            try {
                $map = monitoring_schema_query_map($conn);
            } catch (Throwable $__) {
                // An unreadable information_schema must not turn into "the schema
                // is empty", which every caller would read as "column missing"
                // and silently take a fallback branch. Report nothing cached and
                // let the next call try again.
                $map = null;
                return [];
            }

            if ($path !== null && $ttl > 0) {
                $payload = json_encode(['saved_at' => time(), 'tables' => $map]);
                if ($payload !== false) {
                    @file_put_contents($path, $payload, LOCK_EX);
                }
            }

            return $map;
        }

        /** Drops the cached map after DDL, so the next read sees the new shape. */
        function monitoring_schema_forget(PDO $conn): void
        {
            $path = monitoring_schema_cache_file($conn);
            if ($path !== null && is_file($path)) {
                @unlink($path);
            }

            monitoring_schema_map($conn, true);
        }
    }

    if (!function_exists('monitoring_schema_table_exists')) {
        function monitoring_schema_table_exists(PDO $conn, string $tableName): bool
        {
            $key = strtolower(trim($tableName));
            if ($key === '') {
                return false;
            }

            return isset(monitoring_schema_map($conn)[$key]);
        }
    }

    if (!function_exists('monitoring_schema_column_exists')) {
        function monitoring_schema_column_exists(PDO $conn, string $tableName, string $columnName): bool
        {
            $table = strtolower(trim($tableName));
            $column = strtolower(trim($columnName));
            if ($table === '' || $column === '') {
                return false;
            }

            // Presence is read from the key, not the value: a column whose
            // COLUMN_TYPE came back blank still exists. monitoring_schema_column_type
            // keeps its original contract of returning null for a blank type.
            return array_key_exists($column, monitoring_schema_map($conn)[$table] ?? []);
        }
    }

    if (!function_exists('monitoring_schema_column_type')) {
        function monitoring_schema_column_type(PDO $conn, string $tableName, string $columnName): ?string
        {
            $table = strtolower(trim($tableName));
            $column = strtolower(trim($columnName));
            if ($table === '' || $column === '') {
                return null;
            }

            $type = monitoring_schema_map($conn)[$table][$column] ?? '';
            return $type !== '' ? $type : null;
        }
    }

    if (!function_exists('monitoring_schema_missing_requirement_message')) {
        function monitoring_schema_missing_requirement_message(
            string $requirementType,
            string $identifier,
            string $featureLabel = 'this feature'
        ): string {
            $feature = trim($featureLabel) !== '' ? trim($featureLabel) : 'this feature';
            return 'Database schema is missing required '
                . $requirementType
                . ' '
                . $identifier
                . ' for '
                . $feature
                . '. Import monitoring/database/monitoring.sql before using this endpoint.';
        }
    }

    if (!function_exists('monitoring_require_schema_table')) {
        function monitoring_require_schema_table(PDO $conn, string $tableName, string $featureLabel = 'this feature'): void
        {
            if (monitoring_schema_table_exists($conn, $tableName)) {
                return;
            }

            throw new RuntimeException(
                monitoring_schema_missing_requirement_message('table', monitoring_schema_quote_identifier($tableName), $featureLabel)
            );
        }
    }

    if (!function_exists('monitoring_require_schema_columns')) {
        function monitoring_require_schema_columns(
            PDO $conn,
            string $tableName,
            array $columnNames,
            string $featureLabel = 'this feature'
        ): void {
            monitoring_require_schema_table($conn, $tableName, $featureLabel);

            $missing = [];
            foreach ($columnNames as $columnName) {
                $normalized = trim((string)$columnName);
                if ($normalized === '') {
                    continue;
                }

                if (!monitoring_schema_column_exists($conn, $tableName, $normalized)) {
                    $missing[] = monitoring_schema_quote_identifier($normalized);
                }
            }

            if (empty($missing)) {
                return;
            }

            throw new RuntimeException(
                monitoring_schema_missing_requirement_message(
                    'column(s)',
                    implode(', ', $missing) . ' on ' . monitoring_schema_quote_identifier($tableName),
                    $featureLabel
                )
            );
        }
    }
?>
