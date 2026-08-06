<?php
require_once __DIR__ . '/../rate_limit.php';
monitoring_enforce_rate_limit();

require_once __DIR__ . '/connection-pdo.php';
// The resolution rules live apart from the connection so they can be tested;
// requiring them here keeps every existing caller seeing one combined API.
require_once __DIR__ . '/module_permission_resolver.php';

if (!function_exists('monitoring_module_permissions_ensure_store')) {
    function monitoring_module_permissions_ensure_store(PDO $conn): void
    {
        static $checked = false;
        if ($checked) {
            return;
        }

        monitoring_require_schema_columns(
            $conn,
            'permissions',
            ['permission_id', 'module_key', 'action_key', 'permission_name', 'User_ID'],
            'module permissions'
        );
        monitoring_require_schema_columns(
            $conn,
            'role_permissions',
            ['role_permissions_ID', 'Role_id', 'permission_id', 'is_allowed'],
            'module permissions'
        );

        $checked = true;
    }
}

if (!function_exists('monitoring_module_permission_catalog_rows')) {
    function monitoring_module_permission_catalog_rows(PDO $conn): array
    {
        monitoring_module_permissions_ensure_store($conn);

        $stmt = $conn->query(
            'SELECT permission_id, module_key, action_key, permission_name
             FROM permissions
             ORDER BY permission_id ASC'
        );

        $rows = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
            $permissionId = (int)($row['permission_id'] ?? 0);
            $moduleKey = trim((string)($row['module_key'] ?? ''));
            $actionKey = trim((string)($row['action_key'] ?? ''));
            $permissionName = trim((string)($row['permission_name'] ?? ''));

            if ($moduleKey === '' && $permissionName !== '') {
                [$moduleKey, $actionKey] = monitoring_module_permission_parse_name($permissionName);
            }
            if ($moduleKey === '') {
                continue;
            }

            $rows[] = [
                'permission_id' => $permissionId,
                'module_key' => $moduleKey,
                'action_key' => $actionKey,
                'permission_name' => $permissionName !== ''
                    ? $permissionName
                    : monitoring_module_permission_build_name($moduleKey, $actionKey),
            ];
        }

        return $rows;
    }
}

if (!function_exists('monitoring_module_permission_reference_catalog')) {
    function monitoring_module_permission_reference_catalog(PDO $conn): array
    {
        $catalog = [];

        foreach (monitoring_module_permission_catalog_rows($conn) as $row) {
            $moduleKey = $row['module_key'];
            $actionKey = $row['action_key'];

            if (!isset($catalog[$moduleKey]) || !is_array($catalog[$moduleKey])) {
                $catalog[$moduleKey] = monitoring_module_permission_empty_role_map($conn);
            }

            if ($actionKey === '') {
                continue;
            }

            if (!isset($catalog[$moduleKey]['actions']) || !is_array($catalog[$moduleKey]['actions'])) {
                $catalog[$moduleKey]['actions'] = [];
            }

            if (!isset($catalog[$moduleKey]['actions'][$actionKey]) || !is_array($catalog[$moduleKey]['actions'][$actionKey])) {
                $catalog[$moduleKey]['actions'][$actionKey] = monitoring_module_permission_empty_role_map($conn);
            }
        }

        return $catalog;
    }
}

if (!function_exists('monitoring_module_permissions_load')) {
    function monitoring_module_permissions_load(PDO $conn): array
    {
        monitoring_module_permissions_ensure_store($conn);

        $permissions = monitoring_module_permission_reference_catalog($conn);
        $roleKeyMap = monitoring_module_permission_role_key_map($conn);
        $stmt = $conn->query(
            'SELECT p.permission_id,
                    p.module_key,
                    p.action_key,
                    p.permission_name,
                    rp.Role_id,
                    rp.is_allowed
             FROM permissions p
             LEFT JOIN role_permissions rp ON rp.permission_id = p.permission_id
             ORDER BY p.permission_id ASC, rp.Role_id ASC'
        );

        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
            $moduleKey = trim((string)($row['module_key'] ?? ''));
            $actionKey = trim((string)($row['action_key'] ?? ''));
            $permissionName = trim((string)($row['permission_name'] ?? ''));
            if ($moduleKey === '' && $permissionName !== '') {
                [$moduleKey, $actionKey] = monitoring_module_permission_parse_name($permissionName);
            }

            if ($moduleKey === '' || !isset($permissions[$moduleKey])) {
                continue;
            }

            $roleId = (int)($row['Role_id'] ?? 0);
            $roleKey = $roleKeyMap[$roleId] ?? null;
            if ($roleKey === null) {
                continue;
            }

            $isAllowed = !empty($row['is_allowed']);
            if ($actionKey !== '' && isset($permissions[$moduleKey]['actions'][$actionKey])) {
                $permissions[$moduleKey]['actions'][$actionKey][$roleKey] = $isAllowed;
                continue;
            }

            $permissions[$moduleKey][$roleKey] = $isAllowed;
        }

        return monitoring_module_permission_normalize($permissions, $permissions, $conn);
    }
}

if (!function_exists('monitoring_module_permissions_ensure_catalog_entries')) {
    function monitoring_module_permissions_ensure_catalog_entries(PDO $conn, array $permissions): void
    {
        $existingRows = monitoring_module_permission_catalog_rows($conn);
        $existingKeys = [];
        foreach ($existingRows as $row) {
            $existingKeys[$row['module_key'] . "\0" . $row['action_key']] = true;
        }

        $insertStmt = $conn->prepare(
            'INSERT INTO permissions (module_key, action_key, permission_name)
             VALUES (:module_key, :action_key, :permission_name)'
        );

        foreach ($permissions as $moduleKey => $modulePermissions) {
            if (!is_array($modulePermissions)) {
                continue;
            }

            $normalizedModuleKey = trim((string)$moduleKey);
            if ($normalizedModuleKey === '') {
                continue;
            }

            $compositeKey = $normalizedModuleKey . "\0" . '';
            if (!isset($existingKeys[$compositeKey])) {
                $insertStmt->execute([
                    ':module_key' => $normalizedModuleKey,
                    ':action_key' => '',
                    ':permission_name' => monitoring_module_permission_build_name($normalizedModuleKey, ''),
                ]);
                $existingKeys[$compositeKey] = true;
            }

            $actions = $modulePermissions['actions'] ?? [];
            if (!is_array($actions)) {
                continue;
            }

            foreach ($actions as $actionKey => $actionPermissions) {
                $normalizedActionKey = trim((string)$actionKey);
                if ($normalizedActionKey === '') {
                    continue;
                }

                $compositeKey = $normalizedModuleKey . "\0" . $normalizedActionKey;
                if (!isset($existingKeys[$compositeKey])) {
                    $insertStmt->execute([
                        ':module_key' => $normalizedModuleKey,
                        ':action_key' => $normalizedActionKey,
                        ':permission_name' => monitoring_module_permission_build_name($normalizedModuleKey, $normalizedActionKey),
                    ]);
                    $existingKeys[$compositeKey] = true;
                }
            }
        }
    }
}

if (!function_exists('monitoring_module_permissions_save')) {
    function monitoring_module_permissions_save(PDO $conn, array $permissions, ?int $modifiedByUserId = null): array
    {
        monitoring_module_permissions_ensure_store($conn);
        monitoring_module_permissions_ensure_catalog_entries($conn, $permissions);

        $reference = monitoring_module_permissions_load($conn);
        $normalized = monitoring_module_permission_normalize($permissions, $reference, $conn);
        $modifiedByUserId = monitoring_module_permission_normalize_user_id($modifiedByUserId);

        $catalogRows = monitoring_module_permission_catalog_rows($conn);
        $existingRolePermissions = [];
        $rolePermissionQuery = $conn->query(
            'SELECT role_permissions_ID, Role_id, permission_id, is_allowed
             FROM role_permissions'
        );
        foreach ($rolePermissionQuery->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
            $existingRolePermissions[(int)($row['Role_id'] ?? 0) . ':' . (int)($row['permission_id'] ?? 0)] = [
                'role_permissions_id' => (int)($row['role_permissions_ID'] ?? 0),
                'is_allowed' => !empty($row['is_allowed']),
            ];
        }

        $updateRolePermission = $conn->prepare(
            'UPDATE role_permissions
             SET is_allowed = :is_allowed
             WHERE role_permissions_ID = :role_permissions_id'
        );
        $insertRolePermission = $conn->prepare(
            'INSERT INTO role_permissions (Role_id, permission_id, is_allowed)
             VALUES (:role_id, :permission_id, :is_allowed)'
        );
        $updatePermissionModifier = $conn->prepare(
            'UPDATE permissions
             SET User_ID = :user_id
             WHERE permission_id = :permission_id'
        );

        $conn->beginTransaction();
        try {
            $touchedPermissionIds = [];

            foreach ($catalogRows as $row) {
                $moduleKey = $row['module_key'];
                $actionKey = $row['action_key'];
                $permissionId = (int)$row['permission_id'];
                if ($permissionId <= 0 || !isset($normalized[$moduleKey])) {
                    continue;
                }

                $valueSource = $actionKey === ''
                    ? $normalized[$moduleKey]
                    : ($normalized[$moduleKey]['actions'][$actionKey] ?? monitoring_module_permission_empty_role_map($conn));

                foreach (monitoring_module_permission_role_id_map($conn) as $roleKey => $roleId) {
                    $compositeKey = (int)$roleId . ':' . $permissionId;
                    $isAllowed = !empty($valueSource[$roleKey]);
                    $existingRow = $existingRolePermissions[$compositeKey] ?? null;

                    if ($existingRow !== null) {
                        if ((bool)$existingRow['is_allowed'] === $isAllowed) {
                            continue;
                        }

                        $updateRolePermission->execute([
                            ':is_allowed' => $isAllowed ? 1 : 0,
                            ':role_permissions_id' => (int)$existingRow['role_permissions_id'],
                        ]);
                        $touchedPermissionIds[$permissionId] = true;
                        continue;
                    }

                    $insertRolePermission->execute([
                        ':role_id' => (int)$roleId,
                        ':permission_id' => $permissionId,
                        ':is_allowed' => $isAllowed ? 1 : 0,
                    ]);
                    $touchedPermissionIds[$permissionId] = true;
                }
            }

            if ($modifiedByUserId !== null) {
                foreach (array_keys($touchedPermissionIds) as $permissionId) {
                    $updatePermissionModifier->execute([
                        ':user_id' => $modifiedByUserId,
                        ':permission_id' => (int)$permissionId,
                    ]);
                }
            }

            $conn->commit();
        } catch (Throwable $e) {
            if ($conn->inTransaction()) {
                $conn->rollBack();
            }
            throw $e;
        }

        return monitoring_module_permissions_load($conn);
    }
}

if (!function_exists('monitoring_module_permissions_is_role_allowed')) {
    function monitoring_module_permissions_is_role_allowed(PDO $conn, string $moduleKey, ?string $actionKey, int $roleId): bool
    {
        $permissions = monitoring_module_permissions_load($conn);
        $normalizedModuleKey = trim($moduleKey);
        $normalizedActionKey = trim((string)$actionKey);
        $roleKey = monitoring_module_permission_role_key_for_id($roleId);

        if ($normalizedModuleKey === '' || $roleKey === null) {
            return false;
        }
        if (!isset($permissions[$normalizedModuleKey]) || !is_array($permissions[$normalizedModuleKey])) {
            return false;
        }

        if ($normalizedActionKey !== '') {
            return !empty($permissions[$normalizedModuleKey]['actions'][$normalizedActionKey][$roleKey]);
        }

        return !empty($permissions[$normalizedModuleKey][$roleKey]);
    }
}
