<?php
require_once __DIR__ . '/employee_specialization.php';
require_once __DIR__ . '/../../PHPMailer-master/src/Exception.php';
require_once __DIR__ . '/../../PHPMailer-master/src/PHPMailer.php';
require_once __DIR__ . '/../../PHPMailer-master/src/SMTP.php';

if (!function_exists('monitoring_appointment_email_meta_value')) {
    function monitoring_appointment_email_meta_value(string $source, string $key): string
    {
        $pattern = '/^\s*\[' . preg_quote($key, '/') . '\]\s*([^\r\n]*)\s*$/im';
        if (preg_match_all($pattern, $source, $matches)) {
            $values = array_values(array_filter(array_map(static function ($value) {
                return trim((string)$value);
            }, $matches[1] ?? []), static function ($value) {
                return $value !== '';
            }));

            if (!empty($values)) {
                return (string)$values[count($values) - 1];
            }
        }

        return '';
    }
}

if (!function_exists('monitoring_appointment_email_smtp_settings')) {
    function monitoring_appointment_email_smtp_settings(PDO $conn): array
    {
        $smtp = monitoring_get_system_smtp_settings($conn);

        if ((trim((string)($smtp['user'] ?? '')) === '' || trim((string)($smtp['pass'] ?? '')) === '') && file_exists(__DIR__ . '/smtp_config.php')) {
            $localConfig = require __DIR__ . '/smtp_config.php';
            if (is_array($localConfig)) {
                $smtp['user'] = trim((string)($smtp['user'] ?? '')) !== '' ? $smtp['user'] : trim((string)($localConfig['SMTP_USER'] ?? ''));
                $smtp['pass'] = trim((string)($smtp['pass'] ?? '')) !== '' ? $smtp['pass'] : trim((string)($localConfig['SMTP_PASS'] ?? ''));
                $smtp['host'] = trim((string)($smtp['host'] ?? '')) !== '' ? $smtp['host'] : trim((string)($localConfig['SMTP_HOST'] ?? 'smtp.gmail.com'));
                $smtp['port'] = !empty($smtp['port']) ? (int)$smtp['port'] : (int)($localConfig['SMTP_PORT'] ?? 587);
            }
        }

        return [
            'user' => trim((string)($smtp['user'] ?? '')),
            'pass' => trim((string)($smtp['pass'] ?? '')),
            'host' => trim((string)($smtp['host'] ?? 'smtp.gmail.com')) ?: 'smtp.gmail.com',
            'port' => (int)($smtp['port'] ?? 587) ?: 587,
        ];
    }
}

if (!function_exists('monitoring_appointment_email_date_label')) {
    function monitoring_appointment_email_date_label(string $date): string
    {
        $raw = trim($date);
        if ($raw === '') {
            return '';
        }

        try {
            $parsed = new DateTimeImmutable($raw, new DateTimeZone('Asia/Manila'));
            return $parsed->format('M j, Y');
        } catch (Throwable $__) {
            return $raw;
        }
    }
}

if (!function_exists('monitoring_appointment_email_time_label')) {
    function monitoring_appointment_email_time_label(string $time): string
    {
        $raw = trim($time);
        if ($raw === '') {
            return '';
        }

        try {
            $parsed = DateTimeImmutable::createFromFormat('H:i', substr($raw, 0, 5), new DateTimeZone('Asia/Manila'));
            return $parsed instanceof DateTimeImmutable ? $parsed->format('g:i a') : $raw;
        } catch (Throwable $__) {
            return $raw;
        }
    }
}

if (!function_exists('monitoring_send_appointment_client_email')) {
    function monitoring_send_appointment_client_email(PDO $conn, array $appointment, string $action): array
    {
        // Consultations reuse this mailer, so the wording follows the record type
        // instead of always saying "appointment".
        $recordLabel = trim((string)($appointment['record_label'] ?? 'Appointment')) ?: 'Appointment';
        $recordLabelLower = strtolower($recordLabel);

        $recipientEmail = trim((string)($appointment['client_email'] ?? ''));
        if ($recipientEmail === '' || !filter_var($recipientEmail, FILTER_VALIDATE_EMAIL)) {
            return [
                'attempted' => false,
                'sent' => false,
                'message' => 'No valid client email was found, so no ' . $recordLabelLower . ' email was sent.',
            ];
        }

        $smtp = monitoring_appointment_email_smtp_settings($conn);
        if ($smtp['user'] === '' || $smtp['pass'] === '') {
            return [
                'attempted' => false,
                'sent' => false,
                'message' => 'The ' . $recordLabelLower . ' was updated, but the email service is not configured.',
            ];
        }

        $normalizedAction = strtolower(trim($action));
        $titleMap = [
            'approved' => $recordLabel . ' Approved',
            'rejected' => $recordLabel . ' Rejected',
            'rescheduled' => $recordLabel . ' Rescheduled',
        ];
        $title = $titleMap[$normalizedAction] ?? $recordLabel . ' Update';
        $introMap = [
            'approved' => 'Your ' . $recordLabelLower . ' request has been approved.',
            'rejected' => 'Your ' . $recordLabelLower . ' request has been rejected.',
            'rescheduled' => 'Your ' . $recordLabelLower . ' has been rescheduled.',
        ];
        $intro = $introMap[$normalizedAction] ?? 'Your ' . $recordLabelLower . ' has been updated.';

        $companyName = monitoring_get_system_company_name($conn);
        $supportEmail = monitoring_get_system_support_email($conn);
        $clientName = trim((string)($appointment['client_name'] ?? 'Client')) ?: 'Client';
        $serviceName = trim((string)($appointment['service_name'] ?? 'Appointment')) ?: 'Appointment';
        $dateLabel = monitoring_appointment_email_date_label((string)($appointment['date'] ?? ''));
        $timeLabel = monitoring_appointment_email_time_label((string)($appointment['time'] ?? ''));
        $previousDateLabel = monitoring_appointment_email_date_label((string)($appointment['previous_date'] ?? ''));
        $previousTimeLabel = monitoring_appointment_email_time_label((string)($appointment['previous_time'] ?? ''));
        $reason = trim((string)($appointment['reason'] ?? ''));

        $safeCompanyName = htmlspecialchars($companyName, ENT_QUOTES, 'UTF-8');
        $safeClientName = htmlspecialchars($clientName, ENT_QUOTES, 'UTF-8');
        $safeTitle = htmlspecialchars($title, ENT_QUOTES, 'UTF-8');
        $safeIntro = htmlspecialchars($intro, ENT_QUOTES, 'UTF-8');
        $safeServiceName = htmlspecialchars($serviceName, ENT_QUOTES, 'UTF-8');
        $safeDateLabel = htmlspecialchars($dateLabel !== '' ? $dateLabel : '-', ENT_QUOTES, 'UTF-8');
        $safeTimeLabel = htmlspecialchars($timeLabel !== '' ? $timeLabel : '-', ENT_QUOTES, 'UTF-8');
        $safePreviousDateLabel = htmlspecialchars($previousDateLabel, ENT_QUOTES, 'UTF-8');
        $safePreviousTimeLabel = htmlspecialchars($previousTimeLabel, ENT_QUOTES, 'UTF-8');
        $safeReason = nl2br(htmlspecialchars($reason, ENT_QUOTES, 'UTF-8'));

        $previousHtml = '';
        $previousText = '';
        if ($normalizedAction === 'rescheduled' && ($previousDateLabel !== '' || $previousTimeLabel !== '')) {
            $previousHtml = '<tr><td style="padding:6px 0;color:#64748b;">Previous Schedule</td><td style="padding:6px 0;font-weight:600;color:#0f172a;">'
                . trim($safePreviousDateLabel . ($safePreviousDateLabel !== '' && $safePreviousTimeLabel !== '' ? ' and ' : '') . $safePreviousTimeLabel)
                . '</td></tr>';
            $previousText = 'Previous Schedule: ' . trim($previousDateLabel . ($previousDateLabel !== '' && $previousTimeLabel !== '' ? ' and ' : '') . $previousTimeLabel) . "\n";
        }

        $reasonHtml = '';
        $reasonText = '';
        if ($reason !== '') {
            $reasonHtml = '<div style="margin-top:16px;border-radius:10px;border:1px solid #e2e8f0;background:#f8fafc;padding:12px;">'
                . '<div style="margin-bottom:6px;font-size:12px;font-weight:700;color:#334155;">Reason</div>'
                . '<div style="white-space:pre-wrap;color:#475569;">' . $safeReason . '</div>'
                . '</div>';
            $reasonText = "Reason:\n{$reason}\n\n";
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
            $mail->CharSet = 'UTF-8';

            $mail->setFrom($smtp['user'], $companyName);
            if ($supportEmail !== '') {
                $mail->addReplyTo($supportEmail, $companyName . ' Support');
            }
            $mail->addAddress($recipientEmail, $clientName);
            $mail->Subject = $companyName . ' ' . $title;
            $mail->isHTML(true);
            $mail->Body = '<!doctype html>'
                . '<html><body style="margin:0;background:#f8fafc;font-family:Arial,sans-serif;color:#0f172a;">'
                . '  <div style="padding:28px 14px;">'
                . '    <div style="max-width:560px;margin:0 auto;border:1px solid #e2e8f0;border-radius:14px;background:#ffffff;overflow:hidden;">'
                . '      <div style="background:#1e293b;color:#ffffff;padding:18px 22px;">'
                . '        <div style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;">' . $safeCompanyName . '</div>'
                . '        <div style="margin-top:6px;font-size:22px;font-weight:700;">' . $safeTitle . '</div>'
                . '      </div>'
                . '      <div style="padding:22px;">'
                . '        <p style="margin:0 0 14px;">Hello ' . $safeClientName . ',</p>'
                . '        <p style="margin:0 0 16px;">' . $safeIntro . '</p>'
                . '        <table role="presentation" style="width:100%;border-collapse:collapse;font-size:14px;">'
                . '          <tr><td style="padding:6px 0;color:#64748b;">Service</td><td style="padding:6px 0;font-weight:600;color:#0f172a;">' . $safeServiceName . '</td></tr>'
                . $previousHtml
                . '          <tr><td style="padding:6px 0;color:#64748b;">Date</td><td style="padding:6px 0;font-weight:600;color:#0f172a;">' . $safeDateLabel . '</td></tr>'
                . '          <tr><td style="padding:6px 0;color:#64748b;">Time</td><td style="padding:6px 0;font-weight:600;color:#0f172a;">' . $safeTimeLabel . '</td></tr>'
                . '        </table>'
                . $reasonHtml
                . '        <p style="margin:18px 0 0;color:#475569;">Thank you,<br>' . $safeCompanyName . '</p>'
                . '      </div>'
                . '    </div>'
                . '  </div>'
                . '</body></html>';
            $mail->AltBody = "Hello {$clientName},\n\n"
                . $intro . "\n\n"
                . "Service: {$serviceName}\n"
                . $previousText
                . 'Date: ' . ($dateLabel !== '' ? $dateLabel : '-') . "\n"
                . 'Time: ' . ($timeLabel !== '' ? $timeLabel : '-') . "\n\n"
                . $reasonText
                . "Thank you,\n{$companyName}";

            $mail->send();

            return [
                'attempted' => true,
                'sent' => true,
                'message' => $recordLabel . ' email sent to ' . $recipientEmail . '.',
            ];
        } catch (Throwable $e) {
            error_log(strtolower($recordLabel) . ' email error: ' . $e->getMessage());
            return [
                'attempted' => true,
                'sent' => false,
                'message' => 'The ' . $recordLabelLower . ' was updated, but the email could not be sent.',
            ];
        }
    }
}
