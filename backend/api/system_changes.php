<?php
require_once __DIR__ . '/../rate_limit.php';
monitoring_enforce_rate_limit();
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/connection-pdo.php';
require_once __DIR__ . '/../change_signal.php';

monitoring_bootstrap_api(['GET', 'OPTIONS']);

/** Marks a resource token as derived from the counter table rather than a checksum. */
const CHANGE_FAST_SOURCE = 'change_log';
/** Ceiling on a held request. Kept under PHP's max_execution_time with room to spare. */
const CHANGE_LONG_POLL_MAX_SECONDS = 25;
/** Gap between counter reads while holding. Sets the floor on change latency. */
const CHANGE_LONG_POLL_SLEEP_US = 1000000;

function change_quote_identifier(string $name): string {
    return '`' . str_replace('`', '``', $name) . '`';
}

function change_table_exists(PDO $conn, string $table): bool {
    static $cache = [];
    $key = strtolower(trim($table));
    if ($key !== '' && array_key_exists($key, $cache)) {
        return $cache[$key];
    }

    return function_exists('monitoring_schema_table_exists')
        ? ($cache[$key] = monitoring_schema_table_exists($conn, $table))
        : ($cache[$key] = false);
}

function change_column_exists(PDO $conn, string $table, string $column): bool {
    static $cache = [];
    $key = strtolower(trim($table)) . '.' . strtolower(trim($column));
    if ($key !== '.' && array_key_exists($key, $cache)) {
        return $cache[$key];
    }

    return function_exists('monitoring_schema_column_exists')
        ? ($cache[$key] = monitoring_schema_column_exists($conn, $table, $column))
        : ($cache[$key] = false);
}

function change_normalize_resources(string $value): array {
    $aliases = [
        'client-list' => 'clients',
        'client_list' => 'clients',
        'dashboard-statistics' => 'dashboard',
        'dashboard_stats' => 'dashboard',
        'employee-records' => 'users',
        'employee_records' => 'users',
        'employees' => 'users',
        'payment-records' => 'payments',
        'payment_records' => 'payments',
        'reporting' => 'reports',
    ];
    $allowed = [
        'announcements',
        'appointments',
        'clients',
        'dashboard',
        'documents',
        'notifications',
        'payments',
        'reports',
        'scheduling',
        'tasks',
        'users',
    ];

    $resources = [];
    foreach (preg_split('/[,\s]+/', strtolower(trim($value))) ?: [] as $resource) {
        $resource = trim($resource);
        if ($resource === '') {
            continue;
        }
        $resource = $aliases[$resource] ?? $resource;
        if (in_array($resource, $allowed, true) && !in_array($resource, $resources, true)) {
            $resources[] = $resource;
        }
    }

    return $resources;
}

function change_positive_int_query(string $key): int {
    $raw = trim((string)($_GET[$key] ?? ''));
    if ($raw === '' || !ctype_digit($raw)) {
        return 0;
    }
    return max(0, (int)$raw);
}

function change_checksum_expression(string $tableAlias, array $columns): string {
    $parts = [];
    foreach ($columns as $column) {
        $column = trim((string)$column);
        if ($column === '') {
            continue;
        }
        $parts[] = "COALESCE(CAST({$tableAlias}." . change_quote_identifier($column) . " AS CHAR), '')";
    }

    if (empty($parts)) {
        return '0';
    }

    return 'COALESCE(SUM(CRC32(CONCAT_WS(\'|\', ' . implode(', ', $parts) . '))), 0)';
}

function change_aggregate(
    PDO $conn,
    string $table,
    string $alias,
    string $primaryKey,
    array $checksumColumns,
    array $maxColumns = [],
    string $whereSql = '',
    array $params = []
): array {
    if (!change_table_exists($conn, $table) || !change_column_exists($conn, $table, $primaryKey)) {
        return [
            'available' => false,
            'row_count' => 0,
            'max_id' => 0,
            'checksum' => '0',
            'max_values' => [],
        ];
    }

    $usableChecksumColumns = array_values(array_filter($checksumColumns, function ($column) use ($conn, $table) {
        return change_column_exists($conn, $table, (string)$column);
    }));
    if (!in_array($primaryKey, $usableChecksumColumns, true)) {
        array_unshift($usableChecksumColumns, $primaryKey);
    }

    $select = [
        'COUNT(*) AS row_count',
        'COALESCE(MAX(' . $alias . '.' . change_quote_identifier($primaryKey) . '), 0) AS max_id',
        change_checksum_expression($alias, $usableChecksumColumns) . ' AS checksum',
    ];
    $usableMaxColumns = [];
    foreach ($maxColumns as $column) {
        $column = trim((string)$column);
        if ($column === '' || !change_column_exists($conn, $table, $column)) {
            continue;
        }
        $key = 'max_' . preg_replace('/[^a-z0-9_]+/i', '_', strtolower($column));
        $usableMaxColumns[$key] = $column;
        $select[] = 'MAX(' . $alias . '.' . change_quote_identifier($column) . ') AS ' . change_quote_identifier($key);
    }

    $sql = 'SELECT ' . implode(', ', $select)
        . ' FROM ' . change_quote_identifier($table) . ' ' . $alias
        . ($whereSql !== '' ? ' WHERE ' . $whereSql : '');
    $stmt = $conn->prepare($sql);
    $stmt->execute($params);
    $row = $stmt->fetch(PDO::FETCH_ASSOC) ?: [];

    $maxValues = [];
    foreach ($usableMaxColumns as $key => $column) {
        $maxValues[$column] = $row[$key] ?? null;
    }

    return [
        'available' => true,
        'row_count' => (int)($row['row_count'] ?? 0),
        'max_id' => (int)($row['max_id'] ?? 0),
        'checksum' => (string)($row['checksum'] ?? '0'),
        'max_values' => $maxValues,
    ];
}

function change_token(array $parts): string {
    return sha1(json_encode($parts, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
}

/**
 * Fast path: build the resource token from the trigger-maintained counters.
 *
 * Returns null when the counters cannot be trusted, which makes the caller fall
 * through to its checksum aggregates. Callers must run their authorization gate
 * first - this replaces how a token is computed, never who may read it.
 *
 * The counter keys embed their own scope, so two clients never derive the same
 * token from the same map.
 */
function change_fast_payload(array $versions): array {
    return [
        'authorized' => true,
        'token' => change_token(['signal' => $versions]),
        'meta' => [
            'source' => CHANGE_FAST_SOURCE,
            'versions' => $versions,
        ],
    ];
}

function change_fast_resource_token(PDO $conn, string $resource, int $clientId, int $userId): ?array {
    if (!monitoring_change_signal_ready($conn)) {
        return null;
    }

    $keys = monitoring_change_resource_keys($resource, $clientId, $userId);
    if (empty($keys)) {
        return null;
    }

    try {
        $versions = monitoring_change_versions($conn, $keys);
    } catch (Throwable $e) {
        error_log('Change signal read failed, using checksum fallback: ' . $e->getMessage());
        return null;
    }

    if (empty($versions)) {
        return null;
    }

    return change_fast_payload($versions);
}

/** Top-level token: the per-resource tokens of everything the caller may read. */
function change_combined_token(array $result): string {
    $authorizedTokens = [];
    foreach ($result as $resource => $payload) {
        if (!empty($payload['authorized']) && isset($payload['token'])) {
            $authorizedTokens[$resource] = (string)$payload['token'];
        }
    }

    return change_token($authorizedTokens);
}

/**
 * Long-polling is offered to staff only.
 *
 * A held request occupies an Apache worker thread for its whole wait, and this
 * deployment has 150 of them. Bounding waiters by staff headcount keeps the pool
 * safe no matter how many clients sign in; clients keep the interval polling,
 * which the counter table already made cheap. Enforced here rather than in the
 * browser because the client picks the parameters.
 */
function change_wait_allowed(array $user): bool {
    $roleId = (int)($user['role_id'] ?? 0);
    if ($roleId <= 0) {
        return false;
    }

    return $roleId !== MONITORING_ROLE_CLIENT;
}

function change_requested_wait_seconds(array $user): int {
    if (!change_wait_allowed($user)) {
        return 0;
    }

    $raw = trim((string)($_GET['wait'] ?? ''));
    if ($raw === '' || !ctype_digit($raw)) {
        return 0;
    }

    return max(0, min(CHANGE_LONG_POLL_MAX_SECONDS, (int)$raw));
}

/**
 * Holds the request until one of the caller's resources changes, or the wait runs out.
 *
 * Only entered when every authorized resource resolved through the counter table:
 * looping over the checksum aggregates would run full table scans every second.
 * Each iteration is a single indexed read of all watched keys at once.
 *
 * Returns the (possibly updated) resource payloads.
 */
function change_wait_for_change(PDO $conn, array $result, array $keysByResource, string $since, int $waitSeconds): array {
    $allKeys = [];
    foreach ($keysByResource as $keys) {
        foreach ($keys as $key) {
            if (!in_array($key, $allKeys, true)) {
                $allKeys[] = $key;
            }
        }
    }

    if (empty($allKeys)) {
        return $result;
    }

    // The wait itself is idle time, not compute, but the limit still has to cover it.
    set_time_limit($waitSeconds + 30);
    $deadline = microtime(true) + $waitSeconds;

    while (microtime(true) < $deadline) {
        usleep(CHANGE_LONG_POLL_SLEEP_US);

        try {
            $versions = monitoring_change_versions($conn, $allKeys);
        } catch (Throwable $e) {
            error_log('Change signal poll read failed: ' . $e->getMessage());
            return $result;
        }

        foreach ($keysByResource as $resource => $keys) {
            $slice = [];
            foreach ($keys as $key) {
                $slice[$key] = $versions[$key] ?? 0;
            }
            $result[$resource] = change_fast_payload($slice);
        }

        if (change_combined_token($result) !== $since) {
            return $result;
        }
    }

    return $result;
}

function change_can_view_clients(PDO $conn, array $user): bool {
    return monitoring_user_has_role_or_any_module_access(
        $conn,
        $user,
        [MONITORING_ROLE_ADMIN, MONITORING_ROLE_SECRETARY, MONITORING_ROLE_CLIENT],
        [
            'client-management',
            'new-client-management',
            'documents',
            'business-status',
            'appointments',
            'scheduling',
            'tasks',
            'reports',
            ['module' => 'tasks', 'action' => 'client-appointments'],
        ]
    );
}

function change_client_scope(array $user): int {
    $roleId = (int)($user['role_id'] ?? 0);
    if ($roleId === MONITORING_ROLE_CLIENT) {
        return (int)($user['client_id'] ?? 0);
    }
    return change_positive_int_query('client_id');
}

function change_user_scope(PDO $conn, array $user): array {
    $canViewAll = monitoring_user_has_role_or_any_module_access(
        $conn,
        $user,
        [MONITORING_ROLE_ADMIN, MONITORING_ROLE_SECRETARY],
        ['user-management']
    );
    return [
        'can_view_all' => $canViewAll,
        'user_id' => $canViewAll ? change_positive_int_query('user_id') : (int)($user['id'] ?? 0),
    ];
}

function change_client_resource(PDO $conn, array $user): array {
    if (!change_can_view_clients($conn, $user)) {
        return ['authorized' => false];
    }

    $clientId = change_client_scope($user);
    $fastToken = change_fast_resource_token($conn, 'clients', $clientId, 0);
    if ($fastToken !== null) {
        return $fastToken;
    }

    $where = $clientId > 0 ? 'c.Client_ID = :client_id' : '';
    $params = $clientId > 0 ? [':client_id' => $clientId] : [];
    $clientAggregate = change_aggregate(
        $conn,
        'client',
        'c',
        'Client_ID',
        ['Client_ID', 'User_id', 'First_name', 'Middle_name', 'Last_name', 'Email', 'Phone', 'Tin_no', 'Status_id', 'action_by', 'Rejection_reason'],
        ['Registered_at'],
        $where,
        $params
    );

    $businessWhere = $clientId > 0 ? 'b.Client_ID = :client_id' : '';
    $businessAggregate = change_aggregate(
        $conn,
        'business',
        'b',
        'Business_id',
        ['Business_id', 'Client_ID', 'Brand_name', 'Trade_name', 'Business_type_ID', 'Status_id', 'TIN_number'],
        ['Date_added'],
        $businessWhere,
        $params
    );

    $documentWhere = $clientId > 0 ? 'd.Client_ID = :client_id' : '';
    $documentAggregate = change_aggregate(
        $conn,
        'documents',
        'd',
        'Documents_ID',
        ['Documents_ID', 'Client_ID', 'Document_type_ID', 'Status_id', 'filename', 'filepath', 'expiration_date'],
        ['uploaded_at', 'expiration_date'],
        $documentWhere,
        $params
    );

    $parts = [
        'client_id' => $clientId,
        'client' => $clientAggregate,
        'business' => $businessAggregate,
        'documents' => $documentAggregate,
    ];

    return [
        'authorized' => true,
        'token' => change_token($parts),
        'meta' => [
            'row_count' => $clientAggregate['row_count'],
            'max_id' => $clientAggregate['max_id'],
        ],
    ];
}

function change_task_resource(PDO $conn, array $user): array {
    if (!monitoring_user_has_role_or_any_module_access(
        $conn,
        $user,
        [MONITORING_ROLE_ADMIN, MONITORING_ROLE_SECRETARY, MONITORING_ROLE_CLIENT, MONITORING_ROLE_ACCOUNTANT],
        ['tasks', 'work-update', 'calendar', 'reports']
    )) {
        return ['authorized' => false];
    }

    $clientId = change_client_scope($user);
    $fastToken = change_fast_resource_token($conn, 'tasks', $clientId, 0);
    if ($fastToken !== null) {
        return $fastToken;
    }

    $where = $clientId > 0 ? 'cs.Client_ID = :client_id' : '';
    $params = $clientId > 0 ? [':client_id' => $clientId] : [];
    $taskAggregate = change_aggregate(
        $conn,
        'client_services',
        'cs',
        'Client_services_ID',
        ['Client_services_ID', 'Client_ID', 'Services_type_Id', 'Name', 'created_by', 'User_ID', 'Steps', 'Date', 'Status_ID'],
        ['Date'],
        $where,
        $params
    );
    $certificateAggregate = change_aggregate(
        $conn,
        'certificates',
        'cert',
        'certificates_ID',
        ['certificates_ID', 'Client_ID', 'Client_services_ID', 'Services_type_Id', 'certificate_id', 'delivery_status', 'delivered_at'],
        ['created_at', 'delivered_at'],
        $clientId > 0 ? 'cert.Client_ID = :client_id' : '',
        $params
    );
    $parts = [
        'client_id' => $clientId,
        'tasks' => $taskAggregate,
        'certificates' => $certificateAggregate,
    ];

    return [
        'authorized' => true,
        'token' => change_token($parts),
        'meta' => [
            'row_count' => $taskAggregate['row_count'],
            'max_id' => $taskAggregate['max_id'],
        ],
    ];
}

function change_appointment_resource(PDO $conn, array $user): array {
    if (!monitoring_user_has_role_or_any_module_access(
        $conn,
        $user,
        [MONITORING_ROLE_ADMIN, MONITORING_ROLE_SECRETARY, MONITORING_ROLE_CLIENT],
        ['payment', 'appointments', 'reports', ['module' => 'tasks', 'action' => 'client-appointments']]
    )) {
        return ['authorized' => false];
    }

    $clientId = change_client_scope($user);
    $fastToken = change_fast_resource_token($conn, 'appointments', $clientId, 0);
    if ($fastToken !== null) {
        return $fastToken;
    }

    $params = $clientId > 0 ? [':client_id' => $clientId] : [];
    $appointmentAggregate = change_aggregate(
        $conn,
        'appointment',
        'a',
        'Appointment_ID',
        ['Appointment_ID', 'Client_ID', 'Services_type_Id', 'Status_ID', 'action_by', 'Date', 'Description'],
        ['Date'],
        $clientId > 0 ? 'a.Client_ID = :client_id' : '',
        $params
    );
    $paymentAggregate = change_aggregate(
        $conn,
        'payment',
        'p',
        'payment_ID',
        ['payment_ID', 'Client_ID', 'appointment_ID', 'payment_type_ID', 'screenshot', 'reference_number', 'Status_ID', 'action_by', 'Date'],
        ['Date'],
        $clientId > 0 ? 'p.Client_ID = :client_id' : '',
        $params
    );
    $documentAggregate = change_aggregate(
        $conn,
        'documents',
        'd',
        'Documents_ID',
        ['Documents_ID', 'appointment_id', 'Client_ID', 'filename', 'filepath', 'Status_id'],
        ['uploaded_at'],
        $clientId > 0 ? 'd.Client_ID = :client_id AND d.appointment_id IS NOT NULL' : 'd.appointment_id IS NOT NULL',
        $params
    );
    $parts = [
        'client_id' => $clientId,
        'appointments' => $appointmentAggregate,
        'payments' => $paymentAggregate,
        'documents' => $documentAggregate,
    ];

    return [
        'authorized' => true,
        'token' => change_token($parts),
        'meta' => [
            'row_count' => $appointmentAggregate['row_count'],
            'max_id' => $appointmentAggregate['max_id'],
        ],
    ];
}

function change_scheduling_resource(PDO $conn, array $user): array {
    if (!monitoring_user_has_role_or_any_module_access(
        $conn,
        $user,
        [MONITORING_ROLE_ADMIN, MONITORING_ROLE_SECRETARY, MONITORING_ROLE_CLIENT],
        ['scheduling', 'calendar', 'reports']
    )) {
        return ['authorized' => false];
    }

    $clientId = change_client_scope($user);
    $fastToken = change_fast_resource_token($conn, 'scheduling', $clientId, 0);
    if ($fastToken !== null) {
        return $fastToken;
    }

    $params = $clientId > 0 ? [':client_id' => $clientId] : [];
    $aggregate = change_aggregate(
        $conn,
        'consultation',
        's',
        'Consultation_ID',
        ['Consultation_ID', 'Description', 'Status_ID', 'Services_type_Id', 'Client_ID', 'action_by', 'Date'],
        ['Date'],
        $clientId > 0 ? 's.Client_ID = :client_id' : '',
        $params
    );

    return [
        'authorized' => true,
        'token' => change_token(['client_id' => $clientId, 'scheduling' => $aggregate]),
        'meta' => [
            'row_count' => $aggregate['row_count'],
            'max_id' => $aggregate['max_id'],
        ],
    ];
}

function change_payment_resource(PDO $conn, array $user): array {
    if (!monitoring_user_has_role_or_any_module_access(
        $conn,
        $user,
        [MONITORING_ROLE_ADMIN, MONITORING_ROLE_SECRETARY, MONITORING_ROLE_CLIENT],
        ['payment', 'appointments', 'reports']
    )) {
        return ['authorized' => false];
    }

    $clientId = change_client_scope($user);
    $fastToken = change_fast_resource_token($conn, 'payments', $clientId, 0);
    if ($fastToken !== null) {
        return $fastToken;
    }

    $params = $clientId > 0 ? [':client_id' => $clientId] : [];
    $aggregate = change_aggregate(
        $conn,
        'payment',
        'p',
        'payment_ID',
        ['payment_ID', 'Client_ID', 'appointment_ID', 'payment_type_ID', 'screenshot', 'reference_number', 'Status_ID', 'action_by', 'Date'],
        ['Date'],
        $clientId > 0 ? 'p.Client_ID = :client_id' : '',
        $params
    );

    return [
        'authorized' => true,
        'token' => change_token(['client_id' => $clientId, 'payments' => $aggregate]),
        'meta' => [
            'row_count' => $aggregate['row_count'],
            'max_id' => $aggregate['max_id'],
        ],
    ];
}

function change_user_resource(PDO $conn, array $user): array {
    $scope = change_user_scope($conn, $user);
    $userId = (int)$scope['user_id'];
    $fastToken = change_fast_resource_token($conn, 'users', 0, $userId);
    if ($fastToken !== null) {
        return $fastToken;
    }

    $params = $userId > 0 ? [':user_id' => $userId] : [];
    $where = $userId > 0 ? 'u.User_id = :user_id' : '';
    $userAggregate = change_aggregate(
        $conn,
        'user',
        'u',
        'User_id',
        ['User_id', 'Username', 'Email', 'Role_id', 'Employment_status_id', 'first_name', 'middle_name', 'last_name', 'Profile_Image', 'phone_number', 'specialization_type_ID', 'updated_at'],
        ['Created_at', 'updated_at'],
        $where,
        $params
    );
    $clientAggregate = change_aggregate(
        $conn,
        'client',
        'c',
        'Client_ID',
        ['Client_ID', 'User_id', 'Status_id', 'First_name', 'Middle_name', 'Last_name', 'Email', 'Phone'],
        ['Registered_at'],
        $userId > 0 ? 'c.User_id = :user_id' : '',
        $params
    );
    $specializationAggregate = change_aggregate(
        $conn,
        'user_specialization',
        'us',
        'user_specialization_ID',
        ['user_specialization_ID', 'User_id', 'specialization_type_ID'],
        ['assigned_at'],
        $userId > 0 ? 'us.User_id = :user_id' : '',
        $params
    );
    $parts = [
        'user_id' => $userId,
        'users' => $userAggregate,
        'client_profiles' => $clientAggregate,
        'specializations' => $specializationAggregate,
    ];

    return [
        'authorized' => true,
        'token' => change_token($parts),
        'meta' => [
            'row_count' => $userAggregate['row_count'],
            'max_id' => $userAggregate['max_id'],
        ],
    ];
}

function change_refresh_notification_sources(PDO $conn, array $user): void {
    // These monitors mutate task/payment rows and insert notifications, so they must
    // run at most once per request. The long-poll loop recomputes tokens repeatedly,
    // and monitoring_monitor_should_run() caches its decision per request - so it
    // would keep answering "yes" on every iteration without this guard.
    static $alreadyRan = false;
    if ($alreadyRan) {
        return;
    }

    $alreadyRan = true;

    require_once __DIR__ . '/../monitor_throttle.php';
    require_once __DIR__ . '/business_permit_expiry_monitor.php';
    require_once __DIR__ . '/task_deadline_monitor.php';
    require_once __DIR__ . '/payment_deadline_monitor.php';

    // This endpoint is the change probe, so it runs even more often than the
    // notification poll. It shares the throttle windows with notification_list.php.
    $clientId = (int)($user['client_id'] ?? 0);

    try {
        if (monitoring_monitor_should_run('task_deadline')) {
            monitoring_run_task_deadline_monitor($conn);
        }
    } catch (Throwable $__) {
    }

    try {
        if (monitoring_monitor_should_run('business_permit_expiry')) {
            monitoring_run_business_permit_expiry_monitor($conn);
        }
    } catch (Throwable $__) {
    }

    try {
        if (monitoring_monitor_should_run('payment_deadline:' . ($clientId > 0 ? $clientId : 'all'))) {
            $appointmentIds = monitoring_payment_deadline_fetch_monitor_appointment_ids($conn, $clientId > 0 ? $clientId : null);
            monitoring_run_payment_deadline_monitor($conn, $appointmentIds);
        }
    } catch (Throwable $__) {
    }
}

function change_notification_resource(PDO $conn, array $user): array {
    $userId = (int)($user['id'] ?? 0);
    if ($userId <= 0) {
        return ['authorized' => false];
    }

    change_refresh_notification_sources($conn, $user);

    $fastToken = change_fast_resource_token($conn, 'notifications', 0, $userId);
    if ($fastToken !== null) {
        return $fastToken;
    }

    $aggregate = change_aggregate(
        $conn,
        'notifications',
        'n',
        'notifications_ID',
        ['notifications_ID', 'user_id', 'sender_id', 'type', 'message', 'is_read', 'created_at'],
        ['created_at'],
        'n.user_id = :user_id',
        [':user_id' => $userId]
    );

    return [
        'authorized' => true,
        'token' => change_token(['user_id' => $userId, 'notifications' => $aggregate]),
        'meta' => [
            'row_count' => $aggregate['row_count'],
            'max_id' => $aggregate['max_id'],
        ],
    ];
}

function change_announcement_resource(PDO $conn, array $user): array {
    $fastToken = change_fast_resource_token($conn, 'announcements', 0, 0);
    if ($fastToken !== null) {
        return $fastToken;
    }

    $aggregate = change_aggregate(
        $conn,
        'announcements',
        'a',
        'announcement_ID',
        ['announcement_ID', 'title', 'description', 'start_date', 'end_date', 'created_by'],
        ['created_at']
    );

    return [
        'authorized' => true,
        'token' => change_token(['announcements' => $aggregate]),
        'meta' => [
            'row_count' => $aggregate['row_count'],
            'max_id' => $aggregate['max_id'],
        ],
    ];
}

try {
    if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
        monitoring_respond(405, ['success' => false, 'message' => 'Method not allowed']);
    }

    // A held request writes its Set-Cookie now and answers up to 25 seconds later.
    // Logging out inside that window and then receiving this response re-plants the
    // auth cookie the logout just cleared, so a holding request refreshes nothing.
    // It carries X-Monitoring-Activity: passive anyway, so it was never extending
    // the session; the 15s heartbeat is what keeps the cookie current.
    if (change_positive_int_query('wait') > 0) {
        monitoring_suppress_jwt_refresh(true);
    }

    $sessionUser = monitoring_require_auth();
    $conn->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    if (session_status() === PHP_SESSION_ACTIVE) {
        session_write_close();
    }

    $resources = change_normalize_resources((string)($_GET['resources'] ?? ''));
    if (empty($resources)) {
        $resources = ['clients', 'tasks', 'appointments', 'scheduling', 'payments', 'users', 'notifications'];
    }

    $expanded = [];
    foreach ($resources as $resource) {
        if ($resource === 'dashboard') {
            foreach (['clients', 'tasks', 'appointments', 'scheduling', 'payments', 'users', 'notifications'] as $dashboardResource) {
                if (!in_array($dashboardResource, $expanded, true)) {
                    $expanded[] = $dashboardResource;
                }
            }
            continue;
        }
        if ($resource === 'reports') {
            foreach (['clients', 'tasks', 'appointments', 'scheduling', 'payments', 'users'] as $reportResource) {
                if (!in_array($reportResource, $expanded, true)) {
                    $expanded[] = $reportResource;
                }
            }
            continue;
        }
        if ($resource === 'documents') {
            foreach (['clients', 'appointments'] as $documentResource) {
                if (!in_array($documentResource, $expanded, true)) {
                    $expanded[] = $documentResource;
                }
            }
            continue;
        }
        if (!in_array($resource, $expanded, true)) {
            $expanded[] = $resource;
        }
    }
    $resources = $expanded;

    $result = [];
    foreach ($resources as $resource) {
        switch ($resource) {
            case 'announcements':
                $result[$resource] = change_announcement_resource($conn, $sessionUser);
                break;
            case 'appointments':
                $result[$resource] = change_appointment_resource($conn, $sessionUser);
                break;
            case 'clients':
                $result[$resource] = change_client_resource($conn, $sessionUser);
                break;
            case 'notifications':
                $result[$resource] = change_notification_resource($conn, $sessionUser);
                break;
            case 'payments':
                $result[$resource] = change_payment_resource($conn, $sessionUser);
                break;
            case 'scheduling':
                $result[$resource] = change_scheduling_resource($conn, $sessionUser);
                break;
            case 'tasks':
                $result[$resource] = change_task_resource($conn, $sessionUser);
                break;
            case 'users':
                $result[$resource] = change_user_resource($conn, $sessionUser);
                break;
            default:
                $result[$resource] = ['authorized' => false];
        }
    }

    $token = change_combined_token($result);
    $waitSeconds = change_requested_wait_seconds($sessionUser);
    $since = trim((string)($_GET['since'] ?? ''));
    $waited = false;

    // Nothing to wait for when the caller is already behind: return the new token at once.
    if ($waitSeconds > 0 && $since !== '' && $since === $token) {
        $keysByResource = [];
        $eligible = false;

        foreach ($result as $resource => $payload) {
            if (empty($payload['authorized'])) {
                continue;
            }

            // One checksum-backed resource makes the whole wait too expensive to hold.
            if (($payload['meta']['source'] ?? '') !== CHANGE_FAST_SOURCE) {
                $eligible = false;
                break;
            }

            $keys = array_keys($payload['meta']['versions'] ?? []);
            if (!empty($keys)) {
                $keysByResource[$resource] = $keys;
                $eligible = true;
            }
        }

        if ($eligible && !empty($keysByResource)) {
            $result = change_wait_for_change($conn, $result, $keysByResource, $since, $waitSeconds);
            $token = change_combined_token($result);
            $waited = true;
        }
    }

    monitoring_respond(200, [
        'success' => true,
        'resources' => $result,
        'token' => $token,
        'waited' => $waited,
        'changed' => $since !== '' && $since !== $token,
        'checked_at' => gmdate('c'),
    ]);
} catch (Throwable $e) {
    error_log('system_changes error: ' . $e->getMessage());
    monitoring_respond(500, ['success' => false, 'message' => 'Server error']);
}
