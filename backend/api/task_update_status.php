<?php
require_once __DIR__ . '/../rate_limit.php';
monitoring_enforce_rate_limit();
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/connection-pdo.php';
require_once __DIR__ . '/client_service_access.php';
require_once __DIR__ . '/client_service_steps_schema.php';
require_once __DIR__ . '/service_type_helpers.php';
require_once __DIR__ . '/certificate_helpers.php';
require_once __DIR__ . '/task_deadline_monitor.php';
require_once __DIR__ . '/person_name_helpers.php';
require_once __DIR__ . '/task_record_helpers.php';
require_once __DIR__ . '/task_completion_email_helpers.php';

monitoring_bootstrap_api(['POST', 'OPTIONS']);

function resolveStatusId(PDO $conn, string $group, string $name, int $fallback): int {
    $stmt = $conn->prepare(
        'SELECT Status_id
         FROM status
         WHERE Status_group = :grp
           AND LOWER(Status_name) = LOWER(:name)
         LIMIT 1'
    );
    $stmt->execute([':grp' => $group, ':name' => $name]);
    return (int)($stmt->fetchColumn() ?: $fallback);
}

function upsertMetaLine(string $description, string $tag, string $value): string {
    $lines = preg_split('/\R/', $description);
    $next = [];
    $found = false;
    foreach ($lines as $line) {
        if (preg_match('/^\s*\[' . preg_quote($tag, '/') . '\]\s*/i', (string)$line)) {
            if (!$found) {
                $next[] = '[' . $tag . '] ' . $value;
                $found = true;
            }
            continue;
        }
        $next[] = $line;
    }
    if (!$found) {
        $next[] = '[' . $tag . '] ' . $value;
    }
    return implode("\n", $next);
}

function removeMetaLine(string $description, string $tag): string {
    $lines = preg_split('/\R/', $description);
    $next = [];

    foreach ($lines as $line) {
        if (preg_match('/^\s*\[' . preg_quote($tag, '/') . '\]\s*.*$/i', (string)$line)) {
            continue;
        }
        $next[] = $line;
    }

    while (!empty($next) && trim((string)$next[0]) === '') {
        array_shift($next);
    }
    while (!empty($next) && trim((string)$next[count($next) - 1]) === '') {
        array_pop($next);
    }

    return implode("\n", $next);
}

function readMetaLine(string $description, string $tag): string {
    if (preg_match('/^\s*\[' . preg_quote($tag, '/') . '\]\s*([^\r\n]*)\s*$/im', $description, $matches)) {
        return trim((string)($matches[1] ?? ''));
    }
    return '';
}

function resolveTaskPartnerId(string $description): int {
    $value = (int)readMetaLine($description, 'PartnerId');
    return $value > 0 ? $value : 0;
}

function resolveTaskUserDisplayName(array $user): string {
    $fullName = buildPersonName($user['first_name'] ?? '', $user['middle_name'] ?? '', $user['last_name'] ?? '');
    if ($fullName !== '') {
        return $fullName;
    }
    return trim((string)($user['username'] ?? ''));
}

function isTaskSecretaryUser(array $user): bool {
    $roleId = isset($user['role_id']) ? (int)$user['role_id'] : 0;
    if ($roleId === MONITORING_ROLE_SECRETARY) {
        return true;
    }
    return strtolower(trim((string)($user['role_name'] ?? ''))) === 'secretary';
}

function isTaskAccountantUser(array $user): bool {
    $roleId = isset($user['role_id']) ? (int)$user['role_id'] : 0;
    if ($roleId === MONITORING_ROLE_ACCOUNTANT) {
        return true;
    }
    return strtolower(trim((string)($user['role_name'] ?? ''))) === 'accountant';
}

function ensureProgressTag(string $description): string {
    if (preg_match('/^\s*\[Progress\]\s*\d{1,3}\s*$/mi', $description)) {
        return $description;
    }
    $description = trim($description);
    return $description !== '' ? ("[Progress] 0\n" . $description) : '[Progress] 0';
}

function setProgress(string $description, int $progress): string {
    $progress = max(0, min(100, $progress));
    $lines = preg_split('/\R/', $description);
    $next = [];
    $found = false;
    foreach ($lines as $line) {
        if (preg_match('/^\s*\[Progress\]\s*\d{1,3}\s*$/i', (string)$line)) {
            if (!$found) {
                $next[] = '[Progress] ' . $progress;
                $found = true;
            }
            continue;
        }
        $next[] = $line;
    }
    while (!empty($next) && trim((string)$next[0]) === '') {
        array_shift($next);
    }
    while (!empty($next) && trim((string)$next[count($next) - 1]) === '') {
        array_pop($next);
    }
    if (!$found) {
        array_unshift($next, '[Progress] ' . $progress);
    }
    return implode("\n", $next);
}

function fetchTask(PDO $conn, int $taskId): ?array {
    $stmt = $conn->prepare(
        'SELECT
            cs.Client_services_ID AS id,
            cs.Name AS name,
            COALESCE(cs.Steps, "") AS description,
            cs.Date AS due_date,
            cs.Status_ID AS status_id,
            st.Status_name AS status_name,
            cs.Client_ID AS client_id,
            cs.Services_type_Id AS service_id,
            s.Name AS raw_service_name,
            s.description AS service_description,
            ' . monitoring_service_type_label_sql('s') . ' AS service_name,
            cs.User_ID AS accountant_id,
            u.Username AS accountant_name,
            CONCAT_WS(" ", c.First_name, c.Middle_name, c.Last_name) AS client_name
         FROM client_services cs
         LEFT JOIN status st ON st.Status_id = cs.Status_ID
         LEFT JOIN services_type s ON s.Services_type_Id = cs.Services_type_Id
         LEFT JOIN user u ON u.User_id = cs.User_ID
         LEFT JOIN client c ON c.Client_ID = cs.Client_ID
         WHERE cs.Client_services_ID = :id
         LIMIT 1'
    );
    $stmt->execute([':id' => $taskId]);
    $row = $stmt->fetch(PDO::FETCH_ASSOC);
    return $row ?: null;
}

function normalizeTaskStatus(string $statusName, string $description): string {
    if (preg_match('/^\s*\[Declined reason\]\s*/mi', $description)) {
        return 'Declined';
    }
    if (preg_match('/^\s*\[Done\]\s*$/mi', $description)) {
        return 'Completed';
    }

    $status = strtolower(trim($statusName));
    if ($status === 'cancelled' || $status === 'declined' || $status === 'canceled') {
        return 'Declined';
    }
    if ($status === 'completed' || $status === 'done') {
        return 'Completed';
    }
    if ($status === 'overdue') {
        return 'Overdue';
    }
    if ($status === 'incomplete') {
        return 'Incomplete';
    }
    if (extractProgress($description) >= 100) {
        return 'Incomplete';
    }
    if ($status === 'in progress' || $status === 'started') {
        return 'In Progress';
    }
    if ($status === 'not started' || $status === 'pending' || $status === '') {
        return 'Not Started';
    }
    return $statusName !== '' ? $statusName : 'Not Started';
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    monitoring_respond(405, ['success' => false, 'message' => 'Method not allowed']);
}

try {
    $sessionUser = monitoring_require_auth();
    $conn->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    monitoring_ensure_client_service_steps_column_supports_long_text($conn);

    $raw = file_get_contents('php://input');
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        monitoring_respond(400, ['success' => false, 'message' => 'Invalid JSON payload']);
    }

    $taskId = isset($data['task_id']) ? (int)$data['task_id'] : 0;
    if ($taskId <= 0) {
        monitoring_respond(422, ['success' => false, 'message' => 'task_id is required']);
    }

    $statusInput = isset($data['status']) ? trim((string)$data['status']) : '';
    if (strcasecmp($statusInput, 'Decline') === 0) {
        $statusInput = 'Declined';
    }

    $hasAccountant = array_key_exists('accountant_id', $data);
    $hasPartner = array_key_exists('partner_id', $data);
    $hasClient = array_key_exists('client_id', $data);
    $hasService = array_key_exists('service', $data) && trim((string)$data['service']) !== '';
    $hasDeadline = array_key_exists('deadline', $data);
    $hasDescription = array_key_exists('description', $data);
    $hasProgressAdd = array_key_exists('progress_add', $data);
    $hasStatus = $statusInput !== '';

    if (!$hasAccountant && !$hasPartner && !$hasClient && !$hasService && !$hasDeadline && !$hasDescription && !$hasProgressAdd && !$hasStatus) {
        monitoring_respond(422, ['success' => false, 'message' => 'No update fields were provided']);
    }

    $task = fetchTask($conn, $taskId);
    if (!$task) {
        monitoring_respond(404, ['success' => false, 'message' => 'Task not found']);
    }

    if (monitoring_user_has_any_role($sessionUser, [MONITORING_ROLE_ACCOUNTANT])) {
        $taskPartnerId = resolveTaskPartnerId((string)($task['description'] ?? ''));
        if ((int)($task['accountant_id'] ?? 0) !== (int)$sessionUser['id'] && $taskPartnerId !== (int)$sessionUser['id']) {
            monitoring_auth_respond(403, ['success' => false, 'message' => 'Access denied.']);
        }
    } elseif (!monitoring_user_has_any_role($sessionUser, [MONITORING_ROLE_ADMIN, MONITORING_ROLE_SECRETARY])) {
        monitoring_auth_respond(403, ['success' => false, 'message' => 'Access denied.']);
    }

    $notStartedId = resolveStatusId($conn, 'TASK', 'Not Started', 10);
    $inProgressId = resolveStatusId($conn, 'TASK', 'In Progress', 11);
    $completedId = resolveStatusId($conn, 'TASK', 'Completed', 12);
    $cancelledId = resolveStatusId($conn, 'TASK', 'Cancelled', 13);
    $incompleteId = resolveStatusId($conn, 'TASK', 'Incomplete', 20);

    $currentDescription = (string)$task['description'];
    // Captured before anything below mutates it. The completion email keys off
    // the transition into Completed, not off the task merely being Completed -
    // otherwise every later save on a finished task re-mails the client.
    $wasCompletedBeforeUpdate = normalizeTaskStatus(
        (string)($task['status_name'] ?? ''),
        (string)$task['description']
    ) === 'Completed';
    $currentStatusId = isset($task['status_id']) ? (int)$task['status_id'] : $notStartedId;
    $currentClientId = isset($task['client_id']) ? (int)$task['client_id'] : 0;
    $currentServiceId = isset($task['service_id']) ? (int)$task['service_id'] : 0;
    $currentServiceName = isset($task['service_name']) ? trim((string)$task['service_name']) : '';
    // fetchTask returns both spellings: service_name is the derived display
    // label, raw_service_name the services_type.Name the label was built from.
    $currentServiceRawName = isset($task['raw_service_name']) ? trim((string)$task['raw_service_name']) : '';
    $currentAssigneeId = isset($task['accountant_id']) ? (int)$task['accountant_id'] : 0;
    $currentPartnerId = resolveTaskPartnerId($currentDescription);
    $conn->beginTransaction();

    $nextAssigneeId = $currentAssigneeId;
    if ($hasAccountant) {
        $nextAssigneeId = (int)$data['accountant_id'];
        if ($nextAssigneeId > 0) {
            $nextAssigneeUser = fetchTaskAssignableUser($conn, $nextAssigneeId);
            if ($nextAssigneeUser === null) {
                $conn->rollBack();
                monitoring_respond(422, ['success' => false, 'message' => 'Invalid accountant_id']);
            }
        }
        $updTaskUser = $conn->prepare('UPDATE client_services SET User_ID = :uid WHERE Client_services_ID = :id');
        $updTaskUser->execute([
            ':uid' => ($nextAssigneeId > 0 ? $nextAssigneeId : null),
            ':id' => $taskId,
        ]);
    }

    $nextAssigneeUser = $nextAssigneeId > 0 ? fetchTaskAssignableUser($conn, $nextAssigneeId) : null;
    $nextPartnerId = $hasPartner ? (int)$data['partner_id'] : $currentPartnerId;
    $nextPartnerUser = null;
    if ($nextPartnerId > 0) {
        $nextPartnerUser = fetchTaskAssignableUser($conn, $nextPartnerId);
        if ($nextPartnerUser === null) {
            $conn->rollBack();
            monitoring_respond(422, ['success' => false, 'message' => 'Invalid partner_id']);
        }
    } else {
        $nextPartnerId = 0;
    }

    // Resolved ahead of the partner rule below, which turns on the service the
    // task ends up with rather than the one it arrived with. Every failure path
    // between here and the commit rolls back, so writing first is safe.
    if ($hasService) {
        $serviceName = trim((string)$data['service']);
        $service = monitoring_find_service_type($conn, $serviceName, isset($data['service_id']) ? (int)$data['service_id'] : 0, false);
        if ($service === null) {
            $conn->rollBack();
            monitoring_respond(422, ['success' => false, 'message' => 'Invalid service. Select a service from the list.']);
        }
        $newServiceId = (int)$service['id'];

        $updTaskService = $conn->prepare('UPDATE client_services SET Services_type_Id = :sid WHERE Client_services_ID = :id');
        $updTaskService->execute([':sid' => $newServiceId, ':id' => $taskId]);
        $currentServiceId = $newServiceId;
        $currentServiceName = (string)$service['label'];
        $currentServiceRawName = (string)$service['name'];
    }

    if ($nextAssigneeUser !== null && isTaskSecretaryUser($nextAssigneeUser)) {
        // On Processing the partner is optional - the secretary may work solo.
        if ($nextPartnerId <= 0 && !monitoring_secretary_may_work_solo($currentServiceRawName, $currentServiceName)) {
            $conn->rollBack();
            monitoring_respond(422, ['success' => false, 'message' => 'Please select an accountant partner when assigning the task to a secretary.']);
        }
        // A partner that was supplied is still validated either way; "optional"
        // means it may be absent, not that a bad one gets through.
        if ($nextPartnerId > 0) {
            if ($nextPartnerId === $nextAssigneeId) {
                $conn->rollBack();
                monitoring_respond(422, ['success' => false, 'message' => 'The partner accountant must be different from the main assignee.']);
            }
            if ($nextPartnerUser === null || !isTaskAccountantUser($nextPartnerUser)) {
                $conn->rollBack();
                monitoring_respond(422, ['success' => false, 'message' => 'Partner must be an accountant.']);
            }
        }
    } else {
        $nextPartnerId = 0;
        $nextPartnerUser = null;
    }

    if ($hasClient) {
        $newClientId = (int)$data['client_id'];
        if ($newClientId <= 0) {
            $conn->rollBack();
            monitoring_respond(422, ['success' => false, 'message' => 'Invalid client_id']);
        }
        $checkClient = $conn->prepare('SELECT Client_ID FROM client WHERE Client_ID = :id LIMIT 1');
        $checkClient->execute([':id' => $newClientId]);
        if (!$checkClient->fetchColumn()) {
            $conn->rollBack();
            monitoring_respond(404, ['success' => false, 'message' => 'Client not found']);
        }
        $updClient = $conn->prepare('UPDATE client_services SET Client_ID = :cid WHERE Client_services_ID = :id');
        $updClient->execute([':cid' => $newClientId, ':id' => $taskId]);
        $currentClientId = $newClientId;
    }

    if ($hasDeadline) {
        $deadline = trim((string)$data['deadline']);
        if ($deadline === '') {
            $updDate = $conn->prepare('UPDATE client_services SET Date = NULL WHERE Client_services_ID = :id');
            $updDate->execute([':id' => $taskId]);
        } elseif (preg_match('/^\d{4}-\d{2}-\d{2}$/', $deadline)) {
            $updDate = $conn->prepare('UPDATE client_services SET Date = :d WHERE Client_services_ID = :id');
            $updDate->execute([':d' => $deadline, ':id' => $taskId]);
            $currentDescription = upsertMetaLine($currentDescription, 'Deadline', $deadline);
        } else {
            $currentDescription = upsertMetaLine($currentDescription, 'Deadline', $deadline);
        }
    }

    if ($hasDescription) {
        $incomingDescription = trim((string)$data['description']);
        $currentDescription = ensureProgressTag($incomingDescription);
    } else {
        $currentDescription = ensureProgressTag($currentDescription);
    }

    if ($hasProgressAdd) {
        $progressAdd = (int)$data['progress_add'];
        $next = extractProgress($currentDescription) + $progressAdd;
        $next = max(0, min(100, $next));
        $currentDescription = setProgress($currentDescription, $next);
    }

    if ($nextPartnerUser !== null) {
        $currentDescription = upsertMetaLine($currentDescription, 'PartnerId', (string)$nextPartnerId);
        $currentDescription = upsertMetaLine($currentDescription, 'PartnerName', resolveTaskUserDisplayName($nextPartnerUser));
    } else {
        $currentDescription = removeMetaLine($currentDescription, 'PartnerId');
        $currentDescription = removeMetaLine($currentDescription, 'PartnerName');
    }

    $statusShouldFollowProgress = false;

    if ($hasStatus) {
        $normalizedStatus = strtolower($statusInput);
        $reason = isset($data['reason']) ? trim((string)$data['reason']) : '';

        if ($normalizedStatus === 'done' || $normalizedStatus === 'completed') {
            $currentStatusId = $completedId;
            $currentDescription = removeMetaLine($currentDescription, 'Declined reason');
            if (!preg_match('/^\s*\[Done\]\s*$/mi', $currentDescription)) {
                $currentDescription = trim($currentDescription);
                $currentDescription = $currentDescription !== '' ? ($currentDescription . "\n[Done]") : '[Done]';
            }
        } elseif ($normalizedStatus === 'declined' || $normalizedStatus === 'cancelled' || $normalizedStatus === 'canceled') {
            $currentStatusId = $cancelledId;
            $currentDescription = removeMetaLine($currentDescription, 'Done');
            if (!preg_match('/^\s*\[Declined reason\]\s*/mi', $currentDescription)) {
                $declineText = $reason !== '' ? $reason : 'Declined';
                $currentDescription = trim($currentDescription);
                $currentDescription = $currentDescription !== ''
                    ? ($currentDescription . "\n[Declined reason] " . $declineText)
                    : ('[Declined reason] ' . $declineText);
            }
        } elseif ($normalizedStatus === 'incomplete') {
            $currentDescription = removeMetaLine($currentDescription, 'Done');
            $currentDescription = removeMetaLine($currentDescription, 'Declined reason');
            $statusShouldFollowProgress = true;
        } elseif ($normalizedStatus === 'in progress' || $normalizedStatus === 'started' || $normalizedStatus === 'start') {
            $currentDescription = removeMetaLine($currentDescription, 'Done');
            $currentDescription = removeMetaLine($currentDescription, 'Declined reason');
            $statusShouldFollowProgress = true;
        } elseif ($normalizedStatus === 'not started' || $normalizedStatus === 'pending') {
            $currentDescription = removeMetaLine($currentDescription, 'Done');
            $currentDescription = removeMetaLine($currentDescription, 'Declined reason');
            $statusShouldFollowProgress = true;
        } else {
            // Backward compatibility: allow service name via status field.
            $serviceFromStatus = monitoring_find_service_type($conn, $statusInput, 0, false);
            if ($serviceFromStatus === null) {
                $conn->rollBack();
                monitoring_respond(422, ['success' => false, 'message' => 'Invalid status']);
            }
            $serviceIdFromStatus = (int)$serviceFromStatus['id'];
            $updTaskService = $conn->prepare('UPDATE client_services SET Services_type_Id = :sid WHERE Client_services_ID = :id');
            $updTaskService->execute([':sid' => $serviceIdFromStatus, ':id' => $taskId]);
            $currentServiceId = $serviceIdFromStatus;
            $currentServiceName = (string)$serviceFromStatus['label'];
            // Kept in step with the label so the two never describe different
            // services - nothing below reads it yet, but a stale pair is a trap.
            $currentServiceRawName = (string)$serviceFromStatus['name'];
        }
    } else {
        $hasDoneTag = preg_match('/^\s*\[Done\]\s*$/mi', $currentDescription) === 1;
        $hasDeclinedReason = preg_match('/^\s*\[Declined reason\]\s*/mi', $currentDescription) === 1;
        if (!$hasDoneTag && !$hasDeclinedReason) {
            $statusShouldFollowProgress = true;
        }
    }

    if ($statusShouldFollowProgress) {
        $progress = extractProgress($currentDescription);
        if ($progress >= 100) {
            $currentStatusId = $incompleteId;
        } elseif ($progress > 0) {
            $currentStatusId = $inProgressId;
        } else {
            $currentStatusId = $notStartedId;
        }
    }

    $serviceAccessState = $currentClientId > 0
        ? monitoring_client_service_access_state($conn, $currentClientId)
        : ['business_registered' => true, 'restriction_reason' => null];
    if (
        $currentClientId > 0
        && $currentServiceName !== ''
        && empty($serviceAccessState['business_registered'])
        && !monitoring_service_name_is_processing($currentServiceName)
    ) {
        $conn->rollBack();
        monitoring_respond(422, [
            'success' => false,
            'message' => monitoring_client_service_restriction_message(
                false,
                $serviceAccessState['restriction_reason'] ?? null
            ),
            'allowed_services' => ['Processing'],
        ]);
    }

    $updTask = $conn->prepare(
        'UPDATE client_services
         SET Steps = :steps,
             Status_ID = :sid
         WHERE Client_services_ID = :id'
    );
    $updTask->execute([
        ':steps' => $currentDescription,
        ':sid' => $currentStatusId,
        ':id' => $taskId,
    ]);

    $conn->commit();

    try {
        monitoring_run_task_deadline_monitor($conn);
    } catch (Throwable $__) {
        // Do not block task updates if deadline monitoring fails.
    }

    $updated = fetchTask($conn, $taskId);
    if (!$updated) {
        monitoring_respond(404, ['success' => false, 'message' => 'Task not found after update']);
    }

    $descriptionOut = (string)$updated['description'];
    $deadline = '';
    if (preg_match('/^\s*\[Deadline\]\s*([^\r\n]+)\s*$/mi', $descriptionOut, $m)) {
        $deadline = trim((string)$m[1]);
    } elseif (!empty($updated['due_date'])) {
        $deadline = (string)$updated['due_date'];
    }

    $statusOut = normalizeTaskStatus((string)($updated['status_name'] ?? ''), $descriptionOut);
    $partnerIdOut = resolveTaskPartnerId($descriptionOut);
    $partnerNameOut = readMetaLine($descriptionOut, 'PartnerName');
    $certificateResult = null;
    $completionEmailResult = null;
    if ($statusOut === 'Completed') {
        try {
            $certificateResult = monitoring_certificate_issue_for_client_service($conn, $taskId, $sessionUser);
        } catch (Throwable $__) {
            $certificateResult = [
                'attempted' => true,
                'issued' => false,
                'status' => 'failed',
                'message' => 'The service was completed, but certificate generation failed.',
            ];
        }

        // Only on the transition into Completed, and only when the certificate
        // mail did not already tell the client the same thing - that one opens
        // with "your service has been completed" and carries the certificate,
        // so sending both would be two emails about one event.
        if (!$wasCompletedBeforeUpdate && empty($certificateResult['sent'])) {
            try {
                $completionEmailResult = monitoring_send_task_completion_email($conn, $taskId);
            } catch (Throwable $__) {
                $completionEmailResult = [
                    'attempted' => true,
                    'sent' => false,
                    'status' => 'failed',
                    'message' => 'The task was completed, but the email could not be sent.',
                ];
            }
        }
    }
    if ($partnerIdOut > 0) {
        $partnerUserOut = fetchTaskAssignableUser($conn, $partnerIdOut);
        if ($partnerUserOut !== null) {
            $partnerNameOut = resolveTaskUserDisplayName($partnerUserOut);
        }
    }

    monitoring_respond(200, [
        'success' => true,
        'task' => [
            'id' => isset($updated['id']) ? (int)$updated['id'] : null,
            'task_id' => isset($updated['id']) ? (int)$updated['id'] : null,
            'task_ref_id' => null,
            'title' => $updated['name'] ?? null,
            'name' => $updated['name'] ?? null,
            'description' => $descriptionOut,
            'status' => $statusOut,
            'service' => $updated['service_name'] ?? null,
            'service_name' => $updated['service_name'] ?? null,
            'service_label' => $updated['service_name'] ?? null,
            'raw_service_name' => $updated['raw_service_name'] ?? null,
            'service_description' => !empty($updated['service_description']) ? $updated['service_description'] : null,
            'service_id' => isset($updated['service_id']) ? (int)$updated['service_id'] : null,
            'deadline' => $deadline !== '' ? $deadline : null,
            'due_date' => $deadline !== '' ? $deadline : ($updated['due_date'] ?? null),
            'client_id' => isset($updated['client_id']) ? (int)$updated['client_id'] : null,
            'client_name' => $updated['client_name'] ?? null,
            'accountant_id' => isset($updated['accountant_id']) ? (int)$updated['accountant_id'] : null,
            'accountant_name' => $updated['accountant_name'] ?? null,
            'partner_id' => $partnerIdOut > 0 ? $partnerIdOut : null,
            'partner_name' => $partnerNameOut !== '' ? $partnerNameOut : null,
        ],
        'certificate' => $certificateResult,
        'completion_email' => $completionEmailResult,
    ]);
} catch (Throwable $e) {
    if (isset($conn) && $conn instanceof PDO && $conn->inTransaction()) {
        $conn->rollBack();
    }
    error_log('task_update_status error: ' . $e->getMessage());
    monitoring_respond(500, ['success' => false, 'message' => 'Server error']);
}
