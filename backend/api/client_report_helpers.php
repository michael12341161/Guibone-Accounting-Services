<?php
/**
 * Client report module - its store, its vocabulary, and the client email.
 *
 * A report is an audit or tax PDF that an admin or secretary prepares and hands
 * to a client. Deliberately not a `documents` row: a document slot holds the one
 * current copy of a permit and replaces it on re-upload, while reports
 * accumulate - a client keeps every filing that was ever sent to them.
 */

require_once __DIR__ . '/connection-pdo.php';
// Brings PHPMailer, the SMTP settings resolver, and the date label helper the
// appointment mailer already uses, so both mails read from the same settings.
require_once __DIR__ . '/appointment_email_helpers.php';

if (!defined('MONITORING_CLIENT_REPORT_TABLE')) {
    define('MONITORING_CLIENT_REPORT_TABLE', 'client_reports');
}

if (!defined('MONITORING_CLIENT_REPORT_MAX_BYTES')) {
    define('MONITORING_CLIENT_REPORT_MAX_BYTES', 15 * 1024 * 1024);
}

if (!defined('MONITORING_CLIENT_REPORT_RELATIVE_DIR')) {
    define('MONITORING_CLIENT_REPORT_RELATIVE_DIR', 'uploads/client_reports');
}

if (!function_exists('monitoring_client_report_ensure_table')) {
    /**
     * Creates the report store on first use.
     *
     * The table ships in database/monitoring.sql, but an install
     * that imported an older dump would otherwise fail every upload with a
     * server error nobody can act on. Creating it here makes the module work the
     * moment it is opened, and is a no-op on every request after the first.
     */
    function monitoring_client_report_ensure_table(PDO $conn): void
    {
        static $ensured = false;
        if ($ensured) {
            return;
        }

        if (monitoring_schema_table_exists($conn, MONITORING_CLIENT_REPORT_TABLE)) {
            $ensured = true;
            return;
        }

        $conn->exec(
            'CREATE TABLE IF NOT EXISTS `client_reports` ('
            . ' `Client_report_ID` INT(11) NOT NULL AUTO_INCREMENT,'
            . ' `Client_ID` INT(11) NOT NULL,'
            . ' `report_type` VARCHAR(20) NOT NULL,'
            . " `tax_type` VARCHAR(20) NOT NULL DEFAULT '',"
            . " `title` VARCHAR(191) NOT NULL DEFAULT '',"
            . ' `notes` TEXT NULL,'
            . ' `filename` VARCHAR(255) NOT NULL,'
            . ' `filepath` VARCHAR(255) NOT NULL,'
            . ' `file_size` INT(11) NOT NULL DEFAULT 0,'
            . ' `uploaded_by` INT(11) NULL,'
            . " `email_status` VARCHAR(20) NOT NULL DEFAULT 'pending',"
            . " `email_message` VARCHAR(255) NOT NULL DEFAULT '',"
            . ' `uploaded_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,'
            . ' PRIMARY KEY (`Client_report_ID`),'
            . ' KEY `client_reports_client_idx` (`Client_ID`),'
            . ' KEY `client_reports_uploaded_idx` (`uploaded_at`),'
            . ' KEY `client_reports_uploaded_by_idx` (`uploaded_by`),'
            // Reports follow the client: deleting the client removes them rather
            // than leaving rows whose owner no longer resolves. Removing the
            // staff account that uploaded one only clears the attribution.
            . ' CONSTRAINT `client_reports_client_fk` FOREIGN KEY (`Client_ID`)'
            . '   REFERENCES `client` (`Client_ID`) ON DELETE CASCADE ON UPDATE CASCADE,'
            . ' CONSTRAINT `client_reports_uploaded_by_fk` FOREIGN KEY (`uploaded_by`)'
            . '   REFERENCES `user` (`User_id`) ON DELETE SET NULL ON UPDATE CASCADE'
            . ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci'
        );

        // The schema map is cached across requests, so without this the table
        // stays invisible to every later monitoring_schema_* call.
        monitoring_schema_forget($conn);
        $ensured = true;
    }
}

if (!function_exists('monitoring_client_report_permission_definition')) {
    /**
     * The module's RBAC shape, mirroring the `client-reports` entry in
     * src/utils/module_permissions.js. Keep the two in step: the frontend one
     * draws the Permissions page, this one is what the database is seeded with.
     */
    function monitoring_client_report_permission_definition(): array
    {
        $staffOnly = [
            'admin' => true,
            'secretary' => true,
            'accountant' => false,
            'client' => false,
        ];

        return [
            'client-reports' => $staffOnly + [
                'actions' => [
                    'upload' => $staffOnly,
                    'view-only' => $staffOnly,
                ],
            ],
        ];
    }
}

if (!function_exists('monitoring_client_report_ensure_permissions')) {
    /**
     * Registers the module in the RBAC catalog on first use.
     *
     * The permission catalog lives in the database, not in code, so until rows
     * exist the Permissions page has nothing to persist against and a custom
     * role can never be granted this module. Seeding is idempotent and only ever
     * inserts what is missing, so an administrator's later changes are never
     * overwritten by a subsequent request.
     *
     * Both the catalog row and its per-role grants are written together on
     * purpose. A catalog entry with no grants reads as "every role denied", which
     * would take the module away from the secretary the moment it was seeded.
     */
    function monitoring_client_report_ensure_permissions(PDO $conn): void
    {
        static $ensured = false;
        if ($ensured) {
            return;
        }
        $ensured = true;

        try {
            require_once __DIR__ . '/module_permission_store.php';

            $definition = monitoring_client_report_permission_definition();
            monitoring_module_permissions_ensure_catalog_entries($conn, $definition);

            $moduleKeys = array_keys($definition);
            $placeholders = implode(', ', array_fill(0, count($moduleKeys), '?'));
            $catalogStmt = $conn->prepare(
                'SELECT permission_id, module_key, action_key FROM permissions WHERE module_key IN (' . $placeholders . ')'
            );
            $catalogStmt->execute($moduleKeys);
            $catalogRows = $catalogStmt->fetchAll(PDO::FETCH_ASSOC) ?: [];
            if (empty($catalogRows)) {
                return;
            }

            $existing = [];
            $existingStmt = $conn->query('SELECT Role_id, permission_id FROM role_permissions');
            foreach ($existingStmt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
                $existing[(int)$row['Role_id'] . ':' . (int)$row['permission_id']] = true;
            }

            $insert = $conn->prepare(
                'INSERT INTO role_permissions (Role_id, permission_id, is_allowed)
                 VALUES (:role_id, :permission_id, :is_allowed)'
            );

            foreach ($catalogRows as $row) {
                $moduleKey = trim((string)($row['module_key'] ?? ''));
                $actionKey = trim((string)($row['action_key'] ?? ''));
                $permissionId = (int)($row['permission_id'] ?? 0);
                if ($permissionId <= 0 || !isset($definition[$moduleKey])) {
                    continue;
                }

                $defaults = $actionKey === ''
                    ? $definition[$moduleKey]
                    : ($definition[$moduleKey]['actions'][$actionKey] ?? []);

                foreach (monitoring_module_permission_role_id_map($conn) as $roleKey => $roleId) {
                    if (isset($existing[(int)$roleId . ':' . $permissionId])) {
                        continue;
                    }

                    $insert->execute([
                        ':role_id' => (int)$roleId,
                        ':permission_id' => $permissionId,
                        ':is_allowed' => !empty($defaults[$roleKey]) ? 1 : 0,
                    ]);
                }
            }
        } catch (Throwable $e) {
            // Seeding is a convenience. Admin and secretary reach this module by
            // role, so a catalog that could not be written must not take the
            // page away from them.
            error_log('client report permission seeding skipped: ' . $e->getMessage());
        }
    }
}

if (!function_exists('monitoring_client_report_types')) {
    function monitoring_client_report_types(): array
    {
        return [
            'audit' => 'Audit',
            'tax' => 'Tax',
        ];
    }
}

if (!function_exists('monitoring_client_report_tax_types')) {
    function monitoring_client_report_tax_types(): array
    {
        return [
            'non_vat' => 'Non-VAT',
            'vat' => 'VAT',
        ];
    }
}

if (!function_exists('monitoring_client_report_normalize_type')) {
    function monitoring_client_report_normalize_type($value): string
    {
        $normalized = strtolower(trim((string)$value));
        return isset(monitoring_client_report_types()[$normalized]) ? $normalized : '';
    }
}

if (!function_exists('monitoring_client_report_normalize_tax_type')) {
    function monitoring_client_report_normalize_tax_type($value): string
    {
        $normalized = strtolower(trim((string)$value));
        // Accept the spellings the UI and older callers may send for the same thing.
        $normalized = str_replace([' ', '-'], '_', $normalized);
        if ($normalized === 'nonvat' || $normalized === 'non') {
            $normalized = 'non_vat';
        }

        return isset(monitoring_client_report_tax_types()[$normalized]) ? $normalized : '';
    }
}

if (!function_exists('monitoring_client_report_category_label')) {
    /** "Audit Report" / "Tax Report (VAT)" - one wording for the UI, mail and notification. */
    function monitoring_client_report_category_label(string $reportType, string $taxType = ''): string
    {
        $normalizedType = monitoring_client_report_normalize_type($reportType);
        if ($normalizedType === '') {
            return 'Report';
        }

        if ($normalizedType !== 'tax') {
            return monitoring_client_report_types()[$normalizedType] . ' Report';
        }

        $normalizedTaxType = monitoring_client_report_normalize_tax_type($taxType);
        $taxLabel = $normalizedTaxType !== '' ? monitoring_client_report_tax_types()[$normalizedTaxType] : '';

        return $taxLabel !== '' ? 'Tax Report (' . $taxLabel . ')' : 'Tax Report';
    }
}

if (!function_exists('monitoring_client_report_map_row')) {
    function monitoring_client_report_map_row(array $row): array
    {
        $reportType = monitoring_client_report_normalize_type($row['report_type'] ?? '');
        $taxType = monitoring_client_report_normalize_tax_type($row['tax_type'] ?? '');
        $title = trim((string)($row['title'] ?? ''));
        $categoryLabel = monitoring_client_report_category_label($reportType, $taxType);

        return [
            'id' => (int)($row['id'] ?? 0),
            'client_id' => (int)($row['client_id'] ?? 0),
            'client_name' => trim((string)($row['client_name'] ?? '')),
            'client_email' => trim((string)($row['client_email'] ?? '')),
            'report_type' => $reportType,
            'report_type_label' => $reportType !== '' ? monitoring_client_report_types()[$reportType] : '',
            'tax_type' => $taxType,
            'tax_type_label' => $taxType !== '' ? monitoring_client_report_tax_types()[$taxType] : '',
            'category_label' => $categoryLabel,
            'title' => $title !== '' ? $title : $categoryLabel,
            'notes' => trim((string)($row['notes'] ?? '')),
            'filename' => trim((string)($row['filename'] ?? '')),
            'filepath' => trim((string)($row['filepath'] ?? '')),
            'file_size' => (int)($row['file_size'] ?? 0),
            'uploaded_by' => (int)($row['uploaded_by'] ?? 0),
            'uploaded_by_name' => trim((string)($row['uploaded_by_name'] ?? '')),
            'email_status' => trim((string)($row['email_status'] ?? '')) ?: 'pending',
            'email_message' => trim((string)($row['email_message'] ?? '')),
            'uploaded_at' => trim((string)($row['uploaded_at'] ?? '')),
        ];
    }
}

if (!function_exists('monitoring_client_report_select_sql')) {
    /**
     * The one SELECT both the list endpoint and the post-upload response read
     * from, so a report is shaped identically wherever it is returned.
     */
    function monitoring_client_report_select_sql(string $whereSql = ''): string
    {
        return "SELECT r.Client_report_ID AS id,
                       r.Client_ID AS client_id,
                       TRIM(CONCAT_WS(' ', c.First_name, c.Middle_name, c.Last_name)) AS client_name,
                       c.Email AS client_email,
                       r.report_type AS report_type,
                       r.tax_type AS tax_type,
                       r.title AS title,
                       r.notes AS notes,
                       r.filename AS filename,
                       r.filepath AS filepath,
                       r.file_size AS file_size,
                       r.uploaded_by AS uploaded_by,
                       TRIM(CONCAT_WS(' ', u.first_name, u.last_name)) AS uploaded_by_name,
                       u.Username AS uploaded_by_username,
                       r.email_status AS email_status,
                       r.email_message AS email_message,
                       r.uploaded_at AS uploaded_at
                FROM client_reports r
                LEFT JOIN client c ON c.Client_ID = r.Client_ID
                LEFT JOIN user u ON u.User_id = r.uploaded_by
                {$whereSql}
                ORDER BY r.uploaded_at DESC, r.Client_report_ID DESC";
    }
}

if (!function_exists('monitoring_client_report_fetch_rows')) {
    function monitoring_client_report_fetch_rows(PDO $conn, array $filters = []): array
    {
        monitoring_client_report_ensure_table($conn);
        monitoring_client_report_ensure_permissions($conn);

        $conditions = [];
        $params = [];

        $clientId = (int)($filters['client_id'] ?? 0);
        if ($clientId > 0) {
            $conditions[] = 'r.Client_ID = :client_id';
            $params[':client_id'] = $clientId;
        }

        $reportType = monitoring_client_report_normalize_type($filters['report_type'] ?? '');
        if ($reportType !== '') {
            $conditions[] = 'r.report_type = :report_type';
            $params[':report_type'] = $reportType;
        }

        $reportId = (int)($filters['report_id'] ?? 0);
        if ($reportId > 0) {
            $conditions[] = 'r.Client_report_ID = :report_id';
            $params[':report_id'] = $reportId;
        }

        $whereSql = empty($conditions) ? '' : 'WHERE ' . implode(' AND ', $conditions);
        $stmt = $conn->prepare(monitoring_client_report_select_sql($whereSql));
        $stmt->execute($params);

        $rows = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
            // Staff accounts created before the name columns were filled show a
            // username; an unnamed row would otherwise read as "uploaded by -".
            if (trim((string)($row['uploaded_by_name'] ?? '')) === '') {
                $row['uploaded_by_name'] = trim((string)($row['uploaded_by_username'] ?? ''));
            }
            $rows[] = monitoring_client_report_map_row($row);
        }

        return $rows;
    }
}

if (!function_exists('monitoring_client_report_update_email_result')) {
    function monitoring_client_report_update_email_result(PDO $conn, int $reportId, array $result): void
    {
        if ($reportId <= 0) {
            return;
        }

        $status = 'skipped';
        if (!empty($result['sent'])) {
            $status = 'sent';
        } elseif (!empty($result['attempted'])) {
            $status = 'failed';
        }

        try {
            $stmt = $conn->prepare(
                'UPDATE client_reports
                 SET email_status = :email_status, email_message = :email_message
                 WHERE Client_report_ID = :report_id'
            );
            $stmt->execute([
                ':email_status' => $status,
                ':email_message' => mb_substr(trim((string)($result['message'] ?? '')), 0, 255),
                ':report_id' => $reportId,
            ]);
        } catch (Throwable $__) {
            // The report is already stored and the client already notified in-app.
            // Losing the delivery note must not turn a successful upload into a 500.
        }
    }
}

if (!function_exists('monitoring_send_client_report_email')) {
    /**
     * Emails the report to the client with the PDF attached.
     *
     * Returns the same {attempted, sent, message} shape the appointment mailer
     * uses, so callers can report delivery without knowing how mail is sent.
     */
    function monitoring_send_client_report_email(PDO $conn, array $report, string $attachmentPath): array
    {
        $recipientEmail = trim((string)($report['client_email'] ?? ''));
        if ($recipientEmail === '' || !filter_var($recipientEmail, FILTER_VALIDATE_EMAIL)) {
            return [
                'attempted' => false,
                'sent' => false,
                'message' => 'The report was uploaded, but the client has no valid email address on file.',
            ];
        }

        $smtp = monitoring_appointment_email_smtp_settings($conn);
        if ($smtp['user'] === '' || $smtp['pass'] === '') {
            return [
                'attempted' => false,
                'sent' => false,
                'message' => 'The report was uploaded, but the email service is not configured.',
            ];
        }

        if (!is_file($attachmentPath)) {
            return [
                'attempted' => false,
                'sent' => false,
                'message' => 'The report was uploaded, but the file could not be attached to the email.',
            ];
        }

        $companyName = monitoring_get_system_company_name($conn);
        $supportEmail = monitoring_get_system_support_email($conn);
        $clientName = trim((string)($report['client_name'] ?? '')) ?: 'Client';
        $categoryLabel = trim((string)($report['category_label'] ?? '')) ?: 'Report';
        $title = trim((string)($report['title'] ?? '')) ?: $categoryLabel;
        $notes = trim((string)($report['notes'] ?? ''));
        $filename = trim((string)($report['filename'] ?? '')) ?: 'report.pdf';
        $uploadedBy = trim((string)($report['uploaded_by_name'] ?? ''));
        $uploadedLabel = monitoring_appointment_email_date_label((string)($report['uploaded_at'] ?? ''));

        $safeCompanyName = htmlspecialchars($companyName, ENT_QUOTES, 'UTF-8');
        $safeClientName = htmlspecialchars($clientName, ENT_QUOTES, 'UTF-8');
        $safeCategoryLabel = htmlspecialchars($categoryLabel, ENT_QUOTES, 'UTF-8');
        $safeTitle = htmlspecialchars($title, ENT_QUOTES, 'UTF-8');
        $safeFilename = htmlspecialchars($filename, ENT_QUOTES, 'UTF-8');
        $safeUploadedLabel = htmlspecialchars($uploadedLabel !== '' ? $uploadedLabel : '-', ENT_QUOTES, 'UTF-8');
        $safeUploadedBy = htmlspecialchars($uploadedBy, ENT_QUOTES, 'UTF-8');

        $preparedByHtml = $uploadedBy !== ''
            ? '<tr><td style="padding:6px 0;color:#64748b;">Prepared by</td><td style="padding:6px 0;font-weight:600;color:#0f172a;">' . $safeUploadedBy . '</td></tr>'
            : '';
        $preparedByText = $uploadedBy !== '' ? "Prepared by: {$uploadedBy}\n" : '';

        $notesHtml = '';
        $notesText = '';
        if ($notes !== '') {
            $notesHtml = '<div style="margin-top:16px;border-radius:10px;border:1px solid #e2e8f0;background:#f8fafc;padding:12px;">'
                . '<div style="margin-bottom:6px;font-size:12px;font-weight:700;color:#334155;">Notes</div>'
                . '<div style="white-space:pre-wrap;color:#475569;">' . nl2br(htmlspecialchars($notes, ENT_QUOTES, 'UTF-8')) . '</div>'
                . '</div>';
            $notesText = "Notes:\n{$notes}\n\n";
        }

        $mail = new \PHPMailer\PHPMailer\PHPMailer(true);

        try {
            $mail->isSMTP();
            $mail->Host = $smtp['host'];
            $mail->SMTPAuth = true;
            $mail->Username = $smtp['user'];
            $mail->Password = $smtp['pass'];
            $mail->SMTPSecure = \PHPMailer\PHPMailer\PHPMailer::ENCRYPTION_STARTTLS;
            $mail->Port = $smtp['port'];
            // An attachment plus an unreachable host must not hold the upload
            // response open indefinitely.
            $mail->Timeout = 30;

            // Message-ID on the sender's own domain, List-Unsubscribe, UTF-8
            // quoted-printable, and the automated-mail headers. This sets
            // CharSet too, so the hand-set one it replaced would only have been
            // overwritten a moment later.
            monitoring_mail_harden_deliverability($mail, $smtp['user'], $supportEmail);

            $mail->setFrom($smtp['user'], $companyName);
            if ($supportEmail !== '') {
                $mail->addReplyTo($supportEmail, $companyName . ' Support');
            }
            $mail->addAddress($recipientEmail, $clientName);
            $mail->addAttachment($attachmentPath, $filename);
            $mail->Subject = $companyName . ' - ' . $categoryLabel . ' Available';
            $mail->isHTML(true);
            $mail->Body = '<!doctype html>'
                . '<html><body style="margin:0;background:#f8fafc;font-family:Arial,sans-serif;color:#0f172a;">'
                . '  <div style="padding:28px 14px;">'
                . '    <div style="max-width:560px;margin:0 auto;border:1px solid #e2e8f0;border-radius:14px;background:#ffffff;overflow:hidden;">'
                . '      <div style="background:#1e293b;color:#ffffff;padding:18px 22px;">'
                . '        <div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;">' . $safeCompanyName . '</div>'
                . '        <div style="margin-top:6px;font-size:22px;font-weight:700;">' . $safeCategoryLabel . '</div>'
                . '      </div>'
                . '      <div style="padding:22px;">'
                . '        <p style="margin:0 0 14px;">Hello ' . $safeClientName . ',</p>'
                . '        <p style="margin:0 0 16px;">A new ' . $safeCategoryLabel . ' has been uploaded to your account. The PDF is attached to this email and is also available in the Reports page of your dashboard.</p>'
                . '        <table role="presentation" style="width:100%;border-collapse:collapse;font-size:14px;">'
                . '          <tr><td style="padding:6px 0;color:#64748b;">Report</td><td style="padding:6px 0;font-weight:600;color:#0f172a;">' . $safeTitle . '</td></tr>'
                . '          <tr><td style="padding:6px 0;color:#64748b;">Category</td><td style="padding:6px 0;font-weight:600;color:#0f172a;">' . $safeCategoryLabel . '</td></tr>'
                . '          <tr><td style="padding:6px 0;color:#64748b;">File</td><td style="padding:6px 0;font-weight:600;color:#0f172a;">' . $safeFilename . '</td></tr>'
                . '          <tr><td style="padding:6px 0;color:#64748b;">Uploaded</td><td style="padding:6px 0;font-weight:600;color:#0f172a;">' . $safeUploadedLabel . '</td></tr>'
                . $preparedByHtml
                . '        </table>'
                . $notesHtml
                . '        <p style="margin:18px 0 0;color:#475569;">Thank you,<br>' . $safeCompanyName . '</p>'
                . '      </div>'
                . '    </div>'
                . '  </div>'
                . '</body></html>';
            $mail->AltBody = "Hello {$clientName},\n\n"
                . "A new {$categoryLabel} has been uploaded to your account. The PDF is attached to this email and is also available in the Reports page of your dashboard.\n\n"
                . "Report: {$title}\n"
                . "Category: {$categoryLabel}\n"
                . "File: {$filename}\n"
                . 'Uploaded: ' . ($uploadedLabel !== '' ? $uploadedLabel : '-') . "\n"
                . $preparedByText
                . "\n"
                . $notesText
                . "Thank you,\n{$companyName}";

            $mail->send();

            return [
                'attempted' => true,
                'sent' => true,
                'message' => 'Report email sent to ' . $recipientEmail . '.',
            ];
        } catch (Throwable $e) {
            error_log('client report email error: ' . $e->getMessage());
            return [
                'attempted' => true,
                'sent' => false,
                'message' => 'The report was uploaded, but the email could not be sent.',
            ];
        }
    }
}
