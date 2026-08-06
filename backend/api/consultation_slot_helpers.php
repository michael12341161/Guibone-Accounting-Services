<?php
// Shared helpers for the consultation time-slot settings: the times clients can
// book, plus the times an admin marked unavailable. Both live in one JSON blob
// stored under the `consultation_slot_settings` key in `settings`.

if (!defined('MONITORING_CONSULTATION_SLOT_SETTING_KEY')) {
    define('MONITORING_CONSULTATION_SLOT_SETTING_KEY', 'consultation_slot_settings');
}
if (!defined('MONITORING_CONSULTATION_SLOT_LIMIT')) {
    define('MONITORING_CONSULTATION_SLOT_LIMIT', 500);
}
if (!defined('MONITORING_CONSULTATION_BLOCKED_LIMIT')) {
    define('MONITORING_CONSULTATION_BLOCKED_LIMIT', 2000);
}
// An unavailable entry carries this instead of a calendar date when the admin
// blocked the time on every date.
if (!defined('MONITORING_CONSULTATION_BLOCK_ALL_DATES')) {
    define('MONITORING_CONSULTATION_BLOCK_ALL_DATES', '*');
}

if (!function_exists('monitoring_normalize_consultation_time')) {
    function monitoring_normalize_consultation_time($value): string {
        $raw = trim((string)$value);
        if ($raw === '') {
            return '';
        }

        if (preg_match('/^\d{2}:\d{2}:\d{2}$/', $raw)) {
            $raw = substr($raw, 0, 5);
        }

        if (!preg_match('/^(\d{2}):(\d{2})$/', $raw, $parts)) {
            return '';
        }

        return ((int)$parts[1] <= 23 && (int)$parts[2] <= 59) ? $raw : '';
    }
}

if (!function_exists('monitoring_normalize_consultation_block_date')) {
    function monitoring_normalize_consultation_block_date($value): string {
        $raw = trim((string)$value);
        if ($raw === '') {
            return '';
        }

        if ($raw === MONITORING_CONSULTATION_BLOCK_ALL_DATES || strtolower($raw) === 'all') {
            return MONITORING_CONSULTATION_BLOCK_ALL_DATES;
        }

        if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $raw, $parts)) {
            return '';
        }

        return checkdate((int)$parts[2], (int)$parts[3], (int)$parts[1]) ? $raw : '';
    }
}

if (!function_exists('monitoring_normalize_consultation_slots')) {
    function monitoring_normalize_consultation_slots($value): array {
        $source = is_array($value) ? $value : [];
        $normalized = [];
        $seen = [];

        foreach ($source as $slot) {
            if (is_string($slot) || is_numeric($slot)) {
                $time = monitoring_normalize_consultation_time($slot);
            } elseif (is_array($slot)) {
                $time = monitoring_normalize_consultation_time($slot['time'] ?? $slot['Time'] ?? $slot['value'] ?? '');
            } else {
                $time = '';
            }

            if ($time === '' || isset($seen[$time])) {
                continue;
            }

            $seen[$time] = true;
            $normalized[] = ['time' => $time];
        }

        usort($normalized, static function (array $left, array $right): int {
            return strcmp($left['time'], $right['time']);
        });

        return $normalized;
    }
}

if (!function_exists('monitoring_normalize_consultation_blocked_slots')) {
    function monitoring_normalize_consultation_blocked_slots($value): array {
        $source = is_array($value) ? $value : [];
        $normalized = [];
        $seen = [];

        foreach ($source as $entry) {
            if (is_string($entry) || is_numeric($entry)) {
                // A bare time means the admin blocked it on every date.
                $date = MONITORING_CONSULTATION_BLOCK_ALL_DATES;
                $time = monitoring_normalize_consultation_time($entry);
            } elseif (is_array($entry)) {
                $date = monitoring_normalize_consultation_block_date(
                    $entry['date'] ?? $entry['Date'] ?? MONITORING_CONSULTATION_BLOCK_ALL_DATES
                );
                $time = monitoring_normalize_consultation_time($entry['time'] ?? $entry['Time'] ?? $entry['value'] ?? '');
            } else {
                $date = '';
                $time = '';
            }

            if ($date === '' || $time === '') {
                continue;
            }

            $key = $date . '|' . $time;
            if (isset($seen[$key])) {
                continue;
            }

            $seen[$key] = true;
            $normalized[] = ['date' => $date, 'time' => $time];
        }

        usort($normalized, static function (array $left, array $right): int {
            $dateOrder = strcmp($left['date'], $right['date']);
            return $dateOrder !== 0 ? $dateOrder : strcmp($left['time'], $right['time']);
        });

        return $normalized;
    }
}

if (!function_exists('monitoring_prune_past_consultation_blocks')) {
    // Date-specific blocks are useless once the date has passed, so drop them
    // instead of letting the settings blob grow forever.
    function monitoring_prune_past_consultation_blocks(array $blocked, ?string $today = null): array {
        $cutoff = monitoring_normalize_consultation_block_date($today ?? date('Y-m-d'));
        if ($cutoff === '' || $cutoff === MONITORING_CONSULTATION_BLOCK_ALL_DATES) {
            return $blocked;
        }

        $kept = array_filter($blocked, static function ($entry) use ($cutoff): bool {
            $date = is_array($entry) ? (string)($entry['date'] ?? '') : '';
            if ($date === '') {
                return false;
            }

            return $date === MONITORING_CONSULTATION_BLOCK_ALL_DATES || strcmp($date, $cutoff) >= 0;
        });

        return array_values($kept);
    }
}

if (!function_exists('monitoring_ensure_consultation_settings_table')) {
    function monitoring_ensure_consultation_settings_table(PDO $conn): void {
        monitoring_require_schema_columns(
            $conn,
            'settings',
            ['Settings_ID', 'setting_key', 'setting_value'],
            'consultation slot settings'
        );
    }
}

if (!function_exists('monitoring_load_consultation_slot_settings')) {
    function monitoring_load_consultation_slot_settings(PDO $conn): array {
        monitoring_ensure_consultation_settings_table($conn);

        $stmt = $conn->prepare(
            'SELECT setting_value
             FROM settings
             WHERE setting_key = :setting_key
             LIMIT 1'
        );
        $stmt->execute([':setting_key' => MONITORING_CONSULTATION_SLOT_SETTING_KEY]);
        $rawValue = $stmt->fetchColumn();

        if ($rawValue === false || $rawValue === null || trim((string)$rawValue) === '') {
            return ['slots' => [], 'blocked' => []];
        }

        $decoded = json_decode((string)$rawValue, true);
        if (!is_array($decoded)) {
            return ['slots' => [], 'blocked' => []];
        }

        if (isset($decoded['slots']) && is_array($decoded['slots'])) {
            $slots = monitoring_normalize_consultation_slots($decoded['slots']);

            return [
                'slots' => $slots,
                'blocked' => monitoring_normalize_consultation_blocked_slots($decoded['blocked'] ?? []),
                'archived' => monitoring_separate_archived_consultation_slots(
                    monitoring_normalize_consultation_slots($decoded['archived'] ?? []),
                    $slots
                ),
            ];
        }

        // Rows written before unavailable times existed hold a bare slot list.
        return [
            'slots' => monitoring_normalize_consultation_slots($decoded),
            'blocked' => [],
            'archived' => [],
        ];
    }
}

if (!function_exists('monitoring_separate_archived_consultation_slots')) {
    // A time is either offered to clients or archived, never both.
    function monitoring_separate_archived_consultation_slots(array $archived, array $slots): array {
        $liveTimes = [];
        foreach ($slots as $slot) {
            $liveTimes[(string)($slot['time'] ?? '')] = true;
        }

        $kept = array_filter($archived, static function ($entry) use ($liveTimes): bool {
            $time = is_array($entry) ? (string)($entry['time'] ?? '') : '';
            return $time !== '' && !isset($liveTimes[$time]);
        });

        return array_values($kept);
    }
}

if (!function_exists('monitoring_save_consultation_slot_settings')) {
    function monitoring_save_consultation_slot_settings(
        PDO $conn,
        array $slots,
        array $blocked,
        array $archived = []
    ): array {
        monitoring_ensure_consultation_settings_table($conn);

        $payload = [
            'slots' => $slots,
            'blocked' => $blocked,
            'archived' => monitoring_separate_archived_consultation_slots($archived, $slots),
        ];

        $statement = $conn->prepare(
            'INSERT INTO settings (setting_key, setting_value)
             VALUES (:setting_key, :setting_value)
             ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)'
        );
        $statement->execute([
            ':setting_key' => MONITORING_CONSULTATION_SLOT_SETTING_KEY,
            ':setting_value' => json_encode($payload, JSON_UNESCAPED_SLASHES),
        ]);

        return $payload;
    }
}

if (!function_exists('monitoring_consultation_slot_is_blocked')) {
    function monitoring_consultation_slot_is_blocked(PDO $conn, $dateValue, $timeValue): bool {
        $time = monitoring_normalize_consultation_time($timeValue);
        $date = monitoring_normalize_consultation_block_date($dateValue);
        if ($time === '' || $date === '' || $date === MONITORING_CONSULTATION_BLOCK_ALL_DATES) {
            return false;
        }

        try {
            $settings = monitoring_load_consultation_slot_settings($conn);
        } catch (Throwable $e) {
            // Never reject a booking just because the settings row is unreadable.
            error_log('consultation blocked slot check failed: ' . $e->getMessage());
            return false;
        }

        foreach ($settings['blocked'] as $entry) {
            if (($entry['time'] ?? '') !== $time) {
                continue;
            }

            $entryDate = (string)($entry['date'] ?? '');
            if ($entryDate === MONITORING_CONSULTATION_BLOCK_ALL_DATES || $entryDate === $date) {
                return true;
            }
        }

        return false;
    }
}

if (!function_exists('monitoring_consultation_blocked_slot_message')) {
    function monitoring_consultation_blocked_slot_message(): string {
        return 'That consultation time is marked unavailable. Please choose another time slot.';
    }
}
