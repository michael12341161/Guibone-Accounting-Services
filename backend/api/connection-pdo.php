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
        // NOT set: PDO::ATTR_EMULATE_PREPARES => false.
        //
        // It is the better default and it was tried. Two preconditions were
        // checked and cleared: no statement reuses a named placeholder (pinned
        // by tests/Static/SqlPlaceholderTest.php), and the wire format does not
        // change, because since PHP 8.1 pdo_mysql returns native column types
        // under both modes. 185 SELECTs were prepared, bound and executed
        // natively against this database without a single failure.
        //
        // The blocker is elsewhere: MariaDB does not accept parameters in SHOW
        // statements. `SHOW TABLES LIKE :table` and `SHOW COLUMNS FROM x LIKE
        // :column` are a syntax error under native prepares, and the runtime
        // schema introspection below - plus 30 call sites across 18 files -
        // is built entirely on that pattern. Worse than failing loudly, every
        // one of those probes is wrapped in a try/catch that treats an error as
        // "column absent", so turning emulation off degrades silently into
        // wrong fallbacks rather than crashing.
        //
        // Moving emulation off therefore means porting the introspection layer
        // to information_schema queries first, which do accept parameters.
        $conn = new PDO(
            "mysql:host={$servername};dbname={$dbname};charset=utf8mb4",
            $dbusername,
            $dbpassword,
            [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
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
                $stmt = $conn->prepare('SHOW TABLES LIKE :table_name');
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
                    'SHOW COLUMNS FROM ' . monitoring_schema_quote_identifier($tableName) . ' LIKE :column_name'
                );
                $stmt->execute([':column_name' => $columnName]);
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
                    'SHOW COLUMNS FROM ' . monitoring_schema_quote_identifier($tableName) . ' LIKE :column_name'
                );
                $stmt->execute([':column_name' => $columnName]);
                $column = $stmt->fetch(PDO::FETCH_ASSOC);
                if (!$column) {
                    if ($key !== '.') {
                        $cache[$key] = null;
                    }
                    return null;
                }

                $type = strtolower(trim((string)($column['Type'] ?? '')));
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
