<?php
require_once __DIR__ . '/../rate_limit.php';
monitoring_enforce_rate_limit();
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/connection-pdo.php';
require_once __DIR__ . '/consultation_slot_helpers.php';

monitoring_bootstrap_api(['GET', 'POST', 'OPTIONS']);

try {
    $sessionUser = monitoring_require_auth();
    $conn->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        monitoring_require_roles(
            [MONITORING_ROLE_ADMIN, MONITORING_ROLE_SECRETARY, MONITORING_ROLE_CLIENT],
            $sessionUser
        );

        $settings = monitoring_load_consultation_slot_settings($conn);

        monitoring_respond(200, [
            'success' => true,
            'slots' => $settings['slots'],
            'blocked' => $settings['blocked'],
            'archived' => $settings['archived'],
        ]);
    }

    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        monitoring_respond(405, ['success' => false, 'message' => 'Method not allowed']);
    }

    monitoring_require_roles([MONITORING_ROLE_ADMIN], $sessionUser);

    $raw = file_get_contents('php://input');
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        monitoring_respond(400, ['success' => false, 'message' => 'Invalid JSON payload']);
    }

    $slotsInput = $data['slots'] ?? null;
    if (!is_array($slotsInput)) {
        monitoring_respond(422, ['success' => false, 'message' => 'slots must be an array']);
    }

    if (count($slotsInput) > MONITORING_CONSULTATION_SLOT_LIMIT) {
        monitoring_respond(422, [
            'success' => false,
            'message' => 'Too many consultation times. Keep it under 500 entries.',
        ]);
    }

    // `blocked` is optional so an older client posting only `slots` cannot wipe
    // the times an admin already marked unavailable.
    $blockedInput = $data['blocked'] ?? null;
    if ($blockedInput !== null && !is_array($blockedInput)) {
        monitoring_respond(422, ['success' => false, 'message' => 'blocked must be an array']);
    }
    if (is_array($blockedInput) && count($blockedInput) > MONITORING_CONSULTATION_BLOCKED_LIMIT) {
        monitoring_respond(422, [
            'success' => false,
            'message' => 'Too many unavailable times. Keep it under 2000 entries.',
        ]);
    }

    // `archived` is optional for the same reason as `blocked`: an older client
    // posting only `slots` must not throw away archived times.
    $archivedInput = $data['archived'] ?? null;
    if ($archivedInput !== null && !is_array($archivedInput)) {
        monitoring_respond(422, ['success' => false, 'message' => 'archived must be an array']);
    }
    if (is_array($archivedInput) && count($archivedInput) > MONITORING_CONSULTATION_SLOT_LIMIT) {
        monitoring_respond(422, [
            'success' => false,
            'message' => 'Too many archived times. Keep it under 500 entries.',
        ]);
    }

    $existingSettings = monitoring_load_consultation_slot_settings($conn);
    $normalizedSlots = monitoring_normalize_consultation_slots($slotsInput);
    $normalizedBlocked = monitoring_prune_past_consultation_blocks(
        is_array($blockedInput)
            ? monitoring_normalize_consultation_blocked_slots($blockedInput)
            : $existingSettings['blocked']
    );
    $normalizedArchived = is_array($archivedInput)
        ? monitoring_normalize_consultation_slots($archivedInput)
        : $existingSettings['archived'];

    $saved = monitoring_save_consultation_slot_settings(
        $conn,
        $normalizedSlots,
        $normalizedBlocked,
        $normalizedArchived
    );

    monitoring_respond(200, [
        'success' => true,
        'message' => 'Consultation times saved successfully.',
        'slots' => $saved['slots'],
        'blocked' => $saved['blocked'],
        'archived' => $saved['archived'],
    ]);
} catch (Throwable $e) {
    error_log('consultation_slot_settings error: ' . $e->getMessage());
    monitoring_respond(500, ['success' => false, 'message' => 'Server error']);
}
