<?php

/**
 * Shared throttle for the deadline / expiry monitors.
 *
 * The monitors mutate task and payment statuses and insert notifications. They
 * used to run in full on every notification poll (every 10s per signed-in user)
 * and on every change-probe request, which meant a table scan of client_services
 * and a pass over every appointment in the system several times a minute.
 *
 * The write paths that actually need an immediate pass still call the monitors
 * directly (task_create.php, task_update_status.php, task_list.php,
 * appointment_list.php), so throttling only the read paths delays deadline
 * rollover by at most one window. Deadlines are day-granularity, so that is
 * invisible in practice.
 *
 * Storage is a small timestamp file guarded by an exclusive lock, so concurrent
 * requests cannot both claim the same window. If the store is unavailable the
 * throttle fails open and the monitor runs, preserving the previous behaviour.
 */

const MONITORING_MONITOR_THROTTLE_DEFAULT_SECONDS = 60;

function monitoring_monitor_throttle_seconds(): int
{
    $configured = filter_var(getenv('MONITOR_THROTTLE_SECONDS'), FILTER_VALIDATE_INT);
    if ($configured === false || $configured < 0) {
        return MONITORING_MONITOR_THROTTLE_DEFAULT_SECONDS;
    }

    return (int)$configured;
}

function monitoring_monitor_throttle_directories(): array
{
    $configured = trim((string)(getenv('MONITOR_THROTTLE_DIR') ?: ''));

    return array_values(array_unique(array_filter([
        $configured !== '' ? $configured : __DIR__ . '/data/monitor_throttle',
        rtrim(sys_get_temp_dir(), "\\/") . DIRECTORY_SEPARATOR . 'monitoring_monitor_throttle',
    ])));
}

function monitoring_monitor_throttle_path(string $key): string
{
    $errors = [];

    foreach (monitoring_monitor_throttle_directories() as $directory) {
        if (!is_dir($directory) && !@mkdir($directory, 0775, true) && !is_dir($directory)) {
            $errors[] = 'could not create ' . $directory;
            continue;
        }

        if (!is_writable($directory)) {
            $errors[] = 'not writable: ' . $directory;
            continue;
        }

        return rtrim($directory, "\\/") . DIRECTORY_SEPARATOR . hash('sha256', $key) . '.json';
    }

    throw new RuntimeException('Monitor throttle directory is unavailable: ' . implode('; ', $errors));
}

/**
 * Returns true at most once per throttle window for the given key, and claims the
 * window for this request when it does. Fails open so a broken store never stops
 * the monitors from running.
 */
function monitoring_monitor_should_run(string $key, ?int $throttleSeconds = null): bool
{
    static $decisions = [];

    $normalizedKey = trim($key) !== '' ? trim($key) : 'default';
    if (array_key_exists($normalizedKey, $decisions)) {
        return $decisions[$normalizedKey];
    }

    $windowSeconds = $throttleSeconds ?? monitoring_monitor_throttle_seconds();
    if ($windowSeconds <= 0) {
        $decisions[$normalizedKey] = true;
        return true;
    }

    $handle = null;
    $locked = false;

    try {
        $path = monitoring_monitor_throttle_path($normalizedKey);
        $handle = @fopen($path, 'c+');
        if ($handle === false) {
            throw new RuntimeException('Monitor throttle file could not be opened.');
        }

        if (!flock($handle, LOCK_EX)) {
            throw new RuntimeException('Monitor throttle file could not be locked.');
        }

        $locked = true;
        rewind($handle);
        $state = json_decode((string)stream_get_contents($handle), true);
        $lastRunAt = is_array($state) ? (int)($state['last_run_at'] ?? 0) : 0;
        $now = time();

        if ($lastRunAt > 0 && $lastRunAt <= $now && ($now - $lastRunAt) < $windowSeconds) {
            $decisions[$normalizedKey] = false;
            return false;
        }

        rewind($handle);
        ftruncate($handle, 0);
        fwrite($handle, (string)json_encode(['last_run_at' => $now]));
        fflush($handle);

        $decisions[$normalizedKey] = true;
        return true;
    } catch (Throwable $e) {
        error_log('Monitor throttle skipped: ' . $e->getMessage());
        $decisions[$normalizedKey] = true;
        return true;
    } finally {
        if ($handle !== false && $handle !== null) {
            if ($locked) {
                flock($handle, LOCK_UN);
            }
            fclose($handle);
        }
    }
}
