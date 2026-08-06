<?php
// Name and identifier normalizers shared by the user and client endpoints.
//
// These were byte-identical copies in up to three endpoints each. They are
// moved here verbatim - no behaviour was changed - so a fix to name parsing
// or account-number handling lands in one place instead of three.

function buildPersonName($first, $middle, $last): string {
    $parts = [];
    foreach ([$first, $middle, $last] as $part) {
        $value = trim((string)($part ?? ''));
        if ($value !== '') {
            $parts[] = $value;
        }
    }
    return trim(implode(' ', $parts));
}

function inferNamesFromUsername(string $username): array {
    $parts = preg_split('/[\s._-]+/', trim($username)) ?: [];
    $parts = array_values(array_filter(array_map('trim', $parts), function ($value) {
        return $value !== '';
    }));

    if (empty($parts)) {
        return ['', '', ''];
    }

    $first = ucfirst(strtolower($parts[0]));
    $middle = '';
    $last = ucfirst(strtolower($parts[count($parts) - 1]));

    if (count($parts) === 1) {
        $last = $first;
    } elseif (count($parts) > 2) {
        $middle = ucfirst(strtolower(implode(' ', array_slice($parts, 1, -1))));
    }

    return [$first, $middle, $last];
}

function normalizeOptionalString($value): ?string {
    $raw = trim((string)($value ?? ''));
    return $raw !== '' ? $raw : null;
}

function normalizeAccountNumber($value): ?string {
    $raw = trim((string)($value ?? ''));
    return $raw !== '' ? $raw : null;
}

function extractGovernmentAccountNumbers(array $employeeDetails): array {
    $mapping = [
        1 => normalizeAccountNumber($employeeDetails['sss_account_number'] ?? null),
        2 => normalizeAccountNumber($employeeDetails['pagibig_account_number'] ?? null),
        3 => normalizeAccountNumber($employeeDetails['philhealth_account_number'] ?? null),
    ];

    $result = [];
    foreach ($mapping as $typeId => $accountNumber) {
        if ($accountNumber !== null) {
            $result[(int)$typeId] = $accountNumber;
        }
    }
    return $result;
}

function userDisplayNameSql(string $alias): string {
    return "NULLIF(TRIM(CONCAT_WS(' ', NULLIF(TRIM({$alias}.first_name), ''), NULLIF(TRIM({$alias}.middle_name), ''), NULLIF(TRIM({$alias}.last_name), ''))), '')";
}
