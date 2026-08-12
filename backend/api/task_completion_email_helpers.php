<?php
// The "your service is finished" email a client gets when staff press Done on
// the My Tasks board.
//
// Deliberately separate from the certificate email in certificate_helpers.php.
// That one only goes out when the service has a certificate template and the
// PNG renderer succeeds, so on every other service the client was told nothing
// at all. This one always goes out - and stands down when the certificate mail
// already carried the news, so nobody gets the same completion twice.

require_once __DIR__ . '/employee_specialization.php';
require_once __DIR__ . '/mail_helpers.php';
require_once __DIR__ . '/service_type_helpers.php';
require_once __DIR__ . '/../../vendor/autoload.php';

if (!function_exists('monitoring_task_completion_fetch_context')) {
    function monitoring_task_completion_fetch_context(PDO $conn, int $clientServiceId): ?array
    {
        if ($clientServiceId <= 0) {
            return null;
        }

        $stmt = $conn->prepare(
            'SELECT
                cs.Client_services_ID AS task_id,
                cs.Name AS task_name,
                cs.Date AS due_date,
                COALESCE(' . monitoring_service_type_label_sql('st') . ', cs.Name) AS service_name,
                CONCAT_WS(" ", c.First_name, c.Middle_name, c.Last_name) AS client_name,
                c.Email AS client_email,
                COALESCE(
                    NULLIF(TRIM(CONCAT_WS(" ", NULLIF(TRIM(acc.first_name), ""), NULLIF(TRIM(acc.middle_name), ""), NULLIF(TRIM(acc.last_name), ""))), ""),
                    NULLIF(TRIM(acc.Username), "")
                ) AS handled_by
             FROM client_services cs
             LEFT JOIN services_type st ON st.Services_type_Id = cs.Services_type_Id
             LEFT JOIN client c ON c.Client_ID = cs.Client_ID
             LEFT JOIN user acc ON acc.User_id = cs.User_ID
             WHERE cs.Client_services_ID = :task_id
             LIMIT 1'
        );
        $stmt->execute([':task_id' => $clientServiceId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);

        return $row ?: null;
    }
}

if (!function_exists('monitoring_send_task_completion_email')) {
    /**
     * @return array{attempted:bool,sent:bool,status:string,message:string}
     */
    function monitoring_send_task_completion_email(PDO $conn, int $clientServiceId): array
    {
        $task = monitoring_task_completion_fetch_context($conn, $clientServiceId);
        if ($task === null) {
            return [
                'attempted' => false,
                'sent' => false,
                'status' => 'skipped',
                'message' => 'Completed task details could not be found.',
            ];
        }

        $recipientEmail = trim((string)($task['client_email'] ?? ''));
        if ($recipientEmail === '' || !filter_var($recipientEmail, FILTER_VALIDATE_EMAIL)) {
            return [
                'attempted' => false,
                'sent' => false,
                'status' => 'skipped',
                'message' => 'No valid client email is on file, so no completion email was sent.',
            ];
        }

        $smtp = monitoring_mail_smtp_settings($conn);
        if ($smtp['user'] === '' || $smtp['pass'] === '') {
            return [
                'attempted' => false,
                'sent' => false,
                'status' => 'failed',
                'message' => 'The task was completed, but the email service is not configured.',
            ];
        }

        $companyName = monitoring_get_system_company_name($conn);
        $supportEmail = monitoring_get_system_support_email($conn);
        $clientName = trim((string)($task['client_name'] ?? '')) ?: 'Client';
        $serviceName = trim((string)($task['service_name'] ?? '')) ?: 'Service';
        $taskName = trim((string)($task['task_name'] ?? ''));
        $handledBy = trim((string)($task['handled_by'] ?? ''));
        $completedOn = date('M j, Y');

        $safeCompanyName = htmlspecialchars($companyName, ENT_QUOTES, 'UTF-8');
        $safeClientName = htmlspecialchars($clientName, ENT_QUOTES, 'UTF-8');
        $safeServiceName = htmlspecialchars($serviceName, ENT_QUOTES, 'UTF-8');
        $safeTaskName = htmlspecialchars($taskName, ENT_QUOTES, 'UTF-8');
        $safeHandledBy = htmlspecialchars($handledBy, ENT_QUOTES, 'UTF-8');
        $safeCompletedOn = htmlspecialchars($completedOn, ENT_QUOTES, 'UTF-8');

        $taskRowHtml = $taskName !== '' && strcasecmp($taskName, $serviceName) !== 0
            ? '<tr><td style="padding:6px 0;color:#64748b;">Task</td><td style="padding:6px 0;font-weight:600;color:#0f172a;">' . $safeTaskName . '</td></tr>'
            : '';
        $taskRowText = $taskName !== '' && strcasecmp($taskName, $serviceName) !== 0
            ? "Task: {$taskName}\n"
            : '';
        $handledByRowHtml = $handledBy !== ''
            ? '<tr><td style="padding:6px 0;color:#64748b;">Handled by</td><td style="padding:6px 0;font-weight:600;color:#0f172a;">' . $safeHandledBy . '</td></tr>'
            : '';
        $handledByRowText = $handledBy !== '' ? "Handled by: {$handledBy}\n" : '';

        $mail = new \PHPMailer\PHPMailer\PHPMailer(true);

        try {
            $mail->isSMTP();
            $mail->Host = $smtp['host'];
            $mail->SMTPAuth = true;
            $mail->Username = $smtp['user'];
            $mail->Password = $smtp['pass'];
            $mail->SMTPSecure = \PHPMailer\PHPMailer\PHPMailer::ENCRYPTION_STARTTLS;
            $mail->Port = $smtp['port'];
            // An unreachable SMTP host must not hold the Done click open.
            $mail->Timeout = 15;

            monitoring_mail_harden_deliverability($mail, $smtp['user'], $supportEmail);

            // From has to stay the authenticated account or SPF/DKIM alignment
            // breaks and the message is filtered no matter what else we set.
            $mail->setFrom($smtp['user'], $companyName);
            if ($supportEmail !== '') {
                $mail->addReplyTo($supportEmail, $companyName . ' Support');
            }
            $mail->addAddress($recipientEmail, $clientName);

            // Plain and specific. "Completed", "FREE", "!!!" and ALL CAPS in a
            // subject line are exactly what content filters score against.
            $mail->Subject = $companyName . ' - Your ' . $serviceName . ' service is complete';
            $mail->isHTML(true);
            $mail->Body = '<!doctype html>'
                . '<html><body style="margin:0;background:#f8fafc;font-family:Arial,sans-serif;color:#0f172a;">'
                . '  <div style="padding:28px 14px;">'
                . '    <div style="max-width:560px;margin:0 auto;border:1px solid #e2e8f0;border-radius:14px;background:#ffffff;overflow:hidden;">'
                . '      <div style="background:#0f766e;color:#ffffff;padding:18px 22px;">'
                . '        <div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;">' . $safeCompanyName . '</div>'
                . '        <div style="margin-top:6px;font-size:22px;font-weight:700;">Service Completed</div>'
                . '      </div>'
                . '      <div style="padding:22px;">'
                . '        <p style="margin:0 0 14px;">Hello ' . $safeClientName . ',</p>'
                . '        <p style="margin:0 0 16px;">Your <strong>' . $safeServiceName . '</strong> service has been completed and marked as done.</p>'
                . '        <table role="presentation" style="width:100%;border-collapse:collapse;font-size:14px;">'
                . '          <tr><td style="padding:6px 0;color:#64748b;">Service</td><td style="padding:6px 0;font-weight:600;color:#0f172a;">' . $safeServiceName . '</td></tr>'
                . $taskRowHtml
                . $handledByRowHtml
                . '          <tr><td style="padding:6px 0;color:#64748b;">Completed on</td><td style="padding:6px 0;font-weight:600;color:#0f172a;">' . $safeCompletedOn . '</td></tr>'
                . '        </table>'
                . '        <p style="margin:18px 0 0;color:#475569;">You can sign in to your account to review the details. If anything looks wrong, reply to this email and we will look into it.</p>'
                . '        <p style="margin:18px 0 0;color:#475569;">Thank you,<br>' . $safeCompanyName . '</p>'
                . '      </div>'
                . '    </div>'
                . '  </div>'
                . '</body></html>';
            // A text alternative is not decoration: HTML-only mail is one of the
            // oldest and cheapest spam signals there is.
            $mail->AltBody = "Hello {$clientName},\n\n"
                . "Your {$serviceName} service has been completed and marked as done.\n\n"
                . "Service: {$serviceName}\n"
                . $taskRowText
                . $handledByRowText
                . "Completed on: {$completedOn}\n\n"
                . "You can sign in to your account to review the details. If anything looks wrong, reply to this email and we will look into it.\n\n"
                . "Thank you,\n{$companyName}";

            $mail->send();

            return [
                'attempted' => true,
                'sent' => true,
                'status' => 'sent',
                'message' => 'Completion email sent to ' . $recipientEmail . '.',
            ];
        } catch (Throwable $e) {
            error_log('task completion email error: ' . $e->getMessage());
            return [
                'attempted' => true,
                'sent' => false,
                'status' => 'failed',
                'message' => 'The task was completed, but the email could not be sent.',
            ];
        }
    }
}
