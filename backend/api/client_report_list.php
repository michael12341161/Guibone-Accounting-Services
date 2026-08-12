<?php
/**
 * Lists uploaded audit and tax reports.
 *
 * Staff see every client's reports, or one client's with `client_id`. A client
 * account is pinned to its own records: the parameter is ignored for that role
 * rather than trusted, so a hand-edited request cannot read another client's
 * filings.
 */
require_once __DIR__ . '/../rate_limit.php';
monitoring_enforce_rate_limit();
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/connection-pdo.php';
require_once __DIR__ . '/client_report_helpers.php';

monitoring_bootstrap_api(['GET', 'OPTIONS']);

try {
    if (strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? '')) !== 'GET') {
        monitoring_respond(405, ['success' => false, 'message' => 'Method not allowed']);
    }

    $conn->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

    $sessionUser = monitoring_require_auth();
    $roleId = (int)($sessionUser['role_id'] ?? 0);
    $isClientRole = $roleId === MONITORING_ROLE_CLIENT;

    if ($isClientRole) {
        $clientId = (int)($sessionUser['client_id'] ?? 0);
        if ($clientId <= 0) {
            monitoring_respond(200, ['success' => true, 'reports' => []]);
        }
    } else {
        monitoring_require_role_or_any_module_access(
            $conn,
            [MONITORING_ROLE_ADMIN, MONITORING_ROLE_SECRETARY],
            [
                ['module' => 'client-reports', 'action' => 'upload'],
                ['module' => 'client-reports', 'action' => 'view-only'],
            ],
            $sessionUser
        );

        $clientIdRaw = isset($_GET['client_id']) ? trim((string)$_GET['client_id']) : '';
        $clientId = ctype_digit($clientIdRaw) ? (int)$clientIdRaw : 0;
    }

    $reports = monitoring_client_report_fetch_rows($conn, [
        'client_id' => $clientId,
        'report_type' => $_GET['report_type'] ?? '',
    ]);

    if ($isClientRole) {
        // Delivery notes are an operational detail for staff; the client only
        // needs the report itself.
        $reports = array_map(static function (array $report): array {
            unset($report['email_status'], $report['email_message'], $report['uploaded_by']);
            return $report;
        }, $reports);
    }

    monitoring_respond(200, [
        'success' => true,
        'reports' => $reports,
        'client_id' => $clientId > 0 ? $clientId : null,
    ]);
} catch (Throwable $e) {
    error_log('client_report_list error: ' . $e->getMessage());
    monitoring_respond(500, ['success' => false, 'message' => 'Server error']);
}
