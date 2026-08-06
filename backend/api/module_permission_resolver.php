<?php

/**
 * Module permission resolution - the RBAC rules, with no connection attached.
 *
 * These functions were the first half of module_permission_store.php, which
 * cannot be loaded into a test process: it requires connection-pdo.php, and that
 * opens a live MySQL connection at file scope. So the backend authorization core
 * - the code that decides what each role may actually do - was the one part of
 * the system with no tests, purely because of where it sat.
 *
 * Nothing here needs a connection. Every function either is pure or takes an
 * optional PDO it uses only to enumerate custom roles, falling back to the four
 * built-ins when none is given. Splitting them out changes no behaviour: the
 * store still requires this file, so every existing caller sees exactly the same
 * set of functions it always did.
 *
 * The DB-bound half - catalogue reads, the load/save transaction, the seeding of
 * missing rows - stays in module_permission_store.php.
 */
if (!function_exists('monitoring_module_permission_builtin_role_key_map')) {
    function monitoring_module_permission_builtin_role_key_map(): array
    {
        return [
            (int)(defined('MONITORING_ROLE_ADMIN') ? MONITORING_ROLE_ADMIN : 1) => 'admin',
            (int)(defined('MONITORING_ROLE_SECRETARY') ? MONITORING_ROLE_SECRETARY : 2) => 'secretary',
            (int)(defined('MONITORING_ROLE_ACCOUNTANT') ? MONITORING_ROLE_ACCOUNTANT : 3) => 'accountant',
            (int)(defined('MONITORING_ROLE_CLIENT') ? MONITORING_ROLE_CLIENT : 4) => 'client',
        ];
    }
}

if (!function_exists('monitoring_module_permission_role_key_for_id')) {
    function monitoring_module_permission_role_key_for_id(int $roleId): ?string
    {
        if ($roleId <= 0) {
            return null;
        }

        $builtinMap = monitoring_module_permission_builtin_role_key_map();
        if (isset($builtinMap[$roleId])) {
            return $builtinMap[$roleId];
        }

        return 'role_' . $roleId;
    }
}

if (!function_exists('monitoring_module_permission_select_role_ids')) {
    function monitoring_module_permission_select_role_ids(?PDO $conn = null): array
    {
        $roleIds = [];

        if ($conn instanceof PDO) {
            // Always defined in production - module_permission_store.php requires
            // connection-pdo.php before this file. The guard is what lets the role
            // lookup run against a test connection, where that bootstrap is absent;
            // without it the only reachable branch here is the built-in fallback.
            if (function_exists('monitoring_require_schema_columns')) {
                monitoring_require_schema_columns($conn, 'role', ['Role_id'], 'role');
            }

            $stmt = $conn->query(
                'SELECT Role_id
                 FROM role
                 WHERE Role_id IS NOT NULL
                 ORDER BY Role_id ASC'
            );

            foreach ($stmt->fetchAll(PDO::FETCH_COLUMN) ?: [] as $value) {
                $roleId = (int)$value;
                if ($roleId > 0) {
                    $roleIds[$roleId] = true;
                }
            }
        }

        foreach (array_keys(monitoring_module_permission_builtin_role_key_map()) as $builtinRoleId) {
            $roleIds[(int)$builtinRoleId] = true;
        }

        $normalizedRoleIds = array_map('intval', array_keys($roleIds));
        sort($normalizedRoleIds, SORT_NUMERIC);

        return $normalizedRoleIds;
    }
}

if (!function_exists('monitoring_module_permission_role_key_map')) {
    function monitoring_module_permission_role_key_map(?PDO $conn = null): array
    {
        $map = [];
        foreach (monitoring_module_permission_select_role_ids($conn) as $roleId) {
            $roleKey = monitoring_module_permission_role_key_for_id((int)$roleId);
            if ($roleKey === null || $roleKey === '') {
                continue;
            }

            $map[(int)$roleId] = $roleKey;
        }

        return $map;
    }
}

if (!function_exists('monitoring_module_permission_role_id_map')) {
    function monitoring_module_permission_role_id_map(?PDO $conn = null): array
    {
        $map = [];
        foreach (monitoring_module_permission_role_key_map($conn) as $roleId => $roleKey) {
            $map[$roleKey] = (int)$roleId;
        }

        return $map;
    }
}

if (!function_exists('monitoring_module_permission_independent_modules')) {
    function monitoring_module_permission_independent_modules(): array
    {
        return [
            'certificate' => true,
            'edit-certificate' => true,
        ];
    }
}

if (!function_exists('monitoring_module_permission_uses_independent_access')) {
    function monitoring_module_permission_uses_independent_access(string $moduleKey): bool
    {
        return isset(monitoring_module_permission_independent_modules()[trim($moduleKey)]);
    }
}

if (!function_exists('monitoring_module_permission_empty_role_map')) {
    function monitoring_module_permission_empty_role_map(?PDO $conn = null, ?array $roleKeys = null): array
    {
        $resolvedRoleKeys = [];

        if (is_array($roleKeys)) {
            foreach ($roleKeys as $roleKey) {
                $normalizedRoleKey = trim((string)$roleKey);
                if ($normalizedRoleKey !== '') {
                    $resolvedRoleKeys[$normalizedRoleKey] = true;
                }
            }
        }

        if (empty($resolvedRoleKeys)) {
            foreach (array_keys(monitoring_module_permission_role_id_map($conn)) as $roleKey) {
                $resolvedRoleKeys[$roleKey] = true;
            }
        }

        $map = [];
        foreach (array_keys($resolvedRoleKeys) as $roleKey) {
            $map[$roleKey] = false;
        }

        return $map;
    }
}

if (!function_exists('monitoring_module_permission_role_defaults')) {
    function monitoring_module_permission_role_defaults(array $definition, ?PDO $conn = null, ?array $roleKeys = null): array
    {
        $defaults = monitoring_module_permission_empty_role_map($conn, $roleKeys);

        foreach (array_keys($defaults) as $roleKey) {
            $defaults[$roleKey] = (bool)($definition[$roleKey] ?? false);
        }

        return $defaults;
    }
}

if (!function_exists('monitoring_module_permission_known_role_keys')) {
    function monitoring_module_permission_known_role_keys(array $permissions, ?PDO $conn = null): array
    {
        $roleKeys = monitoring_module_permission_empty_role_map($conn);

        foreach ($permissions as $modulePermissions) {
            if (!is_array($modulePermissions)) {
                continue;
            }

            foreach ($modulePermissions as $key => $value) {
                $normalizedKey = trim((string)$key);
                if ($normalizedKey !== '' && $normalizedKey !== 'actions') {
                    $roleKeys[$normalizedKey] = true;
                }
            }

            $actions = $modulePermissions['actions'] ?? [];
            if (!is_array($actions)) {
                continue;
            }

            foreach ($actions as $actionPermissions) {
                if (!is_array($actionPermissions)) {
                    continue;
                }

                foreach ($actionPermissions as $key => $value) {
                    $normalizedKey = trim((string)$key);
                    if ($normalizedKey !== '' && $normalizedKey !== 'actions') {
                        $roleKeys[$normalizedKey] = true;
                    }
                }
            }
        }

        return array_values(array_keys($roleKeys));
    }
}

if (!function_exists('monitoring_module_permission_normalize_user_id')) {
    function monitoring_module_permission_normalize_user_id($userId): ?int
    {
        $normalized = (int)($userId ?? 0);
        return $normalized > 0 ? $normalized : null;
    }
}

if (!function_exists('monitoring_module_permission_normalize_bool')) {
    function monitoring_module_permission_normalize_bool($value, bool $default = false): bool
    {
        if (is_bool($value)) {
            return $value;
        }
        if (is_int($value)) {
            return $value !== 0;
        }
        if (is_float($value)) {
            return ((int)$value) !== 0;
        }

        $normalized = strtolower(trim((string)($value ?? '')));
        if ($normalized === '') {
            return $default;
        }
        if (in_array($normalized, ['1', 'true', 'yes', 'on'], true)) {
            return true;
        }
        if (in_array($normalized, ['0', 'false', 'no', 'off'], true)) {
            return false;
        }

        return $default;
    }
}

if (!function_exists('monitoring_module_permission_build_name')) {
    function monitoring_module_permission_build_name(string $moduleKey, string $actionKey = ''): string
    {
        $normalizedModuleKey = trim($moduleKey);
        $normalizedActionKey = trim($actionKey);

        return $normalizedActionKey === ''
            ? $normalizedModuleKey
            : $normalizedModuleKey . '.' . $normalizedActionKey;
    }
}

if (!function_exists('monitoring_module_permission_parse_name')) {
    function monitoring_module_permission_parse_name(string $permissionName): array
    {
        $normalized = trim($permissionName);
        if ($normalized === '') {
            return ['', ''];
        }

        $segments = explode('.', $normalized, 2);
        return [
            trim((string)($segments[0] ?? '')),
            trim((string)($segments[1] ?? '')),
        ];
    }
}

if (!function_exists('monitoring_module_permission_normalize_against_reference')) {
    function monitoring_module_permission_normalize_against_reference(array $permissions, array $reference, ?PDO $conn = null): array
    {
        $normalized = [];
        $roleKeys = monitoring_module_permission_known_role_keys($reference, $conn);

        foreach ($reference as $moduleKey => $moduleDefinition) {
            $featurePermissions = isset($permissions[$moduleKey]) && is_array($permissions[$moduleKey])
                ? $permissions[$moduleKey]
                : [];
            $defaultFeaturePermissions = monitoring_module_permission_role_defaults($moduleDefinition, $conn, $roleKeys);
            $normalized[$moduleKey] = monitoring_module_permission_empty_role_map($conn, $roleKeys);

            foreach ($roleKeys as $roleKey) {
                $normalized[$moduleKey][$roleKey] = monitoring_module_permission_normalize_bool(
                    $featurePermissions[$roleKey] ?? null,
                    (bool)($defaultFeaturePermissions[$roleKey] ?? false)
                );
            }

            if (!isset($moduleDefinition['actions']) || !is_array($moduleDefinition['actions'])) {
                continue;
            }

            $normalized[$moduleKey]['actions'] = [];
            $featureActions = isset($featurePermissions['actions']) && is_array($featurePermissions['actions'])
                ? $featurePermissions['actions']
                : [];
            $hasStoredActions = count($featureActions) > 0;

            foreach ($moduleDefinition['actions'] as $actionKey => $actionDefinition) {
                $actionPermissions = isset($featureActions[$actionKey]) && is_array($featureActions[$actionKey])
                    ? $featureActions[$actionKey]
                    : (($moduleKey === 'tasks' && isset($featureActions['show-actions']) && is_array($featureActions['show-actions']))
                        ? $featureActions['show-actions']
                        : (!$hasStoredActions ? $featurePermissions : []));
                $defaultActionPermissions = monitoring_module_permission_role_defaults($actionDefinition, $conn, $roleKeys);
                $normalized[$moduleKey]['actions'][$actionKey] = monitoring_module_permission_empty_role_map($conn, $roleKeys);

                foreach ($roleKeys as $roleKey) {
                    $normalized[$moduleKey]['actions'][$actionKey][$roleKey] = monitoring_module_permission_normalize_bool(
                        $actionPermissions[$roleKey] ?? null,
                        (bool)($defaultActionPermissions[$roleKey] ?? false)
                    );
                }
            }

            if (monitoring_module_permission_uses_independent_access($moduleKey)) {
                continue;
            }

            foreach ($roleKeys as $roleKey) {
                $normalized[$moduleKey][$roleKey] = false;
            }

            foreach ($normalized[$moduleKey]['actions'] as $actionPermissions) {
                foreach ($roleKeys as $roleKey) {
                    if (!empty($actionPermissions[$roleKey])) {
                        $normalized[$moduleKey][$roleKey] = true;
                    }
                }
            }
        }

        return $normalized;
    }
}

if (!function_exists('monitoring_module_permission_normalize')) {
    function monitoring_module_permission_normalize(array $permissions, array $reference, ?PDO $conn = null): array
    {
        return monitoring_module_permission_normalize_against_reference($permissions, $reference, $conn);
    }
}
