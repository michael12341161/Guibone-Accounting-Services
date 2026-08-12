<?php
/**
 * The "your document is on file" email and notification wording for the
 * Documents page.
 *
 * When staff upload or replace a business document for a client, the client is
 * told twice: an in-app notification, which is the delivery that is guaranteed
 * because it needs nothing but the database, and an email, which reaches them
 * when they are not signed in. Both messages are written here so the two never
 * drift apart.
 *
 * Free of rate_limit.php on purpose - it is required from an endpoint that
 * already called monitoring_enforce_rate_limit() itself.
 */

// Brings PHPMailer, the shared SMTP resolver, the anti-spam header helper, and
// the date label the report and appointment mails already use.
require_once __DIR__ . '/appointment_email_helpers.php';

if (!function_exists('monitoring_document_upload_now')) {
    function monitoring_document_upload_now(): string
    {
        return (new DateTimeImmutable('now', new DateTimeZone('Asia/Manila')))->format('Y-m-d H:i:s');
    }
}

if (!function_exists('monitoring_document_upload_type_label')) {
    /**
     * "business_permit" -> "Business Permit".
     *
     * PHP counterpart of formatDocumentTypeLabel() in
     * src/utils/document_management.js. The client reads the same wording in the
     * email, the notification, and the Documents page, so the two lists have to
     * stay in step - src/Pages/shared/document_label_parity.test.js pins the JS
     * side against the document_type table.
     *
     * One deliberate difference: the marriage contract is "Marriage Contract"
     * here, without the "(if applicable)" the upload form carries. That
     * parenthetical is a hint for whoever is filling the form in; in a message
     * saying the document has been filed it would only read as doubt.
     */
    function monitoring_document_upload_type_label(?string $value): string
    {
        $raw = trim((string)$value);
        if ($raw === '') {
            return 'Document';
        }

        $key = strtolower($raw);
        $key = preg_replace('/[^a-z0-9]+/', '_', $key);
        $key = trim((string)$key, '_');

        $aliases = [
            'validid' => 'valid_id',
            'psa_birthcertificate' => 'birth_certificate',
            'psa_birth_certificate' => 'birth_certificate',
            'pagibig' => 'pag_ibig',
        ];
        $key = $aliases[$key] ?? $key;

        $labels = [
            'valid_id' => 'Valid ID',
            'birth_certificate' => 'PSA Birth Certificate',
            'marriage_contract' => 'Marriage Contract',
            'business_permit' => 'Business Permit',
            'dti' => 'DTI',
            'sec' => 'SEC',
            'bir' => 'BIR',
            'philhealth' => 'PhilHealth',
            'pag_ibig' => 'Pag-IBIG',
            'sss' => 'SSS',
        ];

        if (isset($labels[$key])) {
            return $labels[$key];
        }

        $words = array_filter(explode('_', $key), static function ($word) {
            return $word !== '';
        });
        if (empty($words)) {
            return 'Document';
        }

        return implode(' ', array_map('ucfirst', $words));
    }
}

if (!function_exists('monitoring_document_upload_fetch_client')) {
    /**
     * The client's name, inbox and account id in one read.
     *
     * The account id is what the in-app notification is addressed to; a client
     * row without one predates account linking and can only be emailed.
     */
    function monitoring_document_upload_fetch_client(PDO $conn, int $clientId): ?array
    {
        if ($clientId <= 0) {
            return null;
        }

        $stmt = $conn->prepare(
            "SELECT Client_ID AS id,
                    TRIM(CONCAT_WS(' ', First_name, Middle_name, Last_name)) AS name,
                    Email AS email,
                    User_id AS user_id
             FROM client
             WHERE Client_ID = :client_id
             LIMIT 1"
        );
        $stmt->execute([':client_id' => $clientId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);

        return $row ?: null;
    }
}

if (!function_exists('monitoring_document_upload_actor_name')) {
    /**
     * How the staff member who filed the document is named to the client.
     *
     * Falls back to the username because accounts created before the name
     * columns were filled would otherwise show a blank "Filed by" row.
     */
    function monitoring_document_upload_actor_name(?array $sessionUser): string
    {
        if (!is_array($sessionUser)) {
            return '';
        }

        $parts = array_filter([
            trim((string)($sessionUser['first_name'] ?? '')),
            trim((string)($sessionUser['last_name'] ?? '')),
        ], static function ($part) {
            return $part !== '';
        });

        $fullName = trim(implode(' ', $parts));

        return $fullName !== '' ? $fullName : trim((string)($sessionUser['username'] ?? ''));
    }
}

if (!function_exists('monitoring_document_upload_documents')) {
    /**
     * The documents a message covers, as a list, however the caller passed them.
     *
     * A batch arrives as `documents`; a single upload may still be described
     * with the flat `document_label`/`filename`/... keys. Normalising here is
     * what lets the notification and the email each be written once instead of
     * once per shape.
     *
     * @return list<array{label:string,filename:string,expiration_date:string,replaced:bool}>
     */
    function monitoring_document_upload_documents(array $context): array
    {
        $rows = isset($context['documents']) && is_array($context['documents'])
            ? $context['documents']
            : [$context];

        $documents = [];
        foreach ($rows as $row) {
            if (!is_array($row)) {
                continue;
            }

            $label = trim((string)($row['label'] ?? $row['document_label'] ?? ''));
            if ($label === '') {
                $label = 'Document';
            }

            $documents[] = [
                'label' => $label,
                'filename' => trim((string)($row['filename'] ?? '')),
                'expiration_date' => trim((string)($row['expiration_date'] ?? '')),
                'replaced' => !empty($row['replaced']),
            ];
        }

        return $documents;
    }
}

if (!function_exists('monitoring_document_upload_label_list')) {
    /** "Business Permit, DTI, and BIR" - the Oxford comma is deliberate. */
    function monitoring_document_upload_label_list(array $documents): string
    {
        $labels = array_values(array_filter(array_map(static function (array $document): string {
            return trim((string)($document['label'] ?? ''));
        }, $documents), static function (string $label): bool {
            return $label !== '';
        }));

        $count = count($labels);
        if ($count === 0) {
            return '';
        }
        if ($count === 1) {
            return $labels[0];
        }
        if ($count === 2) {
            return $labels[0] . ' and ' . $labels[1];
        }

        $last = array_pop($labels);

        return implode(', ', $labels) . ', and ' . $last;
    }
}

if (!function_exists('monitoring_document_upload_summary')) {
    /**
     * How a batch is described: is it all new, all replacements, or a mix?
     *
     * Both the notification and the email subject turn on this, and getting it
     * wrong is not cosmetic - telling a client a document was "uploaded" when
     * their previous copy was just overwritten hides the thing they would want
     * to check.
     *
     * @return array{count:int,mode:string,labels:string}
     */
    function monitoring_document_upload_summary(array $documents): array
    {
        $replacedCount = 0;
        foreach ($documents as $document) {
            if (!empty($document['replaced'])) {
                $replacedCount++;
            }
        }

        $count = count($documents);
        $mode = 'mixed';
        if ($replacedCount === 0) {
            $mode = 'uploaded';
        } elseif ($replacedCount === $count) {
            $mode = 'updated';
        }

        return [
            'count' => $count,
            'mode' => $mode,
            'labels' => monitoring_document_upload_label_list($documents),
        ];
    }
}

if (!function_exists('monitoring_document_upload_notification_message')) {
    /**
     * The in-app notification text, matching what the email says.
     *
     * A batch gets one notification naming every document rather than one
     * notification each - seven separate bell entries for a single upload is
     * not seven times the information.
     */
    function monitoring_document_upload_notification_message(array $context): string
    {
        $documents = monitoring_document_upload_documents($context);
        if (empty($documents)) {
            return '';
        }

        $summary = monitoring_document_upload_summary($documents);

        if ($summary['count'] === 1) {
            $document = $documents[0];
            $expirationLabel = monitoring_appointment_email_date_label((string)$document['expiration_date']);

            $message = !empty($document['replaced'])
                ? 'Your ' . $document['label'] . ' has been updated with a newer file.'
                : 'Your ' . $document['label'] . ' has been uploaded to your account.';

            if ($expirationLabel !== '') {
                $message .= ' It is valid until ' . $expirationLabel . '.';
            }

            return $message . ' Open Documents to view the file.';
        }

        $opening = $summary['count'] . ' documents ';
        if ($summary['mode'] === 'uploaded') {
            $opening .= 'have been uploaded to your account';
        } elseif ($summary['mode'] === 'updated') {
            $opening .= 'on your account have been updated';
        } else {
            $opening .= 'have been filed to your account';
        }

        return $opening . ': ' . $summary['labels'] . '. Open Documents to view them.';
    }
}

if (!function_exists('monitoring_document_upload_email_content')) {
    /**
     * The subject, HTML body and plain-text body of the upload email.
     *
     * Separate from the sending so it can be read back and checked without an
     * SMTP server: this is the part that branches - one document or many, new
     * or replaced, with an expiry date or without - and the only other way to
     * see what it produces is to mail it to somebody.
     *
     * @param array $context Same shape monitoring_send_document_upload_email() takes
     * @return array{subject:string,headline:string,html:string,text:string}
     */
    function monitoring_document_upload_email_content(array $context, string $companyName): array
    {
        $documents = monitoring_document_upload_documents($context);
        $summary = monitoring_document_upload_summary($documents);
        $isBatch = $summary['count'] > 1;

        $clientName = trim((string)($context['client_name'] ?? '')) ?: 'Client';
        $uploadedBy = trim((string)($context['uploaded_by'] ?? ''));
        $uploadedLabel = monitoring_appointment_email_date_label((string)($context['uploaded_at'] ?? ''));
        if ($uploadedLabel === '') {
            $uploadedLabel = monitoring_appointment_email_date_label(monitoring_document_upload_now());
        }

        if ($isBatch) {
            $subjectLine = $summary['count'] . ' documents ' . ($summary['mode'] === 'updated'
                ? 'on your account have been updated'
                : ($summary['mode'] === 'uploaded'
                    ? 'have been uploaded to your account'
                    : 'have been filed to your account'));
            $headline = $summary['mode'] === 'updated' ? 'Documents Updated' : 'Documents Filed';
            $leadText = $subjectLine . '.';
            $leadHtml = htmlspecialchars($leadText, ENT_QUOTES, 'UTF-8');
            $reviewText = 'You can review them any time on the Documents page of your account.';
        } else {
            $document = $documents[0] ?? ['label' => 'Document', 'replaced' => false];
            $replaced = !empty($document['replaced']);
            $documentLabel = (string)($document['label'] ?? 'Document');
            $subjectLine = 'Your ' . $documentLabel . ' has been ' . ($replaced ? 'updated' : 'uploaded');
            $headline = $replaced ? $documentLabel . ' Updated' : $documentLabel . ' Uploaded';
            $leadText = $replaced
                ? "Your {$documentLabel} on file has been replaced with a newer copy."
                : "Your {$documentLabel} has been uploaded to your account.";
            $leadHtml = $replaced
                ? 'Your <strong>' . htmlspecialchars($documentLabel, ENT_QUOTES, 'UTF-8') . '</strong> on file has been replaced with a newer copy.'
                : 'Your <strong>' . htmlspecialchars($documentLabel, ENT_QUOTES, 'UTF-8') . '</strong> has been uploaded to your account.';
            $reviewText = 'You can review it any time on the Documents page of your account.';
        }

        $safeCompanyName = htmlspecialchars($companyName, ENT_QUOTES, 'UTF-8');
        $safeClientName = htmlspecialchars($clientName, ENT_QUOTES, 'UTF-8');
        $safeHeadline = htmlspecialchars($headline, ENT_QUOTES, 'UTF-8');
        $safeUploadedLabel = htmlspecialchars($uploadedLabel !== '' ? $uploadedLabel : '-', ENT_QUOTES, 'UTF-8');

        // One row per document, so a batch reads as a list while a single
        // upload still reads as the plain "Document / File / Valid until" it
        // always did.
        $documentRowsHtml = '';
        $documentRowsText = '';
        foreach ($documents as $document) {
            $label = (string)$document['label'];
            $filename = (string)$document['filename'];
            $expirationLabel = monitoring_appointment_email_date_label((string)$document['expiration_date']);

            $detail = $filename !== '' ? $filename : '-';
            if ($isBatch && $expirationLabel !== '') {
                $detail .= ' - valid until ' . $expirationLabel;
            }

            $documentRowsHtml .= '<tr>'
                . '<td style="padding:6px 12px 6px 0;color:#64748b;vertical-align:top;">'
                . htmlspecialchars($isBatch ? $label : 'Document', ENT_QUOTES, 'UTF-8') . '</td>'
                . '<td style="padding:6px 0;font-weight:600;color:#0f172a;">'
                . htmlspecialchars($isBatch ? $detail : $label, ENT_QUOTES, 'UTF-8') . '</td>'
                . '</tr>';

            if ($isBatch) {
                $documentRowsText .= "- {$label}: {$detail}\n";
                continue;
            }

            $documentRowsText .= "Document: {$label}\n";
            if ($filename !== '') {
                $documentRowsHtml .= '<tr><td style="padding:6px 12px 6px 0;color:#64748b;">File</td>'
                    . '<td style="padding:6px 0;font-weight:600;color:#0f172a;">'
                    . htmlspecialchars($filename, ENT_QUOTES, 'UTF-8') . '</td></tr>';
                $documentRowsText .= "File: {$filename}\n";
            }
            if ($expirationLabel !== '') {
                $documentRowsHtml .= '<tr><td style="padding:6px 12px 6px 0;color:#64748b;">Valid until</td>'
                    . '<td style="padding:6px 0;font-weight:600;color:#0f172a;">'
                    . htmlspecialchars($expirationLabel, ENT_QUOTES, 'UTF-8') . '</td></tr>';
                $documentRowsText .= "Valid until: {$expirationLabel}\n";
            }
        }

        $uploadedByRowHtml = $uploadedBy !== ''
            ? '<tr><td style="padding:6px 12px 6px 0;color:#64748b;">Filed by</td><td style="padding:6px 0;font-weight:600;color:#0f172a;">' . htmlspecialchars($uploadedBy, ENT_QUOTES, 'UTF-8') . '</td></tr>'
            : '';
        $uploadedByRowText = $uploadedBy !== '' ? "Filed by: {$uploadedBy}\n" : '';

        $html = '<!doctype html>'
            . '<html><body style="margin:0;background:#f8fafc;font-family:Arial,sans-serif;color:#0f172a;">'
            . '  <div style="padding:28px 14px;">'
            . '    <div style="max-width:560px;margin:0 auto;border:1px solid #e2e8f0;border-radius:14px;background:#ffffff;overflow:hidden;">'
            . '      <div style="background:#0f766e;color:#ffffff;padding:18px 22px;">'
            . '        <div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;">' . $safeCompanyName . '</div>'
            . '        <div style="margin-top:6px;font-size:22px;font-weight:700;">' . $safeHeadline . '</div>'
            . '      </div>'
            . '      <div style="padding:22px;">'
            . '        <p style="margin:0 0 14px;">Hello ' . $safeClientName . ',</p>'
            . '        <p style="margin:0 0 16px;">' . $leadHtml . ' ' . htmlspecialchars($reviewText, ENT_QUOTES, 'UTF-8') . '</p>'
            . '        <table role="presentation" style="width:100%;border-collapse:collapse;font-size:14px;">'
            . $documentRowsHtml
            . '          <tr><td style="padding:6px 12px 6px 0;color:#64748b;">Filed on</td><td style="padding:6px 0;font-weight:600;color:#0f172a;">' . $safeUploadedLabel . '</td></tr>'
            . $uploadedByRowHtml
            . '        </table>'
            . '        <p style="margin:18px 0 0;color:#475569;">If anything looks wrong, reply to this email and we will look into it.</p>'
            . '        <p style="margin:18px 0 0;color:#475569;">Thank you,<br>' . $safeCompanyName . '</p>'
            . '      </div>'
            . '    </div>'
            . '  </div>'
            . '</body></html>';

        $text = "Hello {$clientName},\n\n"
            . $leadText . ' ' . $reviewText . "\n\n"
            . $documentRowsText
            // The batch list is bulleted, so it needs separating from the
            // filing details below it; the single-document rows are the same
            // kind of "key: value" line and read as one block with them.
            . ($isBatch ? "\n" : '')
            . 'Filed on: ' . ($uploadedLabel !== '' ? $uploadedLabel : '-') . "\n"
            . $uploadedByRowText
            . "\n"
            . "If anything looks wrong, reply to this email and we will look into it.\n\n"
            . "Thank you,\n{$companyName}";

        return [
            'subject' => $companyName . ' - ' . $subjectLine,
            'headline' => $headline,
            'html' => $html,
            'text' => $text,
        ];
    }
}

if (!function_exists('monitoring_send_document_upload_email')) {
    /**
     * Emails the client that their document is on file.
     *
     * The file itself is not attached: a document slot holds one current copy
     * that the client can open from their Documents page any time, and an
     * attachment of up to 10MB would hold the upload request open for as long
     * as it takes to hand it to the SMTP server.
     *
     * Returns the {attempted, sent, status, message} shape the other mailers
     * use, so the caller can report delivery without knowing how mail is sent.
     *
     * A batch is one email listing every document, not one email each: a client
     * whose seven files were filed in a single sitting should find one message
     * about it, and seven near-identical ones from the same minute is the
     * pattern bulk-mail filters are built to catch.
     *
     * @param array $context client_name, client_email, uploaded_at, uploaded_by,
     *                       documents[] of {label, filename, expiration_date, replaced}
     * @return array{attempted:bool,sent:bool,status:string,message:string}
     */
    function monitoring_send_document_upload_email(PDO $conn, array $context): array
    {
        $documents = monitoring_document_upload_documents($context);
        if (empty($documents)) {
            return [
                'attempted' => false,
                'sent' => false,
                'status' => 'skipped',
                'message' => 'There was nothing to email about.',
            ];
        }

        $recipientEmail = trim((string)($context['client_email'] ?? ''));
        if ($recipientEmail === '' || !filter_var($recipientEmail, FILTER_VALIDATE_EMAIL)) {
            return [
                'attempted' => false,
                'sent' => false,
                'status' => 'skipped',
                'message' => 'The document was saved, but the client has no valid email address on file.',
            ];
        }

        $smtp = monitoring_mail_smtp_settings($conn);
        if ($smtp['user'] === '' || $smtp['pass'] === '') {
            return [
                'attempted' => false,
                'sent' => false,
                'status' => 'failed',
                'message' => 'The document was saved, but the email service is not configured.',
            ];
        }

        $companyName = monitoring_get_system_company_name($conn);
        $supportEmail = monitoring_get_system_support_email($conn);
        $clientName = trim((string)($context['client_name'] ?? '')) ?: 'Client';

        $content = monitoring_document_upload_email_content($context, $companyName);
        $summary = monitoring_document_upload_summary($documents);
        $isBatch = $summary['count'] > 1;

        $mail = new \PHPMailer\PHPMailer\PHPMailer(true);

        try {
            $mail->isSMTP();
            $mail->Host = $smtp['host'];
            $mail->SMTPAuth = true;
            $mail->Username = $smtp['user'];
            $mail->Password = $smtp['pass'];
            $mail->SMTPSecure = \PHPMailer\PHPMailer\PHPMailer::ENCRYPTION_STARTTLS;
            $mail->Port = $smtp['port'];
            // An unreachable SMTP host must not hold the upload response open.
            $mail->Timeout = 15;

            // Message-ID on the sender's own domain, List-Unsubscribe, UTF-8
            // quoted-printable, and the automated-mail headers - the spam
            // signals that are fixable in code rather than in DNS.
            monitoring_mail_harden_deliverability($mail, $smtp['user'], $supportEmail);

            // From has to stay the authenticated account or SPF/DKIM alignment
            // breaks and the message is filtered no matter what else we set.
            $mail->setFrom($smtp['user'], $companyName);
            if ($supportEmail !== '') {
                $mail->addReplyTo($supportEmail, $companyName . ' Support');
            }
            $mail->addAddress($recipientEmail, $clientName);

            // Plain and specific. ALL CAPS, "FREE" and exclamation marks in a
            // subject line are exactly what content filters score against.
            $mail->Subject = $content['subject'];
            $mail->isHTML(true);
            $mail->Body = $content['html'];
            // A text alternative is not decoration: HTML-only mail is one of the
            // oldest and cheapest spam signals there is.
            $mail->AltBody = $content['text'];

            $mail->send();

            return [
                'attempted' => true,
                'sent' => true,
                'status' => 'sent',
                'message' => ($isBatch ? $summary['count'] . ' documents emailed to ' : 'Document email sent to ')
                    . $recipientEmail . '.',
            ];
        } catch (Throwable $e) {
            error_log('document upload email error: ' . $e->getMessage());
            return [
                'attempted' => true,
                'sent' => false,
                'status' => 'failed',
                'message' => $isBatch
                    ? 'The documents were saved, but the email could not be sent.'
                    : 'The document was saved, but the email could not be sent.',
            ];
        }
    }
}
