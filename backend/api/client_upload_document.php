<?php
require_once __DIR__ . '/../rate_limit.php';
monitoring_enforce_rate_limit();
require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/connection-pdo.php';
require_once __DIR__ . '/document_helpers.php';
require_once __DIR__ . '/status_helpers.php';
require_once __DIR__ . '/notification_helpers.php';
require_once __DIR__ . '/document_upload_input_helpers.php';
require_once __DIR__ . '/document_upload_email_helpers.php';

monitoring_bootstrap_api(['POST', 'OPTIONS']);

function quoteIdentifier(string $name): string {
    return '`' . str_replace('`', '``', $name) . '`';
}

function tableExists(PDO $conn, string $table): bool {
    try {
        $stmt = $conn->prepare('SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME LIKE :table LIMIT 1');
        $stmt->execute([':table' => $table]);
        return (bool)$stmt->fetchColumn();
    } catch (Throwable $__) {
        return false;
    }
}

/**
 * Column metadata, keyed the way SHOW COLUMNS keys it.
 *
 * The nullability check below reads `Null`/`Default`, so information_schema has
 * to be asked for those columns and the names mapped over. Selecting COLUMN_NAME
 * alone made isNullableOrHasDefault() read two absent keys and conclude "NOT NULL
 * with no default" for every column that exists - which failed every upload with
 * a 500 on a schema that was fine.
 */
function getColumnInfo(PDO $conn, string $table, string $column): ?array {
    try {
        $sql = 'SELECT COLUMN_NAME, IS_NULLABLE, COLUMN_DEFAULT, EXTRA
                FROM information_schema.COLUMNS
                WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :table_name AND COLUMN_NAME LIKE :column
                LIMIT 1';
        $stmt = $conn->prepare($sql);
        $stmt->execute([':table_name' => $table, ':column' => $column]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC) ?: null;
        if ($row === null) {
            return null;
        }

        return [
            'Field' => (string)($row['COLUMN_NAME'] ?? $column),
            'Null' => (string)($row['IS_NULLABLE'] ?? 'NO'),
            'Default' => $row['COLUMN_DEFAULT'] ?? null,
            'Extra' => (string)($row['EXTRA'] ?? ''),
        ];
    } catch (Throwable $__) {
        return null;
    }
}

function isNullableOrHasDefault(?array $column): bool {
    if ($column === null) {
        return true;
    }

    if (strtoupper((string)($column['Null'] ?? 'NO')) === 'YES') {
        return true;
    }

    if (stripos((string)($column['Extra'] ?? ''), 'auto_increment') !== false) {
        return true;
    }

    // MariaDB reports the literal string "NULL" for an explicit NULL default.
    $default = $column['Default'] ?? null;
    return $default !== null && strcasecmp((string)$default, 'NULL') !== 0;
}

function syncLatestBusinessStatusFromDocument(PDO $conn, int $clientId, int $documentTypeId): void {
    if ($clientId <= 0 || $documentTypeId <= 0) {
        return;
    }
    if (!in_array($documentTypeId, monitoring_document_business_permit_type_ids($conn), true)) {
        return;
    }
    if (!tableExists($conn, 'business')) {
        return;
    }

    $businessStatusColumn = getColumnInfo($conn, 'business', 'Status_id');
    if ($businessStatusColumn === null) {
        return;
    }

    $registeredStatusId = monitoring_resolve_business_status_id($conn, 'Registered');
    if ($registeredStatusId === null) {
        return;
    }

    $businessIdStmt = $conn->prepare(
        'SELECT Business_id
         FROM business
         WHERE Client_ID = :client_id
         ORDER BY Business_id DESC
         LIMIT 1'
    );
    $businessIdStmt->execute([':client_id' => $clientId]);
    $businessId = (int)($businessIdStmt->fetchColumn() ?: 0);
    if ($businessId <= 0) {
        return;
    }

    $update = $conn->prepare(
        'UPDATE business
         SET Status_id = :status_id
         WHERE Business_id = :business_id'
    );
    $update->execute([
        ':status_id' => $registeredStatusId,
        ':business_id' => $businessId,
    ]);
}

try {
    $requestMethod = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? ''));
    if ($requestMethod !== 'POST') {
        monitoring_respond(405, ['success' => false, 'message' => 'Method not allowed']);
    }

    // A batch big enough to pass post_max_size makes PHP discard the entire
    // body - $_POST and $_FILES both arrive empty. Without this the request
    // would be rejected as "client_id is required", which sends whoever is
    // debugging it looking in exactly the wrong place.
    if (empty($_POST) && empty($_FILES) && (int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 0) {
        monitoring_respond(413, [
            'success' => false,
            'message' => 'The upload is larger than this server accepts in one request. Send fewer documents at a time.',
        ]);
    }

    $clientIdRaw = isset($_POST['client_id']) ? trim((string)$_POST['client_id']) : '';
    if ($clientIdRaw === '' || !ctype_digit($clientIdRaw)) {
        monitoring_respond(400, ['success' => false, 'message' => 'client_id is required']);
    }
    $clientId = (int)$clientIdRaw;

    $uploadRequests = monitoring_document_upload_collect_requests($_POST, $_FILES);
    if (empty($uploadRequests)) {
        monitoring_respond(400, ['success' => false, 'message' => 'No file uploaded']);
    }

    if (count($uploadRequests) > MONITORING_DOCUMENT_UPLOAD_MAX_BATCH) {
        monitoring_respond(422, [
            'success' => false,
            'message' => 'Send at most ' . MONITORING_DOCUMENT_UPLOAD_MAX_BATCH . ' documents in one upload.',
        ]);
    }

    // Errors name the document they belong to only when there is more than one
    // to tell apart, so a single upload still answers exactly as it always has.
    $isBatch = count($uploadRequests) > 1;

    $conn->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

    // Read the name, inbox and account id here rather than a bare existence
    // check: the same row answers "does this client exist" and "who is told
    // about the upload" once the file is stored.
    $client = monitoring_document_upload_fetch_client($conn, $clientId);
    if ($client === null) {
        monitoring_respond(404, ['success' => false, 'message' => 'Client not found']);
    }

    $sessionUser = monitoring_read_session_user(true);
    $hasSignupUploadAccess = monitoring_guest_can_upload_signup_documents($clientId);
    if ($sessionUser === null) {
        if (!$hasSignupUploadAccess) {
            monitoring_auth_respond(401, ['success' => false, 'message' => 'Authentication is required.']);
        }
    } else {
        monitoring_require_roles([MONITORING_ROLE_ADMIN], $sessionUser);
    }

    if (!tableExists($conn, 'documents')) {
        monitoring_respond(500, ['success' => false, 'message' => 'documents table is required for client document uploads']);
    }

    $clientColumn = getColumnInfo($conn, 'documents', 'Client_ID');
    if ($clientColumn === null) {
        monitoring_respond(500, ['success' => false, 'message' => 'documents table must include Client_ID for client document uploads']);
    }

    $documentTypeColumn = getColumnInfo($conn, 'documents', 'Document_type_ID');
    if ($documentTypeColumn === null) {
        monitoring_respond(500, ['success' => false, 'message' => 'documents table must include Document_type_ID for typed document uploads']);
    }

    $statusColumn = getColumnInfo($conn, 'documents', 'Status_id');
    $durationDaysColumn = getColumnInfo($conn, 'documents', 'duration_days');
    $expirationDateColumn = getColumnInfo($conn, 'documents', 'expiration_date');

    $appointmentColumn = getColumnInfo($conn, 'documents', 'appointment_id');
    if ($appointmentColumn !== null && !isNullableOrHasDefault($appointmentColumn)) {
        monitoring_respond(500, ['success' => false, 'message' => 'documents.appointment_id must allow NULL for client document uploads']);
    }

    $hasDocumentTypeTable = tableExists($conn, 'document_type');

    // Phase 1 - resolve and check every document before a single byte is moved.
    // A batch that fails does so with nothing stored, so the client's Documents
    // page never ends up holding half of what the uploader intended to send.
    $prepared = [];
    $seenDocumentTypeIds = [];
    foreach ($uploadRequests as $index => $request) {
        $position = $index + 1;
        $documentTypeIdRaw = (string)$request['document_type_id'];
        if ($documentTypeIdRaw === '' || !ctype_digit($documentTypeIdRaw)) {
            monitoring_respond(400, [
                'success' => false,
                'message' => $isBatch
                    ? 'document_type_id is required for document ' . $position . '.'
                    : 'document_type_id is required',
            ]);
        }
        $documentTypeId = (int)$documentTypeIdRaw;

        $ensuredType = null;
        if ($hasDocumentTypeTable) {
            $ensuredType = monitoring_document_find_type($conn, $documentTypeId);
            if ($ensuredType === null) {
                monitoring_respond(404, ['success' => false, 'message' => 'Document type not found']);
            }
        }

        $documentTypeName = trim((string)($ensuredType['name'] ?? (monitoring_document_known_types()[$documentTypeId] ?? '')));
        $documentLabel = monitoring_document_upload_type_label($documentTypeName);
        // Only meaningful in a batch, where a message has to say which of
        // several documents it is about.
        $problemPrefix = $isBatch ? $documentLabel . ': ' : '';

        // Two files for one slot cannot both be "the current copy", and the
        // insert order would silently decide which one won.
        if (isset($seenDocumentTypeIds[$documentTypeId])) {
            monitoring_respond(422, [
                'success' => false,
                'message' => 'Only one file can be sent for ' . $documentLabel . ' in a single upload.',
            ]);
        }
        $seenDocumentTypeIds[$documentTypeId] = true;

        $durationDaysInput = null;
        $durationDaysRaw = (string)$request['duration_days'];
        if ($durationDaysRaw !== '') {
            if (!ctype_digit($durationDaysRaw) || (int)$durationDaysRaw <= 0) {
                monitoring_respond(422, [
                    'success' => false,
                    'message' => $problemPrefix . 'duration_days must be a positive integer',
                ]);
            }
            $durationDaysInput = (int)$durationDaysRaw;
        }

        $allowedDurationDays = monitoring_document_allowed_duration_days($documentTypeName);
        if ($durationDaysInput !== null && !empty($allowedDurationDays) && !in_array($durationDaysInput, $allowedDurationDays, true)) {
            monitoring_respond(422, [
                'success' => false,
                'message' => 'Invalid duration_days for ' . ($documentTypeName !== '' ? $documentTypeName : 'this document') . '.',
            ]);
        }

        $file = $request['file'];
        $problem = monitoring_document_upload_file_problem($file);
        if ($problem !== '') {
            monitoring_respond(400, ['success' => false, 'message' => $problemPrefix . $problem]);
        }

        $prepared[] = [
            'document_type_id' => $documentTypeId,
            'document_type_name' => $documentTypeName,
            'document_label' => $documentLabel,
            'duration_days_input' => $durationDaysInput,
            'file' => $file,
            'original_name' => basename((string)($file['name'] ?? '')),
        ];
    }

    // Phase 2 - move every file into place, remembering what was moved so the
    // handler below can take them all back out again.
    $baseDir = realpath(__DIR__ . '/..');
    $uploadDir = $baseDir . DIRECTORY_SEPARATOR . 'uploads' . DIRECTORY_SEPARATOR . 'client_files';
    if (!is_dir($uploadDir) && !mkdir($uploadDir, 0755, true)) {
        throw new Exception('Failed to create upload directory');
    }

    $storedPaths = [];
    foreach ($prepared as $index => $item) {
        $originalName = $item['original_name'];
        $ext = strtolower(pathinfo($originalName, PATHINFO_EXTENSION));

        $safeBase = preg_replace('/[^a-zA-Z0-9_-]+/', '_', pathinfo($originalName, PATHINFO_FILENAME));
        $safeBase = trim((string)$safeBase, '_');
        if ($safeBase === '') {
            $safeBase = 'file';
        }

        $unique = bin2hex(random_bytes(8));
        $storedName = 'client_' . $clientId . '_doc_' . $item['document_type_id'] . '_' . $unique . '_' . $safeBase . '.' . $ext;
        $destPath = $uploadDir . DIRECTORY_SEPARATOR . $storedName;

        if (!move_uploaded_file((string)($item['file']['tmp_name'] ?? ''), $destPath)) {
            throw new Exception('Failed to save uploaded file');
        }

        $storedPaths[] = $destPath;
        $prepared[$index]['dest_path'] = $destPath;
        $prepared[$index]['relative_path'] = 'uploads/client_files/' . $storedName;
    }

    $existingSql = 'SELECT Documents_ID AS id, filepath
                    FROM documents
                    WHERE Client_ID = :client_id
                      AND Document_type_ID = :document_type_id';
    if ($durationDaysColumn !== null) {
        $existingSql = 'SELECT Documents_ID AS id, filepath, duration_days
                        FROM documents
                        WHERE Client_ID = :client_id
                          AND Document_type_ID = :document_type_id';
    }
    if ($appointmentColumn !== null) {
        $existingSql .= ' AND appointment_id IS NULL';
    }
    $existingSql .= ' ORDER BY Documents_ID DESC';

    // Phase 3 - one transaction for the whole batch, so the documents table
    // never shows a partial upload.
    $conn->beginTransaction();

    $supersededPaths = [];
    $storedDocuments = [];
    $referenceDate = (new DateTimeImmutable('now', new DateTimeZone('Asia/Manila')))->format('Y-m-d');

    foreach ($prepared as $item) {
        $documentTypeId = $item['document_type_id'];
        $documentTypeName = $item['document_type_name'];

        $existingStmt = $conn->prepare($existingSql);
        $existingStmt->execute([
            ':client_id' => $clientId,
            ':document_type_id' => $documentTypeId,
        ]);
        $existingDocuments = $existingStmt->fetchAll(PDO::FETCH_ASSOC) ?: [];

        $latestExistingDocument = $existingDocuments[0] ?? null;
        $fallbackDurationDays = null;
        if (is_array($latestExistingDocument) && array_key_exists('duration_days', $latestExistingDocument)) {
            $existingDurationDays = (int)($latestExistingDocument['duration_days'] ?? 0);
            if ($existingDurationDays > 0) {
                $fallbackDurationDays = $existingDurationDays;
            }
        }

        $resolvedDurationDays = $durationDaysColumn !== null || $expirationDateColumn !== null
            ? monitoring_document_resolve_duration_days($documentTypeName, $item['duration_days_input'], $fallbackDurationDays)
            : null;
        $expirationDate = $expirationDateColumn !== null
            ? monitoring_document_calculate_expiration_date($referenceDate, $resolvedDurationDays)
            : null;
        $resolvedStatusId = $statusColumn !== null && !empty($existingDocuments)
            ? monitoring_resolve_document_status_id($conn, 'Renewed')
            : null;

        $columns = [];
        $placeholders = [];
        $params = [];

        if ($appointmentColumn !== null) {
            $columns[] = 'appointment_id';
            $placeholders[] = ':appointment_id';
            $params[':appointment_id'] = null;
        }

        $columns[] = 'Client_ID';
        $placeholders[] = ':client_id';
        $params[':client_id'] = $clientId;

        $columns[] = 'Document_type_ID';
        $placeholders[] = ':document_type_id';
        $params[':document_type_id'] = $documentTypeId;

        if ($statusColumn !== null) {
            $columns[] = 'Status_id';
            $placeholders[] = ':status_id';
            $params[':status_id'] = $resolvedStatusId;
        }

        $columns[] = 'filename';
        $placeholders[] = ':filename';
        $params[':filename'] = $item['original_name'];

        $columns[] = 'filepath';
        $placeholders[] = ':filepath';
        $params[':filepath'] = $item['relative_path'];

        if ($durationDaysColumn !== null) {
            $columns[] = 'duration_days';
            $placeholders[] = ':duration_days';
            $params[':duration_days'] = $resolvedDurationDays;
        }

        if ($expirationDateColumn !== null) {
            $columns[] = 'expiration_date';
            $placeholders[] = ':expiration_date';
            $params[':expiration_date'] = $expirationDate;
        }

        if (!empty($existingDocuments)) {
            $deleteParams = [];
            $deletePlaceholders = [];
            foreach ($existingDocuments as $existingIndex => $documentRow) {
                $paramName = ':existing_id_' . $existingIndex;
                $deletePlaceholders[] = $paramName;
                $deleteParams[$paramName] = (int)($documentRow['id'] ?? 0);

                $oldRelativePath = trim((string)($documentRow['filepath'] ?? ''));
                if ($oldRelativePath !== '') {
                    $supersededPaths[] = $oldRelativePath;
                }
            }

            if (!empty($deletePlaceholders)) {
                $deleteSql = 'DELETE FROM documents WHERE Documents_ID IN (' . implode(', ', $deletePlaceholders) . ')';
                $deleteStmt = $conn->prepare($deleteSql);
                $deleteStmt->execute($deleteParams);
            }
        }

        $sql = 'INSERT INTO documents (' . implode(', ', array_map('quoteIdentifier', $columns)) . ')
                VALUES (' . implode(', ', $placeholders) . ')';
        $stmt = $conn->prepare($sql);
        $stmt->execute($params);

        syncLatestBusinessStatusFromDocument($conn, $clientId, $documentTypeId);

        $storedDocuments[] = [
            'document_id' => (int)$conn->lastInsertId(),
            'document_type_id' => $documentTypeId,
            'document_type_name' => $documentTypeName !== '' ? $documentTypeName : null,
            'label' => $item['document_label'],
            'original_name' => $item['original_name'],
            'filename' => $item['original_name'],
            'path' => $item['relative_path'],
            'replaced' => !empty($existingDocuments),
            'status_id' => $resolvedStatusId,
            'status' => !empty($existingDocuments) ? 'Renewed' : 'Uploaded',
            'duration_days' => $resolvedDurationDays,
            'expiration_date' => $expirationDate,
        ];
    }

    $conn->commit();

    // Only now that the new rows are committed are the copies they replaced
    // safe to remove from disk.
    foreach ($supersededPaths as $oldRelativePath) {
        $oldFullPath = $baseDir . DIRECTORY_SEPARATOR . str_replace(['/', '\\'], DIRECTORY_SEPARATOR, $oldRelativePath);
        if (is_file($oldFullPath)) {
            @unlink($oldFullPath);
        }
    }

    $replacedCount = 0;
    foreach ($storedDocuments as $storedDocument) {
        if (!empty($storedDocument['replaced'])) {
            $replacedCount++;
        }
    }
    $storedCount = count($storedDocuments);

    // Tell the client their document is on file. The in-app notification is
    // raised first because it needs nothing but the database - a mail server
    // that is down must not cost the client the news.
    //
    // Only for staff uploads: the guest branch above is the client filing their
    // own paperwork during signup, on screen, for an account that does not exist
    // yet, so there is nobody to notify and nothing to announce back to them.
    $notified = false;
    $emailResult = [
        'attempted' => false,
        'sent' => false,
        'status' => 'skipped',
        'message' => '',
    ];

    // Everything here runs after the commit, so it is fenced off from the
    // handler below: that one rolls back and deletes the stored file, which
    // would be the wrong answer entirely for a document that is already saved.
    if ($sessionUser !== null) {
        try {
            // One notification and one email for the whole batch, listing every
            // document. Seven bell entries and seven near-identical emails from
            // the same minute is not seven times the information, and it is the
            // shape bulk-mail filters are built to catch.
            $noticeContext = [
                'client_name' => trim((string)($client['name'] ?? '')),
                'client_email' => trim((string)($client['email'] ?? '')),
                'uploaded_at' => monitoring_document_upload_now(),
                'uploaded_by' => monitoring_document_upload_actor_name($sessionUser),
                'documents' => array_map(static function (array $storedDocument): array {
                    return [
                        'label' => $storedDocument['label'],
                        'filename' => $storedDocument['filename'],
                        'expiration_date' => $storedDocument['expiration_date'],
                        'replaced' => $storedDocument['replaced'],
                    ];
                }, $storedDocuments),
            ];

            $uploadedBy = (int)($sessionUser['id'] ?? 0);
            $clientUserId = (int)($client['user_id'] ?? 0);
            if ($clientUserId > 0) {
                insertNotification(
                    $conn,
                    $clientUserId,
                    $uploadedBy > 0 ? $uploadedBy : null,
                    'document',
                    monitoring_document_upload_notification_message($noticeContext)
                );
                $notified = true;
            }

            // Sent before the response so the uploader is told what actually
            // happened to the email. It is the slow part of this request, and
            // that wait is deliberate: a delivery failure is worth seeing
            // straight away rather than never at all.
            $emailResult = monitoring_send_document_upload_email($conn, $noticeContext);
        } catch (Throwable $noticeError) {
            error_log('client_upload_document notice error: ' . $noticeError->getMessage());
            $emailResult = [
                'attempted' => false,
                'sent' => false,
                'status' => 'failed',
                'message' => $storedCount > 1
                    ? 'The documents were saved, but the client could not be notified.'
                    : 'The document was saved, but the client could not be notified.',
            ];
        }
    }

    if ($storedCount === 1) {
        $message = $replacedCount === 1 ? 'Document replaced successfully.' : 'Document uploaded successfully.';
    } elseif ($replacedCount === 0) {
        $message = $storedCount . ' documents uploaded successfully.';
    } elseif ($replacedCount === $storedCount) {
        $message = $storedCount . ' documents replaced successfully.';
    } else {
        $message = $storedCount . ' documents saved successfully (' . $replacedCount . ' replaced).';
    }

    $response = [
        'success' => true,
        'message' => $message,
        'notified' => $notified,
        'email' => [
            'attempted' => (bool)($emailResult['attempted'] ?? false),
            'sent' => (bool)($emailResult['sent'] ?? false),
            'status' => (string)($emailResult['status'] ?? 'skipped'),
            'message' => (string)($emailResult['message'] ?? ''),
        ],
        'client_id' => $clientId,
        'documents' => $storedDocuments,
        'uploaded_count' => $storedCount,
        'replaced_count' => $replacedCount,
    ];

    // A single upload also answers with the flat fields this endpoint has
    // always returned, so the callers that send one file at a time - the signup
    // form and the client-creation form - see no change at all.
    if ($storedCount === 1) {
        $only = $storedDocuments[0];
        $response += [
            'document_id' => $only['document_id'],
            'document_type_id' => $only['document_type_id'],
            'original_name' => $only['original_name'],
            'path' => $only['path'],
            'replaced' => $only['replaced'],
            'status_id' => $only['status_id'],
            'status' => $only['status'],
            'duration_days' => $only['duration_days'],
            'expiration_date' => $only['expiration_date'],
        ];
    }

    monitoring_respond(201, $response);
} catch (Throwable $e) {
    if (isset($conn) && $conn instanceof PDO && $conn->inTransaction()) {
        $conn->rollBack();
    }
    // Every file this request moved comes back out, not just the last one - a
    // batch that failed half way through would otherwise leave orphans on disk
    // that no documents row points at.
    if (isset($storedPaths) && is_array($storedPaths)) {
        foreach ($storedPaths as $storedPath) {
            if (is_string($storedPath) && $storedPath !== '' && file_exists($storedPath)) {
                @unlink($storedPath);
            }
        }
    }
    error_log('client_upload_document error: ' . $e->getMessage());
    monitoring_respond(500, ['success' => false, 'message' => 'Server error']);
}
