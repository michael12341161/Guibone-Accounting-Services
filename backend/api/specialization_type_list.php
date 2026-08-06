<?php
require_once __DIR__ . '/../rate_limit.php';
monitoring_enforce_rate_limit();
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/connection-pdo.php';
require_once __DIR__ . '/service_type_helpers.php';
require_once __DIR__ . '/employee_specialization.php';
require_once __DIR__ . '/management_catalog_settings_helper.php';

monitoring_bootstrap_api(['GET', 'OPTIONS']);

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') {
    monitoring_respond(405, ['success' => false, 'message' => 'Method not allowed']);
}

try {
    $conn->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    // 'tasks' as well as 'user-management': the task boards need this catalogue
    // to decide who may be assigned a service, because a specialization that has
    // been disabled must stop matching. The secretary board has 'tasks' but not
    // 'user-management', and without this it could not make that check at all.
    //
    // Nothing is widened by much - the payload is specialization names and the
    // service names they cover, both of which anyone with 'tasks' already sees
    // in the service picker and the assignee list.
    monitoring_require_role_or_any_module_access($conn, [MONITORING_ROLE_ADMIN], [
        ['module' => 'user-management', 'action' => null],
        ['module' => 'tasks', 'action' => null],
    ]);
    monitoring_service_type_require_schema($conn, 'service');
    $includeDisabled = !empty($_GET['include_disabled']);

    $specializationTypes = loadSpecializationTypes($conn);
    $serviceStmt = $conn->query(
        'SELECT Services_type_Id AS id, Name AS service_name, description
         FROM services_type
         WHERE Name IS NOT NULL AND TRIM(Name) <> ""
         ORDER BY Services_type_Id ASC'
    );
    $serviceRows = $serviceStmt->fetchAll(PDO::FETCH_ASSOC) ?: [];
    $services = [];
    $serviceNameMap = [];
    foreach ($serviceRows as $row) {
        $serviceId = (int)($row['id'] ?? 0);
        $serviceName = trim((string)($row['service_name'] ?? ''));
        if ($serviceId <= 0 || $serviceName === '') {
            continue;
        }
        $payload = monitoring_service_type_payload($row);
        if ($payload !== null) {
            $services[] = $payload;
            $serviceNameMap[$serviceId] = (string)$payload['name'];
        }
    }

    $settings = monitoring_get_specialization_management_settings($conn);
    $configMap = is_array($settings['specializations'] ?? null) ? $settings['specializations'] : [];
    $specializations = [];
    foreach ($specializationTypes as $specializationType) {
        $specializationId = (int)($specializationType['id'] ?? 0);
        $specializationName = trim((string)($specializationType['name'] ?? ''));
        if ($specializationId <= 0 || $specializationName === '') {
            continue;
        }

        $config = is_array($configMap[(string)$specializationId] ?? null) ? $configMap[(string)$specializationId] : [];
        $disabled = !empty($config['disabled']);
        if ($disabled && !$includeDisabled) {
            continue;
        }

        $serviceIds = [];
        $serviceNames = [];
        foreach ((array)($config['service_ids'] ?? []) as $serviceId) {
            $normalizedServiceId = (int)$serviceId;
            if ($normalizedServiceId <= 0 || !isset($serviceNameMap[$normalizedServiceId])) {
                continue;
            }
            $serviceIds[] = $normalizedServiceId;
            $serviceNames[] = $serviceNameMap[$normalizedServiceId];
        }

        $specializations[] = [
            'id' => $specializationId,
            'name' => $specializationName,
            'disabled' => $disabled,
            'service_ids' => array_values(array_unique($serviceIds)),
            'service_names' => array_values(array_unique($serviceNames)),
        ];
    }

    monitoring_respond(200, [
        'success' => true,
        'specialization_types' => $specializations,
        'services' => $services,
    ]);
} catch (Throwable $e) {
    error_log('specialization_type_list error: ' . $e->getMessage());
    monitoring_respond(500, ['success' => false, 'message' => 'Server error']);
}
