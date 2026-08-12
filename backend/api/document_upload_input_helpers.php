<?php
/**
 * Reading a document upload request, and deciding whether a file may be stored.
 *
 * Split out of client_upload_document.php so it can be tested directly. The
 * pairing below is why: a batch arrives as three parallel arrays, and a gap in
 * any one of them would file a client's DTI certificate into their BIR slot -
 * a mistake nothing downstream could detect and nobody would notice until the
 * wrong document came back out.
 *
 * Free of rate_limit.php and of the superglobals themselves, so it can be
 * required from an endpoint that has already rate limited, and exercised from a
 * test that has neither.
 */

if (!defined('MONITORING_DOCUMENT_UPLOAD_MAX_BATCH')) {
    /**
     * How many documents one request may carry.
     *
     * Matched to PHP's own max_file_uploads (20 by default), which silently
     * drops the extras rather than failing - so a batch beyond it would appear
     * to work and quietly lose files. The Documents page offers seven slots, so
     * this is headroom rather than a limit anyone should meet.
     */
    define('MONITORING_DOCUMENT_UPLOAD_MAX_BATCH', 20);
}

if (!defined('MONITORING_DOCUMENT_UPLOAD_MAX_BYTES')) {
    define('MONITORING_DOCUMENT_UPLOAD_MAX_BYTES', 10 * 1024 * 1024);
}

if (!function_exists('monitoring_document_upload_allowed_extensions')) {
    function monitoring_document_upload_allowed_extensions(): array
    {
        return ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'csv', 'jpg', 'jpeg', 'png', 'gif', 'webp'];
    }
}

if (!function_exists('monitoring_document_upload_allowed_mime_types')) {
    function monitoring_document_upload_allowed_mime_types(): array
    {
        return [
            'application/pdf',
            'application/msword',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'application/vnd.ms-excel',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'text/csv',
            'image/jpeg',
            'image/png',
            'image/gif',
            'image/webp',
        ];
    }
}

if (!function_exists('monitoring_document_upload_collect_requests')) {
    /**
     * Reads the request into a list of documents to store.
     *
     * Two shapes are accepted, because this endpoint has two kinds of caller:
     *
     *  - `file` + `document_type_id` + `duration_days` - one document, the
     *    shape the signup form has always sent.
     *  - `files[]` + `document_type_ids[]` + `duration_days[]` - a batch,
     *    matched up by position, so the Documents page can send every slot at
     *    once.
     *
     * Both come back as the same list, so the storing in the endpoint is
     * written once rather than once per shape.
     *
     * A batch entry with no matching document type comes back with an empty
     * `document_type_id` rather than being dropped: the caller rejects it by
     * position, which is a far better outcome than silently storing fewer
     * documents than were sent.
     *
     * @param array $post  Normally $_POST
     * @param array $files Normally $_FILES
     * @return list<array{document_type_id:string,duration_days:string,file:array}>
     */
    function monitoring_document_upload_collect_requests(array $post, array $files): array
    {
        $batch = $files['files'] ?? null;
        if (is_array($batch) && isset($batch['name']) && is_array($batch['name'])) {
            // array_values throughout: the POST arrays and the file arrays are
            // aligned by position, and a gap in any one of them would otherwise
            // pair a file with the wrong document type.
            $names = array_values($batch['name']);
            $types = array_values(is_array($batch['type'] ?? null) ? $batch['type'] : []);
            $tmpNames = array_values(is_array($batch['tmp_name'] ?? null) ? $batch['tmp_name'] : []);
            $errors = array_values(is_array($batch['error'] ?? null) ? $batch['error'] : []);
            $sizes = array_values(is_array($batch['size'] ?? null) ? $batch['size'] : []);

            $documentTypeIds = isset($post['document_type_ids']) && is_array($post['document_type_ids'])
                ? array_values($post['document_type_ids'])
                : [];
            $durations = isset($post['duration_days']) && is_array($post['duration_days'])
                ? array_values($post['duration_days'])
                : [];

            $requests = [];
            foreach ($names as $index => $name) {
                $requests[] = [
                    'document_type_id' => isset($documentTypeIds[$index]) ? trim((string)$documentTypeIds[$index]) : '',
                    'duration_days' => isset($durations[$index]) ? trim((string)$durations[$index]) : '',
                    'file' => [
                        'name' => (string)$name,
                        'type' => (string)($types[$index] ?? ''),
                        'tmp_name' => (string)($tmpNames[$index] ?? ''),
                        'error' => (int)($errors[$index] ?? UPLOAD_ERR_NO_FILE),
                        'size' => (int)($sizes[$index] ?? 0),
                    ],
                ];
            }

            return $requests;
        }

        if (isset($files['file']) && is_array($files['file'])) {
            return [[
                'document_type_id' => isset($post['document_type_id']) ? trim((string)$post['document_type_id']) : '',
                // An array here would be the batch shape's key sent with the
                // single shape's file; there is no one value to take from it.
                'duration_days' => isset($post['duration_days']) && !is_array($post['duration_days'])
                    ? trim((string)$post['duration_days'])
                    : '',
                'file' => $files['file'],
            ]];
        }

        return [];
    }
}

if (!function_exists('monitoring_document_upload_file_problem')) {
    /**
     * Why one uploaded file cannot be stored, or an empty string when it can.
     *
     * Every file in a batch is put through this before any of them is moved, so
     * a bad seventh file cannot leave the first six half-filed.
     */
    function monitoring_document_upload_file_problem(array $file): string
    {
        $error = (int)($file['error'] ?? UPLOAD_ERR_NO_FILE);
        if ($error !== UPLOAD_ERR_OK) {
            if ($error === UPLOAD_ERR_INI_SIZE || $error === UPLOAD_ERR_FORM_SIZE) {
                return 'The file is larger than the server upload limit.';
            }
            if ($error === UPLOAD_ERR_NO_FILE) {
                return 'No file was attached.';
            }

            return 'Upload error: ' . $error;
        }

        if ((int)($file['size'] ?? 0) > MONITORING_DOCUMENT_UPLOAD_MAX_BYTES) {
            return 'File too large. Max ' . (int)(MONITORING_DOCUMENT_UPLOAD_MAX_BYTES / (1024 * 1024)) . 'MB';
        }

        $originalName = basename((string)($file['name'] ?? ''));
        $extension = strtolower(pathinfo($originalName, PATHINFO_EXTENSION));
        $allowedExtensions = monitoring_document_upload_allowed_extensions();
        if (!in_array($extension, $allowedExtensions, true)) {
            return 'Invalid file extension. Allowed: ' . implode(', ', $allowedExtensions);
        }

        // The extension is trivially renamed, so the bytes have to agree.
        $mimeType = '';
        $tmpName = (string)($file['tmp_name'] ?? '');
        if ($tmpName !== '' && is_file($tmpName) && function_exists('finfo_open')) {
            $finfo = finfo_open(FILEINFO_MIME_TYPE);
            if ($finfo !== false) {
                $mimeType = (string)finfo_file($finfo, $tmpName);
                finfo_close($finfo);
            }
        }

        if (!in_array($mimeType, monitoring_document_upload_allowed_mime_types(), true)) {
            return 'Invalid or spoofed file content type.';
        }

        return '';
    }
}
