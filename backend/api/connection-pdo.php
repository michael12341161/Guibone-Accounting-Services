<?php
require_once __DIR__ . '/../rate_limit.php';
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

    if (!function_exists('monitoring_schema_quote_identifier')) {
        function monitoring_schema_quote_identifier(string $name): string
        {
            return '`' . str_replace('`', '``', $name) . '`';
        }
    }

    if (!function_exists('monitoring_schema_table_exists')) {
        function monitoring_schema_table_exists(PDO $conn, string $tableName): bool
        {
            static $cache = [];
            $key = strtolower(trim($tableName));
            if ($key !== '' && array_key_exists($key, $cache)) {
                return $cache[$key];
            }

            try {
                $stmt = $conn->prepare('SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME LIKE :table_name LIMIT 1');
                $stmt->execute([':table_name' => $tableName]);
                $cache[$key] = (bool)$stmt->fetchColumn();
                return $cache[$key];
            } catch (Throwable $__) {
                if ($key !== '') {
                    $cache[$key] = false;
                }
                return false;
            }
        }
    }

    if (!function_exists('monitoring_schema_column_exists')) {
        function monitoring_schema_column_exists(PDO $conn, string $tableName, string $columnName): bool
        {
            static $cache = [];
            $key = strtolower(trim($tableName)) . '.' . strtolower(trim($columnName));
            if ($key !== '.' && array_key_exists($key, $cache)) {
                return $cache[$key];
            }

            try {
                $stmt = $conn->prepare(
                    'SELECT COLUMN_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :table_name AND COLUMN_NAME LIKE :column_name LIMIT 1'
                );
                $stmt->execute([':table_name' => $tableName, ':column_name' => $columnName]);
                $cache[$key] = (bool)$stmt->fetch(PDO::FETCH_ASSOC);
                return $cache[$key];
            } catch (Throwable $__) {
                if ($key !== '.') {
                    $cache[$key] = false;
                }
                return false;
            }
        }
    }

    if (!function_exists('monitoring_schema_column_type')) {
        function monitoring_schema_column_type(PDO $conn, string $tableName, string $columnName): ?string
        {
            static $cache = [];
            $key = strtolower(trim($tableName)) . '.' . strtolower(trim($columnName));
            if ($key !== '.' && array_key_exists($key, $cache)) {
                return $cache[$key];
            }

            try {
                $stmt = $conn->prepare(
                    'SELECT COLUMN_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :table_name AND COLUMN_NAME LIKE :column_name LIMIT 1'
                );
                $stmt->execute([':table_name' => $tableName, ':column_name' => $columnName]);
                $column = $stmt->fetch(PDO::FETCH_ASSOC);
                if (!$column) {
                    if ($key !== '.') {
                        $cache[$key] = null;
                    }
                    return null;
                }

                $type = strtolower(trim((string)($column['COLUMN_TYPE'] ?? '')));
                $cache[$key] = $type !== '' ? $type : null;
                return $cache[$key];
            } catch (Throwable $__) {
                if ($key !== '.') {
                    $cache[$key] = null;
                }
                return null;
            }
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
