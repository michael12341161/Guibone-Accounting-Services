<?php

/**
 * Aggregating spool for security events that cannot reach the database.
 *
 * The rate limiter is the reason this exists. It runs at the top of every
 * endpoint, *before* connection-pdo.php, so it has no PDO handle to insert a
 * notification with - and it must not open one. Its whole job is to shed load,
 * so turning each blocked request into an admin notification would let an
 * attacker amplify one cheap HTTP request into a row insert per administrator.
 * A flood would then hit the database harder with the limiter than without it.
 *
 * So the hot path only counts. Each event folds into a small per-kind JSON file
 * keyed by subject (an IP, or an email for unknown-account logins); an ordinary
 * authenticated request later drains the file and writes ONE summarised
 * notification per window. See security_alert_monitor.php.
 *
 * Costs are bounded on purpose:
 *   - one locked read-modify-write of a small file per event, which is the same
 *     order of work the limiter already does for its own counter
 *   - a cap on distinct subjects, past which only a tally is kept, so a
 *     randomised-source flood cannot grow the file without limit
 *
 * Every entry point swallows its own failures. A spool that cannot be written
 * must never turn into a failed request - the alert is a convenience, the rate
 * limit itself is the protection.
 */

/** Distinct subjects held per kind before further ones collapse into a tally. */
const MONITORING_SECURITY_SPOOL_MAX_SUBJECTS = 50;

/** Hard ceiling on a spool file; past this it is reset rather than grown. */
const MONITORING_SECURITY_SPOOL_MAX_BYTES = 262144; // 256 KB

function monitoring_security_spool_directories(): array
{
    $configured = trim((string)(getenv('SECURITY_EVENT_SPOOL_DIR') ?: ''));

    return array_values(array_unique(array_filter([
        $configured !== '' ? $configured : __DIR__ . '/data/security_events',
        rtrim(sys_get_temp_dir(), "\\/") . DIRECTORY_SEPARATOR . 'monitoring_security_events',
    ])));
}

function monitoring_security_spool_path(string $kind): string
{
    $normalizedKind = monitoring_security_spool_normalize_kind($kind);
    $errors = [];

    foreach (monitoring_security_spool_directories() as $directory) {
        if (!is_dir($directory) && !@mkdir($directory, 0775, true) && !is_dir($directory)) {
            $errors[] = 'could not create ' . $directory;
            continue;
        }

        if (!is_writable($directory)) {
            $errors[] = 'not writable: ' . $directory;
            continue;
        }

        return rtrim($directory, "\\/") . DIRECTORY_SEPARATOR . $normalizedKind . '.json';
    }

    throw new RuntimeException('Security event spool directory is unavailable: ' . implode('; ', $errors));
}

function monitoring_security_spool_normalize_kind(string $kind): string
{
    $normalized = strtolower(trim($kind));
    $normalized = preg_replace('/[^a-z0-9_]+/', '_', $normalized) ?? '';
    $normalized = trim($normalized, '_');

    return $normalized !== '' ? substr($normalized, 0, 40) : 'unknown';
}

/**
 * Subjects are truncated and stripped of control characters because they come
 * from request data - a header-supplied IP, or an email typed at the login form.
 */
function monitoring_security_spool_normalize_subject(string $subject): string
{
    $normalized = preg_replace('/[\x00-\x1F\x7F]+/u', '', trim($subject)) ?? '';
    $normalized = trim($normalized);

    return $normalized !== '' ? substr($normalized, 0, 190) : 'unknown';
}

function monitoring_security_spool_empty_state(): array
{
    return [
        'total' => 0,
        'first_at' => 0,
        'last_at' => 0,
        'subjects' => [],
        'overflow_events' => 0,
        'overflow_subjects' => 0,
    ];
}

function monitoring_security_spool_normalize_state($raw): array
{
    $state = monitoring_security_spool_empty_state();
    if (!is_array($raw)) {
        return $state;
    }

    $state['total'] = max(0, (int)($raw['total'] ?? 0));
    $state['first_at'] = max(0, (int)($raw['first_at'] ?? 0));
    $state['last_at'] = max(0, (int)($raw['last_at'] ?? 0));
    $state['overflow_events'] = max(0, (int)($raw['overflow_events'] ?? 0));
    $state['overflow_subjects'] = max(0, (int)($raw['overflow_subjects'] ?? 0));

    $subjects = is_array($raw['subjects'] ?? null) ? $raw['subjects'] : [];
    foreach ($subjects as $subject => $entry) {
        if (!is_array($entry)) {
            continue;
        }

        $key = monitoring_security_spool_normalize_subject((string)$subject);
        $state['subjects'][$key] = [
            'count' => max(0, (int)($entry['count'] ?? 0)),
            'first_at' => max(0, (int)($entry['first_at'] ?? 0)),
            'last_at' => max(0, (int)($entry['last_at'] ?? 0)),
            'label' => monitoring_security_spool_normalize_subject((string)($entry['label'] ?? $key)),
        ];
    }

    return $state;
}

/**
 * Folds one event into the spool. `$label` is what an administrator should read
 * for this subject when the subject itself is a hash or an opaque key.
 */
function monitoring_security_spool_record(string $kind, string $subject, string $label = '', ?int $now = null): void
{
    $handle = null;
    $locked = false;

    try {
        $path = monitoring_security_spool_path($kind);
        $handle = @fopen($path, 'c+');
        if ($handle === false) {
            throw new RuntimeException('Security event spool file could not be opened.');
        }

        if (!flock($handle, LOCK_EX)) {
            throw new RuntimeException('Security event spool file could not be locked.');
        }

        $locked = true;
        rewind($handle);
        $contents = (string)stream_get_contents($handle);
        // A file past the ceiling is treated as absent rather than parsed. The
        // alternative - growing it - is the failure mode this guard exists for.
        $state = strlen($contents) > MONITORING_SECURITY_SPOOL_MAX_BYTES
            ? monitoring_security_spool_empty_state()
            : monitoring_security_spool_normalize_state(json_decode($contents, true));

        $timestamp = $now ?? time();
        $subjectKey = monitoring_security_spool_normalize_subject($subject);
        $subjectLabel = monitoring_security_spool_normalize_subject($label !== '' ? $label : $subject);

        $state['total']++;
        $state['first_at'] = $state['first_at'] > 0 ? min($state['first_at'], $timestamp) : $timestamp;
        $state['last_at'] = max($state['last_at'], $timestamp);

        if (isset($state['subjects'][$subjectKey])) {
            $state['subjects'][$subjectKey]['count']++;
            $state['subjects'][$subjectKey]['last_at'] = $timestamp;
        } elseif (count($state['subjects']) < MONITORING_SECURITY_SPOOL_MAX_SUBJECTS) {
            $state['subjects'][$subjectKey] = [
                'count' => 1,
                'first_at' => $timestamp,
                'last_at' => $timestamp,
                'label' => $subjectLabel,
            ];
        } else {
            // Past the cap the event still counts towards the total; only the
            // per-subject breakdown is dropped.
            $state['overflow_events']++;
            $state['overflow_subjects']++;
        }

        rewind($handle);
        ftruncate($handle, 0);
        fwrite($handle, (string)json_encode($state));
        fflush($handle);
    } catch (Throwable $e) {
        error_log('Security event spool skipped: ' . $e->getMessage());
    } finally {
        if ($handle !== false && $handle !== null) {
            if ($locked) {
                flock($handle, LOCK_UN);
            }
            fclose($handle);
        }
    }
}

/**
 * Returns everything collected since the last drain and empties the spool.
 *
 * Read and reset happen under one lock so two concurrent drains cannot both
 * report the same events.
 */
function monitoring_security_spool_drain(string $kind): array
{
    $handle = null;
    $locked = false;

    try {
        $path = monitoring_security_spool_path($kind);
        if (!is_file($path)) {
            return monitoring_security_spool_empty_state();
        }

        $handle = @fopen($path, 'c+');
        if ($handle === false) {
            throw new RuntimeException('Security event spool file could not be opened.');
        }

        if (!flock($handle, LOCK_EX)) {
            throw new RuntimeException('Security event spool file could not be locked.');
        }

        $locked = true;
        rewind($handle);
        $contents = (string)stream_get_contents($handle);
        $state = strlen($contents) > MONITORING_SECURITY_SPOOL_MAX_BYTES
            ? monitoring_security_spool_empty_state()
            : monitoring_security_spool_normalize_state(json_decode($contents, true));

        rewind($handle);
        ftruncate($handle, 0);
        fflush($handle);

        return $state;
    } catch (Throwable $e) {
        error_log('Security event spool drain skipped: ' . $e->getMessage());
        return monitoring_security_spool_empty_state();
    } finally {
        if ($handle !== false && $handle !== null) {
            if ($locked) {
                flock($handle, LOCK_UN);
            }
            fclose($handle);
        }
    }
}

/**
 * Subjects ordered by event count, heaviest first, for the alert message.
 *
 * @return array<int, array{label: string, count: int}>
 */
function monitoring_security_spool_top_subjects(array $state, int $limit = 3): array
{
    $subjects = is_array($state['subjects'] ?? null) ? $state['subjects'] : [];
    if (!$subjects) {
        return [];
    }

    $ranked = [];
    foreach ($subjects as $key => $entry) {
        $ranked[] = [
            'label' => (string)($entry['label'] ?? $key),
            'count' => max(0, (int)($entry['count'] ?? 0)),
        ];
    }

    usort($ranked, static function (array $a, array $b): int {
        if ($a['count'] === $b['count']) {
            return strcmp($a['label'], $b['label']);
        }

        return $b['count'] <=> $a['count'];
    });

    return array_slice($ranked, 0, max(1, $limit));
}
