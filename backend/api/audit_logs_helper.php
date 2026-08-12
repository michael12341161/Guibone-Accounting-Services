<?php
require_once __DIR__ . '/../rate_limit.php';
monitoring_enforce_rate_limit();

require_once __DIR__ . '/auth.php';

if (!function_exists('monitoring_ensure_audit_logs_table')) {
    function monitoring_ensure_audit_logs_table(PDO $conn): void
    {
        monitoring_require_schema_columns(
            $conn,
            'audit_logs',
            ['audit_logs_ID', 'user_id', 'action', 'ip_address', 'location', 'device', 'browser', 'os', 'created_at'],
            'audit logging'
        );
    }
}

if (!function_exists('monitoring_audit_substr')) {
    function monitoring_audit_substr(string $value, int $maxLength): string
    {
        if (function_exists('mb_substr')) {
            return mb_substr($value, 0, $maxLength);
        }

        return substr($value, 0, $maxLength);
    }
}

if (!function_exists('monitoring_audit_clean_text')) {
    function monitoring_audit_clean_text($value, int $maxLength): ?string
    {
        $normalized = trim((string)($value ?? ''));
        if ($normalized === '') {
            return null;
        }

        $normalized = preg_replace('/\s+/', ' ', $normalized);
        if ($normalized === null) {
            return null;
        }

        return monitoring_audit_substr($normalized, $maxLength);
    }
}

if (!function_exists('monitoring_get_request_ip_address')) {
    function monitoring_get_request_ip_address(): ?string
    {
        $candidates = [];

        $forwardedFor = trim((string)($_SERVER['HTTP_X_FORWARDED_FOR'] ?? ''));
        if ($forwardedFor !== '') {
            $candidates = array_merge($candidates, preg_split('/\s*,\s*/', $forwardedFor) ?: []);
        }

        $realIp = trim((string)($_SERVER['HTTP_X_REAL_IP'] ?? ''));
        if ($realIp !== '') {
            $candidates[] = $realIp;
        }

        $remoteAddr = trim((string)($_SERVER['REMOTE_ADDR'] ?? ''));
        if ($remoteAddr !== '') {
            $candidates[] = $remoteAddr;
        }

        foreach ($candidates as $candidate) {
            $candidate = trim((string)$candidate);
            if ($candidate !== '' && filter_var($candidate, FILTER_VALIDATE_IP)) {
                return $candidate;
            }
        }

        return null;
    }
}

if (!function_exists('monitoring_is_public_ip_address')) {
    function monitoring_is_public_ip_address(?string $ipAddress): bool
    {
        $normalized = trim((string)($ipAddress ?? ''));
        if ($normalized === '') {
            return false;
        }

        return filter_var(
            $normalized,
            FILTER_VALIDATE_IP,
            FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE
        ) !== false;
    }
}

if (!function_exists('monitoring_is_loopback_ip_address')) {
    function monitoring_is_loopback_ip_address(?string $ipAddress): bool
    {
        $normalized = strtolower(trim((string)($ipAddress ?? '')));
        return $normalized === '127.0.0.1' || $normalized === '::1';
    }
}

if (!function_exists('monitoring_describe_non_public_ip_location')) {
    function monitoring_describe_non_public_ip_location(?string $ipAddress): ?string
    {
        $normalized = trim((string)($ipAddress ?? ''));
        if ($normalized === '') {
            return null;
        }

        if (monitoring_is_loopback_ip_address($normalized)) {
            return 'Local development';
        }

        // A public address whose lookup came back empty is unknown, not private.
        // Without this the fallback labels every unresolved public IP "Private
        // network", which reads as a fact about the network rather than as the
        // absence of an answer - and it is wrong.
        if (monitoring_is_public_ip_address($normalized)) {
            return null;
        }

        if (filter_var($normalized, FILTER_VALIDATE_IP) !== false) {
            return 'Private network';
        }

        return null;
    }
}

/**
 * IP geolocation, resolved here rather than in the browser.
 *
 * The city/region/country shown next to an audit entry used to come from the
 * login page calling a geolocation API directly. That call is cross-origin, so
 * it only ever worked while the provider chose to answer with an
 * Access-Control-Allow-Origin header: open the app through a dev tunnel, a LAN
 * address or any origin the provider throttles, and the browser blocks the
 * response before JavaScript can read it - the request is also the one thing on
 * the login page that a content-security policy or an ad blocker is most likely
 * to stop. Server to server there is no origin, no preflight and no blocker.
 *
 * It is also the more truthful place for it. The IP is a property of the
 * connection, which only the server can see; a browser-supplied one is a value
 * the client chose, and monitoring_prepare_audit_log_context() has to distrust
 * it anyway.
 */
if (!function_exists('monitoring_ip_lookup_enabled')) {
    function monitoring_ip_lookup_enabled(): bool
    {
        $configured = trim((string)(getenv('AUDIT_IP_LOOKUP_ENABLED') ?: ''));
        if ($configured === '') {
            return true;
        }

        return filter_var($configured, FILTER_VALIDATE_BOOLEAN);
    }
}

if (!function_exists('monitoring_ip_lookup_endpoints')) {
    /**
     * Providers tried in order, first usable answer wins. Two by default: these
     * are free, keyless services that rate-limit per calling IP, and the second
     * is what keeps a throttled first provider from turning every audit row's
     * location into a blank. `{ip}` is the only placeholder.
     *
     * The order is measured, not alphabetical: ipapi.co is the service that
     * refused the browser-side call this replaced, and it also refuses some
     * public IPs outright, so it sits second where a fast refusal costs almost
     * nothing and the other provider still has the budget to answer.
     *
     * @return string[]
     */
    function monitoring_ip_lookup_endpoints(): array
    {
        $configured = trim((string)(getenv('AUDIT_IP_LOOKUP_URLS') ?: ''));
        $templates = $configured !== ''
            ? (preg_split('/\s*,\s*/', $configured) ?: [])
            : ['https://ipwho.is/{ip}', 'https://ipapi.co/{ip}/json/'];

        $endpoints = [];
        foreach ($templates as $template) {
            $template = trim((string)$template);
            // Anything but http(s) - a file:// or a php:// wrapper - is dropped
            // rather than fetched, so a bad environment value cannot turn this
            // into a local file read.
            if ($template !== '' && preg_match('#^https?://#i', $template) === 1) {
                $endpoints[] = $template;
            }
        }

        return $endpoints;
    }
}

if (!function_exists('monitoring_ip_lookup_timeout_seconds')) {
    /**
     * The budget for the whole resolution, not per provider - the providers
     * share it. This runs inside the login request, so the ceiling has to hold
     * however many providers are configured: a per-provider timeout would make
     * the worst case the number of providers times the timeout, and adding a
     * fallback provider would quietly make every failed login slower.
     */
    function monitoring_ip_lookup_timeout_seconds(): int
    {
        $configured = filter_var(getenv('AUDIT_IP_LOOKUP_TIMEOUT_SECONDS'), FILTER_VALIDATE_INT);
        if ($configured === false || $configured < 1) {
            // Enough for a refusal from the first provider plus a full answer
            // from the second, which measured ~1s each. Tighter than that and a
            // working fallback gets cut off mid-request and cached as a blank.
            return 3;
        }

        return (int)min($configured, 10);
    }
}

if (!function_exists('monitoring_ip_lookup_cache_path')) {
    function monitoring_ip_lookup_cache_path(string $ipAddress): ?string
    {
        $directories = [
            getenv('AUDIT_IP_LOOKUP_CACHE_DIR') ?: __DIR__ . '/../data/ip_geolocation',
            rtrim(sys_get_temp_dir(), "\\/") . DIRECTORY_SEPARATOR . 'monitoring_ip_geolocation',
        ];

        foreach ($directories as $directory) {
            $directory = trim((string)$directory);
            if ($directory === '') {
                continue;
            }
            if (!is_dir($directory) && !@mkdir($directory, 0775, true) && !is_dir($directory)) {
                continue;
            }
            if (!is_writable($directory)) {
                continue;
            }

            return rtrim($directory, "\\/") . DIRECTORY_SEPARATOR . sha1($ipAddress) . '.json';
        }

        return null;
    }
}

if (!function_exists('monitoring_ip_lookup_read_cache')) {
    /**
     * @return array{hit: bool, location: string|null}
     */
    function monitoring_ip_lookup_read_cache(string $ipAddress): array
    {
        $miss = ['hit' => false, 'location' => null];
        $path = monitoring_ip_lookup_cache_path($ipAddress);
        if ($path === null || !is_file($path)) {
            return $miss;
        }

        $raw = @file_get_contents($path);
        if (!is_string($raw) || $raw === '') {
            return $miss;
        }

        $decoded = json_decode($raw, true);
        if (!is_array($decoded)) {
            return $miss;
        }

        $savedAt = (int)($decoded['saved_at'] ?? 0);
        $location = monitoring_audit_clean_text($decoded['location'] ?? null, 255);
        // A failed lookup is cached too, for a much shorter window. Without it a
        // provider that is refusing calls - the usual reason a lookup fails - is
        // asked again on every single login attempt.
        $ttl = $location !== null ? 24 * 60 * 60 : 15 * 60;

        if ($savedAt <= 0 || time() - $savedAt > $ttl) {
            @unlink($path);
            return $miss;
        }

        return ['hit' => true, 'location' => $location];
    }
}

if (!function_exists('monitoring_ip_lookup_write_cache')) {
    function monitoring_ip_lookup_write_cache(string $ipAddress, ?string $location): void
    {
        $path = monitoring_ip_lookup_cache_path($ipAddress);
        if ($path === null) {
            return;
        }

        $payload = json_encode(['saved_at' => time(), 'location' => $location]);
        if ($payload !== false) {
            @file_put_contents($path, $payload, LOCK_EX);
        }
    }
}

if (!function_exists('monitoring_ip_lookup_fetch')) {
    /**
     * One provider call. Returns the decoded body, or null for anything that is
     * not a usable JSON answer - a timeout, a refusal, an unparsable body.
     */
    function monitoring_ip_lookup_fetch(string $url, int $timeoutMs): ?array
    {
        $body = null;
        $curlAttempted = false;

        if (function_exists('curl_init')) {
            $handle = curl_init();
            if ($handle !== false) {
                $curlAttempted = true;
                curl_setopt_array($handle, [
                    CURLOPT_URL => $url,
                    CURLOPT_RETURNTRANSFER => true,
                    CURLOPT_CONNECTTIMEOUT_MS => $timeoutMs,
                    CURLOPT_TIMEOUT_MS => $timeoutMs,
                    // The URL is fixed; a redirect would be the provider sending
                    // this somewhere nobody vetted, so it is not followed.
                    CURLOPT_FOLLOWLOCATION => false,
                    CURLOPT_HTTPHEADER => ['Accept: application/json'],
                    CURLOPT_USERAGENT => 'Monitoring-AuditLog/1.0',
                ]);
                $response = curl_exec($handle);
                $status = (int)curl_getinfo($handle, CURLINFO_RESPONSE_CODE);
                curl_close($handle);

                if (is_string($response) && $status >= 200 && $status < 300) {
                    $body = $response;
                }
            }
        }

        // The stream wrapper is the transport for a PHP built without cURL - not
        // a retry. Re-sending a request cURL already spent its timeout on would
        // spend it a second time, on the login path, for the same answer.
        if (!$curlAttempted && filter_var(ini_get('allow_url_fopen'), FILTER_VALIDATE_BOOLEAN)) {
            $context = stream_context_create([
                'http' => [
                    'method' => 'GET',
                    'timeout' => $timeoutMs / 1000,
                    'header' => "Accept: application/json\r\nUser-Agent: Monitoring-AuditLog/1.0\r\n",
                    'follow_location' => 0,
                    'ignore_errors' => false,
                ],
            ]);
            $response = @file_get_contents($url, false, $context);
            if (is_string($response)) {
                $body = $response;
            }
        }

        if ($body === null || $body === '') {
            return null;
        }

        $decoded = json_decode($body, true);

        return is_array($decoded) ? $decoded : null;
    }
}

if (!function_exists('monitoring_ip_lookup_location')) {
    /**
     * The location for a public IP, or null when nothing could be resolved.
     * Never throws: an audit log that records the wrong city is a nuisance, one
     * that stops a login is an outage.
     */
    function monitoring_ip_lookup_location(string $ipAddress): ?string
    {
        static $memo = [];

        if (array_key_exists($ipAddress, $memo)) {
            return $memo[$ipAddress];
        }
        if (!monitoring_is_public_ip_address($ipAddress) || !monitoring_ip_lookup_enabled()) {
            return null;
        }

        try {
            $cached = monitoring_ip_lookup_read_cache($ipAddress);
            if ($cached['hit']) {
                $memo[$ipAddress] = $cached['location'];
                return $cached['location'];
            }

            $deadline = microtime(true) + monitoring_ip_lookup_timeout_seconds();
            $location = null;

            foreach (monitoring_ip_lookup_endpoints() as $template) {
                $remainingMs = (int)round(($deadline - microtime(true)) * 1000);
                // Whatever is left of the budget goes to this provider. A first
                // provider that refuses immediately - the usual failure, and the
                // reason there is a second one - leaves nearly all of it.
                if ($remainingMs < 250) {
                    break;
                }

                $url = str_replace('{ip}', rawurlencode($ipAddress), $template);
                $payload = monitoring_ip_lookup_fetch($url, $remainingMs);
                if ($payload === null) {
                    continue;
                }
                // Both default providers answer refusals with HTTP 200 and say
                // so in the body, so the status code alone is not the check.
                if (!empty($payload['error']) || (array_key_exists('success', $payload) && !$payload['success'])) {
                    continue;
                }

                $location = monitoring_build_audit_location($payload);
                if ($location !== null) {
                    break;
                }
            }

            monitoring_ip_lookup_write_cache($ipAddress, $location);
            $memo[$ipAddress] = $location;

            return $location;
        } catch (Throwable $e) {
            error_log('Audit IP geolocation skipped: ' . $e->getMessage());
            $memo[$ipAddress] = null;

            return null;
        }
    }
}

if (!function_exists('monitoring_build_audit_location')) {
    function monitoring_build_audit_location(array $source): ?string
    {
        $location = monitoring_audit_clean_text($source['location'] ?? null, 255);
        if ($location !== null) {
            return $location;
        }

        $parts = array_values(array_filter([
            monitoring_audit_clean_text($source['city'] ?? null, 80),
            monitoring_audit_clean_text($source['region'] ?? null, 80),
            monitoring_audit_clean_text($source['country_name'] ?? ($source['country'] ?? null), 80),
        ], static function ($value) {
            return $value !== null && $value !== '';
        }));

        if (empty($parts)) {
            return null;
        }

        return monitoring_audit_clean_text(implode(', ', $parts), 255);
    }
}

if (!function_exists('monitoring_prepare_audit_log_context')) {
    function monitoring_prepare_audit_log_context($input): array
    {
        $source = is_array($input) ? $input : [];

        $providedIp = trim((string)($source['ip_address'] ?? ($source['ip'] ?? '')));
        $requestIp = monitoring_get_request_ip_address();
        $ipAddress = monitoring_is_public_ip_address($providedIp)
            ? $providedIp
            : (monitoring_is_public_ip_address($requestIp) ? $requestIp : null);
        $location = monitoring_build_audit_location($source);
        if ($location === null && $ipAddress !== null) {
            // Only reached on the first audit entry of a session: login stores
            // the resolved context, and every later write is prepared from that
            // stored copy, which already carries a location.
            $location = monitoring_ip_lookup_location($ipAddress);
        }
        if ($location === null) {
            $location = monitoring_describe_non_public_ip_location($providedIp ?: $requestIp);
        }

        return [
            'ip_address' => monitoring_audit_clean_text($ipAddress, 45),
            'location' => monitoring_audit_clean_text($location, 255),
            'device' => monitoring_audit_clean_text($source['device'] ?? null, 100),
            'browser' => monitoring_audit_clean_text($source['browser'] ?? null, 100),
            'os' => monitoring_audit_clean_text($source['os'] ?? null, 100),
        ];
    }
}

if (!function_exists('monitoring_store_audit_context')) {
    function monitoring_store_audit_context($context): void
    {
        monitoring_start_session();
        $_SESSION['monitoring_audit_context'] = monitoring_prepare_audit_log_context($context);
    }
}

if (!function_exists('monitoring_read_audit_context')) {
    function monitoring_read_audit_context(): array
    {
        monitoring_start_session();
        $raw = $_SESSION['monitoring_audit_context'] ?? null;
        return monitoring_prepare_audit_log_context($raw);
    }
}

if (!function_exists('monitoring_write_audit_log')) {
    function monitoring_write_audit_log(PDO $conn, ?int $userId, string $action, $context = null): bool
    {
        $actionValue = monitoring_audit_clean_text($action, 255);
        if ($actionValue === null) {
            return false;
        }

        try {
            monitoring_ensure_audit_logs_table($conn);
            $payload = monitoring_prepare_audit_log_context($context ?? monitoring_read_audit_context());

            $statement = $conn->prepare(
                'INSERT INTO audit_logs (user_id, action, ip_address, location, device, browser, os)
                 VALUES (:user_id, :action, :ip_address, :location, :device, :browser, :os)'
            );
            $statement->bindValue(':user_id', ($userId !== null && $userId > 0) ? $userId : null, $userId !== null && $userId > 0 ? PDO::PARAM_INT : PDO::PARAM_NULL);
            $statement->bindValue(':action', $actionValue, PDO::PARAM_STR);
            $statement->bindValue(':ip_address', $payload['ip_address'], $payload['ip_address'] !== null ? PDO::PARAM_STR : PDO::PARAM_NULL);
            $statement->bindValue(':location', $payload['location'], $payload['location'] !== null ? PDO::PARAM_STR : PDO::PARAM_NULL);
            $statement->bindValue(':device', $payload['device'], $payload['device'] !== null ? PDO::PARAM_STR : PDO::PARAM_NULL);
            $statement->bindValue(':browser', $payload['browser'], $payload['browser'] !== null ? PDO::PARAM_STR : PDO::PARAM_NULL);
            $statement->bindValue(':os', $payload['os'], $payload['os'] !== null ? PDO::PARAM_STR : PDO::PARAM_NULL);
            $statement->execute();

            return true;
        } catch (Throwable $_) {
            return false;
        }
    }
}

if (!function_exists('monitoring_audit_cutoff_for_range')) {
    function monitoring_audit_cutoff_for_range(string $range): ?string
    {
        $normalized = strtolower(trim($range));
        if ($normalized === '24h') {
            return date('Y-m-d H:i:s', time() - 86400);
        }
        if ($normalized === '7d') {
            return date('Y-m-d H:i:s', time() - (7 * 86400));
        }
        if ($normalized === '30d') {
            return date('Y-m-d H:i:s', time() - (30 * 86400));
        }

        return null;
    }
}

if (!function_exists('monitoring_map_audit_log_row')) {
    function monitoring_map_audit_log_row(array $row): array
    {
        $displayName = monitoring_audit_clean_text($row['user_full_name'] ?? null, 150);
        if ($displayName === null) {
            $displayName = monitoring_audit_clean_text($row['client_full_name'] ?? null, 150);
        }
        if ($displayName === null) {
            $displayName = monitoring_audit_clean_text($row['username'] ?? null, 150);
        }

        return [
            'id' => isset($row['audit_logs_ID']) ? (int)$row['audit_logs_ID'] : 0,
            'user_id' => isset($row['user_id']) && $row['user_id'] !== null ? (int)$row['user_id'] : null,
            'username' => monitoring_audit_clean_text($row['username'] ?? null, 100),
            'display_name' => $displayName,
            'action' => monitoring_audit_clean_text($row['action'] ?? null, 255),
            'ip_address' => monitoring_audit_clean_text($row['ip_address'] ?? null, 45),
            'location' => monitoring_audit_clean_text($row['location'] ?? null, 255),
            'device' => monitoring_audit_clean_text($row['device'] ?? null, 100),
            'browser' => monitoring_audit_clean_text($row['browser'] ?? null, 100),
            'os' => monitoring_audit_clean_text($row['os'] ?? null, 100),
            'created_at' => monitoring_audit_clean_text($row['created_at'] ?? null, 40),
        ];
    }
}

if (!function_exists('monitoring_fetch_audit_logs')) {
    function monitoring_fetch_audit_logs(PDO $conn, array $filters = []): array
    {
        monitoring_ensure_audit_logs_table($conn);

        $perPage = isset($filters['per_page'])
            ? (int)$filters['per_page']
            : (isset($filters['limit']) ? (int)$filters['limit'] : 10);
        if ($perPage <= 0) {
            $perPage = 10;
        }
        if ($perPage > 200) {
            $perPage = 200;
        }

        $page = isset($filters['page']) ? (int)$filters['page'] : 1;
        if ($page <= 0) {
            $page = 1;
        }

        $range = isset($filters['range']) ? (string)$filters['range'] : '30d';
        $search = monitoring_audit_clean_text($filters['search'] ?? null, 120);
        $cutoff = monitoring_audit_cutoff_for_range($range);

        $userFullNameExpr = "TRIM(CONCAT_WS(' ', NULLIF(TRIM(u.first_name), ''), NULLIF(TRIM(u.middle_name), ''), NULLIF(TRIM(u.last_name), '')))";
        $clientFullNameExpr = "TRIM(CONCAT_WS(' ', NULLIF(TRIM(c.First_name), ''), NULLIF(TRIM(c.Middle_name), ''), NULLIF(TRIM(c.Last_name), '')))";

        $selectSql = 'SELECT al.audit_logs_ID,
                             al.user_id,
                             al.action,
                             al.ip_address,
                             al.location,
                             al.device,
                             al.browser,
                             al.os,
                             al.created_at,
                             u.Username AS username,
                             ' . $userFullNameExpr . ' AS user_full_name,
                             ' . $clientFullNameExpr . ' AS client_full_name';
        $fromSql = ' FROM audit_logs al
                     LEFT JOIN user u ON u.User_id = al.user_id
                     LEFT JOIN client c ON c.User_id = u.User_id
                     WHERE 1 = 1';

        $params = [];
        if ($cutoff !== null) {
            $fromSql .= ' AND al.created_at >= :cutoff';
            $params[':cutoff'] = $cutoff;
        }

        if ($search !== null) {
            $searchValue = '%' . $search . '%';
            $fromSql .= ' AND (
                al.action LIKE :search_action
                OR al.ip_address LIKE :search_ip
                OR al.location LIKE :search_location
                OR al.device LIKE :search_device
                OR al.browser LIKE :search_browser
                OR al.os LIKE :search_os
                OR u.Username LIKE :search_username
                OR ' . $userFullNameExpr . ' LIKE :search_user_full_name
                OR ' . $clientFullNameExpr . ' LIKE :search_client_full_name
            )';
            $params[':search_action'] = $searchValue;
            $params[':search_ip'] = $searchValue;
            $params[':search_location'] = $searchValue;
            $params[':search_device'] = $searchValue;
            $params[':search_browser'] = $searchValue;
            $params[':search_os'] = $searchValue;
            $params[':search_username'] = $searchValue;
            $params[':search_user_full_name'] = $searchValue;
            $params[':search_client_full_name'] = $searchValue;
        }

        $countStatement = $conn->prepare('SELECT COUNT(*)' . $fromSql);
        foreach ($params as $key => $value) {
            $countStatement->bindValue($key, $value, PDO::PARAM_STR);
        }
        $countStatement->execute();
        $total = (int)$countStatement->fetchColumn();

        $totalPages = $total > 0 ? (int)ceil($total / $perPage) : 1;
        if ($page > $totalPages) {
            $page = $totalPages;
        }
        $offset = ($page - 1) * $perPage;

        $statement = $conn->prepare(
            $selectSql
            . $fromSql
            . ' ORDER BY al.created_at DESC, al.audit_logs_ID DESC LIMIT :limit OFFSET :offset'
        );
        foreach ($params as $key => $value) {
            $statement->bindValue($key, $value, PDO::PARAM_STR);
        }
        $statement->bindValue(':limit', $perPage, PDO::PARAM_INT);
        $statement->bindValue(':offset', $offset, PDO::PARAM_INT);
        $statement->execute();

        $rows = $statement->fetchAll(PDO::FETCH_ASSOC) ?: [];
        return [
            'logs' => array_map('monitoring_map_audit_log_row', $rows),
            'total' => $total,
            'page' => $page,
            'per_page' => $perPage,
            'total_pages' => $totalPages,
        ];
    }
}
