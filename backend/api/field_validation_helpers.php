<?php
/**
 * Server-side mirror of src/utils/field_validation.js.
 *
 * The browser rules are a convenience; these are the ones that actually
 * protect the database, so the two files must stay in sync. Each validator
 * returns an empty string when the value is acceptable, or the same
 * human-readable message the UI shows.
 */

if (!function_exists('fv_text')) {
    function fv_text($value): string
    {
        return trim((string)($value ?? ''));
    }
}

if (!function_exists('fv_digits')) {
    function fv_digits($value): string
    {
        return preg_replace('/\D/', '', fv_text($value)) ?? '';
    }
}

if (!function_exists('fv_validate_email')) {
    function fv_validate_email($value, bool $required = false, string $label = 'Email'): string
    {
        $raw = fv_text($value);
        if ($raw === '') {
            return $required ? "$label is required." : '';
        }
        if (mb_strlen($raw) > 254) {
            return "$label is too long.";
        }
        if (!filter_var($raw, FILTER_VALIDATE_EMAIL) || !preg_match('/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/', $raw)) {
            return 'Enter a valid ' . strtolower($label) . ' address (e.g. juan@example.com).';
        }
        return '';
    }
}

if (!function_exists('fv_validate_person_name')) {
    function fv_validate_person_name($value, bool $required = false, string $label = 'Name'): string
    {
        $raw = fv_text($value);
        if ($raw === '') {
            return $required ? "$label is required." : '';
        }
        if (mb_strlen($raw) < 2) {
            return "$label must be at least 2 characters.";
        }
        if (mb_strlen($raw) > 50) {
            return "$label must be 50 characters or fewer.";
        }
        if (!preg_match("/^[\p{L}.'\- ]+$/u", $raw)) {
            return "$label can only contain letters, spaces, hyphens, apostrophes, and periods.";
        }
        if (!preg_match('/\p{L}/u', $raw)) {
            return "$label must contain letters.";
        }
        return '';
    }
}

if (!function_exists('fv_validate_username')) {
    function fv_validate_username($value, bool $required = false, string $label = 'Username'): string
    {
        $raw = fv_text($value);
        if ($raw === '') {
            return $required ? "$label is required." : '';
        }
        if (mb_strlen($raw) < 4) {
            return "$label must be at least 4 characters.";
        }
        if (mb_strlen($raw) > 30) {
            return "$label must be 30 characters or fewer.";
        }
        if (!preg_match('/^[A-Za-z0-9._]+$/', $raw)) {
            return "$label can only contain letters, numbers, dots, and underscores.";
        }
        if (!preg_match('/^[A-Za-z]/', $raw)) {
            return "$label must start with a letter.";
        }
        return '';
    }
}

if (!function_exists('fv_normalize_phone')) {
    function fv_normalize_phone($value): string
    {
        $raw = preg_replace('/[^\d+]/', '', fv_text($value)) ?? '';
        $digits = preg_replace('/\D/', '', $raw) ?? '';

        if (strpos($raw, '+63') === 0 && strlen($digits) === 12) {
            return '0' . substr($digits, 2);
        }
        if (strlen($digits) === 12 && strpos($digits, '63') === 0) {
            return '0' . substr($digits, 2);
        }
        if (strlen($digits) === 10 && strpos($digits, '9') === 0) {
            return '0' . $digits;
        }
        return $digits;
    }
}

if (!function_exists('fv_validate_phone')) {
    function fv_validate_phone($value, bool $required = false, string $label = 'Phone number'): string
    {
        $raw = fv_text($value);
        if ($raw === '') {
            return $required ? "$label is required." : '';
        }
        if (preg_match('/[^\d+()\-\s]/', $raw)) {
            return "$label can only contain digits, spaces, and + ( ) - characters.";
        }

        $normalized = fv_normalize_phone($raw);
        if (preg_match('/^09\d{9}$/', $normalized) || preg_match('/^0[2-8]\d{7,8}$/', $normalized)) {
            return '';
        }
        return 'Enter a valid ' . strtolower($label) . ' (e.g. 09171234567 or +639171234567).';
    }
}

/** Shared shape for the fixed-length government IDs. */
if (!function_exists('fv_validate_government_id')) {
    function fv_validate_government_id(
        $value,
        int $expectedDigits,
        string $label,
        string $example,
        bool $required = false
    ): string {
        $raw = fv_text($value);
        if ($raw === '') {
            return $required ? "$label is required." : '';
        }
        if (preg_match('/[^\d\-\s]/', $raw)) {
            return "$label can only contain digits and hyphens.";
        }

        $digits = fv_digits($raw);
        if (strlen($digits) !== $expectedDigits) {
            return "Enter a valid $label — it must be $expectedDigits digits (e.g. $example).";
        }
        if (preg_match('/^0+$/', $digits)) {
            return "Enter a valid $label.";
        }
        return '';
    }
}

if (!function_exists('fv_validate_sss')) {
    function fv_validate_sss($value, bool $required = false): string
    {
        return fv_validate_government_id($value, 10, 'SSS number', '34-1234567-8', $required);
    }
}

if (!function_exists('fv_validate_pagibig')) {
    function fv_validate_pagibig($value, bool $required = false): string
    {
        return fv_validate_government_id($value, 12, 'Pag-IBIG number', '1234-5678-9012', $required);
    }
}

if (!function_exists('fv_validate_philhealth')) {
    function fv_validate_philhealth($value, bool $required = false): string
    {
        return fv_validate_government_id($value, 12, 'PhilHealth number', '12-345678901-2', $required);
    }
}

if (!function_exists('fv_validate_tin')) {
    function fv_validate_tin($value, bool $required = false, string $label = 'TIN'): string
    {
        $raw = fv_text($value);
        if ($raw === '') {
            return $required ? "$label is required." : '';
        }
        if (preg_match('/[^\d\-\s]/', $raw)) {
            return "$label can only contain digits and hyphens.";
        }

        $digits = fv_digits($raw);
        if (strlen($digits) !== 9 && strlen($digits) !== 12) {
            return "Enter a valid $label — it must be 9 digits, or 12 with the branch code (e.g. 123-456-789-000).";
        }
        if (preg_match('/^0+$/', $digits)) {
            return "Enter a valid $label.";
        }
        return '';
    }
}

if (!function_exists('fv_validate_date_of_birth')) {
    function fv_validate_date_of_birth(
        $value,
        bool $required = false,
        string $label = 'Date of birth',
        int $minAge = 18,
        int $maxAge = 100,
        string $subject = 'This person'
    ): string {
        $raw = fv_text($value);
        if ($raw === '') {
            return $required ? "$label is required." : '';
        }
        if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $raw, $parts)) {
            return 'Enter a valid ' . strtolower($label) . ' (YYYY-MM-DD).';
        }

        [$all, $year, $month, $day] = $parts;
        if (!checkdate((int)$month, (int)$day, (int)$year)) {
            return 'Enter a valid ' . strtolower($label) . ' (YYYY-MM-DD).';
        }

        $birth = new DateTimeImmutable($raw);
        $today = new DateTimeImmutable('today');
        if ($birth > $today) {
            return "$label cannot be in the future.";
        }

        $age = (int)$birth->diff($today)->y;
        if ($age < $minAge) {
            return "$subject must be at least $minAge years old.";
        }
        if ($age > $maxAge) {
            return 'Enter a ' . strtolower($label) . " within the last $maxAge years.";
        }
        return '';
    }
}

if (!function_exists('fv_validate_postal_code')) {
    function fv_validate_postal_code($value, bool $required = false, string $label = 'Postal code'): string
    {
        $raw = fv_text($value);
        if ($raw === '') {
            return $required ? "$label is required." : '';
        }
        if (!preg_match('/^\d{4}$/', $raw)) {
            return 'Enter a valid 4-digit ' . strtolower($label) . ' (e.g. 1000).';
        }
        return '';
    }
}

if (!function_exists('fv_validate_street_address')) {
    function fv_validate_street_address($value, bool $required = false, string $label = 'Street address'): string
    {
        $raw = fv_text($value);
        if ($raw === '') {
            return $required ? "$label is required." : '';
        }
        if (mb_strlen($raw) < 3) {
            return "$label must be at least 3 characters.";
        }
        if (mb_strlen($raw) > 255) {
            return "$label must be 255 characters or fewer.";
        }
        return '';
    }
}

if (!function_exists('fv_validate_trade_name')) {
    function fv_validate_trade_name($value, bool $required = false, string $label = 'Trade name'): string
    {
        $raw = fv_text($value);
        if ($raw === '') {
            return $required ? "$label is required." : '';
        }
        if (mb_strlen($raw) < 2) {
            return "$label must be at least 2 characters.";
        }
        if (mb_strlen($raw) > 150) {
            return "$label must be 150 characters or fewer.";
        }
        if (!preg_match("/^[\p{L}\p{N}.,'&()\-+\/ ]+$/u", $raw)) {
            return "$label contains characters that are not allowed.";
        }
        return '';
    }
}

/**
 * Runs a list of validators and returns the first message, or '' when all pass.
 * Each entry is [field => message] so callers can also surface the field name.
 *
 * @param array<string,string> $results field => message (empty when valid)
 * @return array{field:string,message:string}|null
 */
if (!function_exists('fv_first_error')) {
    function fv_first_error(array $results): ?array
    {
        foreach ($results as $field => $message) {
            if (is_string($message) && $message !== '') {
                return ['field' => (string)$field, 'message' => $message];
            }
        }
        return null;
    }
}
