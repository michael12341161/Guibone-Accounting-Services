<?php

/**
 * Cheap change signalling for the auto-refresh change probe.
 *
 * system_changes.php originally answered "did anything change?" by running
 * COUNT(*) + MAX(id) + a CRC32 checksum over every watched table on every call.
 * That is affordable once per 10s per user and nowhere near affordable at the
 * once-per-second cadence a long-poll needs.
 *
 * Instead, AFTER INSERT/UPDATE/DELETE triggers bump a counter row per watched
 * table, and the probe reads those counters with a single primary-key lookup.
 * Triggers were chosen over bumping the counter from PHP because the write paths
 * are spread over 37 endpoints - one missed path would silently freeze the UI -
 * and because triggers also catch rows edited straight from phpMyAdmin.
 *
 * Two counters are kept per row change: a table-wide key ("appointment") that
 * staff read, and a scoped key ("appointment:c42") that one client reads. The
 * scoped key is what keeps a client from being woken by another client's
 * booking, which is why the scoping the checksum used to get from its WHERE
 * clause is not lost.
 *
 * Nothing here is load-bearing for correctness: when the counters are missing or
 * the triggers were dropped, callers fall back to the checksum aggregates. The
 * only consequence of a failure is the old cost, never a missed change.
 */

require_once __DIR__ . '/monitor_throttle.php';

const MONITORING_CHANGE_LOG_TABLE = 'monitoring_change_log';
const MONITORING_CHANGE_TRIGGER_PREFIX = 'mcl_';
/** How often the trigger set is re-verified. Bounds how long a restored backup can serve stale tokens. */
const MONITORING_CHANGE_VERIFY_SECONDS = 60;

/**
 * Watched table => scope prefix => column holding the scope id.
 *
 * "c" scopes to a client, "u" to a user. Tables with no entry are global, so a
 * change there is visible to everyone who may read the resource.
 */
function monitoring_change_watched_tables(): array
{
    return [
        'announcements' => [],
        'appointment' => ['c' => 'Client_ID'],
        'business' => ['c' => 'Client_ID'],
        'certificates' => ['c' => 'Client_ID'],
        'client' => ['c' => 'Client_ID', 'u' => 'User_id'],
        'client_services' => ['c' => 'Client_ID'],
        'consultation' => ['c' => 'Client_ID'],
        'documents' => ['c' => 'Client_ID'],
        'notifications' => ['u' => 'user_id'],
        'payment' => ['c' => 'Client_ID'],
        'user' => ['u' => 'User_id'],
        'user_specialization' => ['u' => 'User_id'],
    ];
}

function monitoring_change_quote(string $name): string
{
    return '`' . str_replace('`', '``', $name) . '`';
}

/** Table-wide counter key, e.g. "appointment". */
function monitoring_change_table_key(string $table): string
{
    return strtolower(trim($table));
}

/** Scoped counter key, e.g. "appointment:c42". Falls back to the table key when unscoped. */
function monitoring_change_scoped_key(string $table, string $scopePrefix, int $scopeId): string
{
    $tableKey = monitoring_change_table_key($table);
    if ($scopeId <= 0 || $scopePrefix === '') {
        return $tableKey;
    }

    return $tableKey . ':' . $scopePrefix . $scopeId;
}

function monitoring_change_table_available(PDO $conn, string $table): bool
{
    return function_exists('monitoring_schema_table_exists')
        ? monitoring_schema_table_exists($conn, $table)
        : false;
}

/**
 * One bump statement. Written as a plain INSERT .. ON DUPLICATE KEY so the row
 * is created on first touch and the counter is atomic without a transaction.
 */
function monitoring_change_bump_statement(string $keyExpression): string
{
    return 'INSERT INTO ' . monitoring_change_quote(MONITORING_CHANGE_LOG_TABLE)
        . ' (change_key, version) VALUES (' . $keyExpression . ', 1)'
        . ' ON DUPLICATE KEY UPDATE version = version + 1;';
}

/** SQL expression building a scoped key from a trigger row alias (NEW / OLD). */
function monitoring_change_scope_expression(string $table, string $scopePrefix, string $column, string $rowAlias): string
{
    return "CONCAT('" . monitoring_change_table_key($table) . ':' . $scopePrefix . "', COALESCE("
        . $rowAlias . '.' . monitoring_change_quote($column) . ', 0))';
}

function monitoring_change_trigger_name(string $table, string $event): string
{
    return MONITORING_CHANGE_TRIGGER_PREFIX . monitoring_change_table_key($table) . '_' . $event;
}

/**
 * Body for one trigger. UPDATE bumps the old scope too, so moving a row between
 * clients wakes both of them rather than only the new owner.
 */
function monitoring_change_trigger_body(string $table, array $scopes, string $event): string
{
    $rowAlias = $event === 'ad' ? 'OLD' : 'NEW';
    $statements = [monitoring_change_bump_statement("'" . monitoring_change_table_key($table) . "'")];

    foreach ($scopes as $scopePrefix => $column) {
        $statements[] = monitoring_change_bump_statement(
            monitoring_change_scope_expression($table, (string)$scopePrefix, (string)$column, $rowAlias)
        );

        if ($event !== 'au') {
            continue;
        }

        $oldKey = monitoring_change_scope_expression($table, (string)$scopePrefix, (string)$column, 'OLD');
        $newKey = monitoring_change_scope_expression($table, (string)$scopePrefix, (string)$column, 'NEW');
        $statements[] = 'IF ' . $oldKey . ' <> ' . $newKey . ' THEN '
            . monitoring_change_bump_statement($oldKey)
            . ' END IF;';
    }

    return "BEGIN\n" . implode("\n", $statements) . "\nEND";
}

function monitoring_change_trigger_timing(string $event): string
{
    switch ($event) {
        case 'ai':
            return 'AFTER INSERT';
        case 'au':
            return 'AFTER UPDATE';
        default:
            return 'AFTER DELETE';
    }
}

/** Every trigger this module owns, as name => full CREATE statement. */
function monitoring_change_expected_triggers(PDO $conn): array
{
    $expected = [];

    foreach (monitoring_change_watched_tables() as $table => $scopes) {
        if (!monitoring_change_table_available($conn, $table)) {
            continue;
        }

        $usableScopes = [];
        foreach ($scopes as $scopePrefix => $column) {
            $hasColumn = function_exists('monitoring_schema_column_exists')
                && monitoring_schema_column_exists($conn, $table, (string)$column);
            if ($hasColumn) {
                $usableScopes[$scopePrefix] = $column;
            }
        }

        foreach (['ai', 'au', 'ad'] as $event) {
            $name = monitoring_change_trigger_name($table, $event);
            $expected[$name] = 'CREATE TRIGGER ' . monitoring_change_quote($name)
                . ' ' . monitoring_change_trigger_timing($event)
                . ' ON ' . monitoring_change_quote($table)
                . ' FOR EACH ROW '
                . monitoring_change_trigger_body($table, $usableScopes, $event);
        }
    }

    return $expected;
}

function monitoring_change_existing_trigger_names(PDO $conn): array
{
    $stmt = $conn->prepare(
        'SELECT TRIGGER_NAME FROM information_schema.TRIGGERS
         WHERE TRIGGER_SCHEMA = DATABASE() AND TRIGGER_NAME LIKE :prefix'
    );
    $stmt->execute([':prefix' => MONITORING_CHANGE_TRIGGER_PREFIX . '%']);

    $names = [];
    foreach ($stmt->fetchAll(PDO::FETCH_COLUMN) ?: [] as $name) {
        $names[(string)$name] = true;
    }

    return $names;
}

function monitoring_change_create_log_table(PDO $conn): void
{
    $conn->exec(
        'CREATE TABLE IF NOT EXISTS ' . monitoring_change_quote(MONITORING_CHANGE_LOG_TABLE) . ' ('
        . ' change_key VARCHAR(96) NOT NULL,'
        . ' version BIGINT UNSIGNED NOT NULL DEFAULT 0,'
        . ' updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,'
        . ' PRIMARY KEY (change_key)'
        . ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4'
    );
}

/**
 * Seeds a table-wide row per watched table. Presence of these rows is what marks
 * the signal as installed, so an empty log is never mistaken for "no changes yet".
 */
function monitoring_change_seed_table_rows(PDO $conn): void
{
    $insert = $conn->prepare(
        'INSERT INTO ' . monitoring_change_quote(MONITORING_CHANGE_LOG_TABLE)
        . ' (change_key, version) VALUES (:change_key, 0)'
        . ' ON DUPLICATE KEY UPDATE change_key = change_key'
    );

    foreach (array_keys(monitoring_change_watched_tables()) as $table) {
        if (!monitoring_change_table_available($conn, $table)) {
            continue;
        }

        $insert->execute([':change_key' => monitoring_change_table_key($table)]);
    }
}

/**
 * Creates the counter table and any missing trigger. Idempotent, so it doubles as
 * the repair path after a backup restore drops the triggers (the backup writer
 * dumps tables only). Returns false when the signal could not be made usable.
 */
function monitoring_change_install(PDO $conn): bool
{
    try {
        monitoring_change_create_log_table($conn);
        monitoring_change_seed_table_rows($conn);

        $existing = monitoring_change_existing_trigger_names($conn);
        foreach (monitoring_change_expected_triggers($conn) as $name => $createSql) {
            if (isset($existing[$name])) {
                continue;
            }

            // A leftover trigger with the same name but an older body would keep
            // writing the previous key shape, so replace rather than skip.
            $conn->exec('DROP TRIGGER IF EXISTS ' . monitoring_change_quote($name));
            $conn->exec($createSql);
        }

        // This path creates a table, and the schema map is cached across
        // requests; without this the probe would keep reading a map that has no
        // counter table in it and keep falling back to the checksum aggregates.
        if (function_exists('monitoring_schema_forget')) {
            monitoring_schema_forget($conn);
        }

        return true;
    } catch (Throwable $e) {
        error_log('Change signal install skipped: ' . $e->getMessage());
        return false;
    }
}

/**
 * Disables the counter signal, and with it the auto-created counter table.
 *
 * The schema is meant to be exactly what `database/monitoring.sql` declares, so
 * this module is no longer allowed to add a table and 36 triggers to it behind
 * the operator's back. Turning this on is the whole opt-out: the install path
 * below never runs, and every caller falls through to the checksum aggregates in
 * system_changes.php, which stay correct but cost a scan per poll instead of a
 * primary-key lookup.
 *
 * Set this to false to restore the fast path. Nothing else has to change -
 * monitoring_change_install() recreates the table and the triggers on the next
 * request.
 */
const MONITORING_CHANGE_SIGNAL_DISABLED = true;

/**
 * True when the probe may trust the counters.
 *
 * Resolved once per request. The full trigger comparison reads
 * information_schema, which is not an indexed lookup, so it runs at most once per
 * MONITORING_CHANGE_VERIFY_SECONDS across all requests; in between, the presence
 * of the counter table is taken as proof.
 */
function monitoring_change_signal_ready(PDO $conn): bool
{
    static $ready = null;

    // Checked before the cache so the opt-out cannot be bypassed by an earlier
    // call in the same request having already resolved to true.
    if (MONITORING_CHANGE_SIGNAL_DISABLED) {
        return false;
    }

    if ($ready !== null) {
        return $ready;
    }

    try {
        $tableExists = monitoring_change_table_available($conn, MONITORING_CHANGE_LOG_TABLE);
        if (!$tableExists) {
            $ready = monitoring_change_install($conn);
            return $ready;
        }

        if (monitoring_monitor_should_run('change_signal_verify', MONITORING_CHANGE_VERIFY_SECONDS)) {
            $existing = monitoring_change_existing_trigger_names($conn);
            $expected = monitoring_change_expected_triggers($conn);
            foreach (array_keys($expected) as $name) {
                if (!isset($existing[$name])) {
                    $ready = monitoring_change_install($conn);
                    return $ready;
                }
            }
        }

        $ready = true;
        return $ready;
    } catch (Throwable $e) {
        error_log('Change signal readiness check failed: ' . $e->getMessage());
        $ready = false;
        return $ready;
    }
}

/**
 * Reads the given counter keys in one statement.
 *
 * Keys absent from the log are reported as 0: a scoped row only appears once that
 * client's first row is touched, and starting at 0 means the first bump still
 * moves the token.
 */
function monitoring_change_versions(PDO $conn, array $keys): array
{
    $normalized = [];
    foreach ($keys as $key) {
        $key = strtolower(trim((string)$key));
        if ($key !== '' && !in_array($key, $normalized, true)) {
            $normalized[] = $key;
        }
    }

    if (empty($normalized)) {
        return [];
    }

    $versions = array_fill_keys($normalized, 0);
    $placeholders = implode(',', array_fill(0, count($normalized), '?'));
    $stmt = $conn->prepare(
        'SELECT change_key, version FROM ' . monitoring_change_quote(MONITORING_CHANGE_LOG_TABLE)
        . ' WHERE change_key IN (' . $placeholders . ')'
    );
    $stmt->execute($normalized);

    foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
        $key = strtolower(trim((string)($row['change_key'] ?? '')));
        if ($key !== '' && array_key_exists($key, $versions)) {
            $versions[$key] = (string)($row['version'] ?? '0');
        }
    }

    return $versions;
}

/**
 * Counter keys backing one probe resource.
 *
 * A client-scoped request reads only its own keys, so another client's write does
 * not wake it. Staff requests (scope id 0) read the table-wide keys and therefore
 * see every change.
 */
function monitoring_change_resource_keys(string $resource, int $clientId, int $userId): array
{
    $clientScoped = static function (array $tables) use ($clientId) {
        return array_map(static function ($table) use ($clientId) {
            return monitoring_change_scoped_key($table, 'c', $clientId);
        }, $tables);
    };

    $userScoped = static function (array $tables) use ($userId) {
        return array_map(static function ($table) use ($userId) {
            return monitoring_change_scoped_key($table, 'u', $userId);
        }, $tables);
    };

    switch ($resource) {
        case 'announcements':
            return [monitoring_change_table_key('announcements')];
        case 'appointments':
            return $clientScoped(['appointment', 'payment', 'documents']);
        case 'clients':
            return $clientScoped(['client', 'business', 'documents']);
        case 'notifications':
            return $userScoped(['notifications']);
        case 'payments':
            return $clientScoped(['payment']);
        case 'scheduling':
            return $clientScoped(['consultation']);
        case 'tasks':
            return $clientScoped(['client_services', 'certificates']);
        case 'users':
            return $userScoped(['user', 'client', 'user_specialization']);
        default:
            return [];
    }
}
