<?php
// Shared outbound-mail plumbing: where the SMTP credentials come from, and the
// headers every client-facing message needs so it lands in the inbox instead of
// the spam folder.
//
// Deliberately free of rate_limit.php and other request-scoped side effects, so
// it can be required from any endpoint - including task_list.php, which calls
// monitoring_enforce_rate_limit() itself.

require_once __DIR__ . '/employee_specialization.php';
require_once __DIR__ . '/../../vendor/autoload.php';

if (!function_exists('monitoring_mail_smtp_settings')) {
    /**
     * SMTP credentials, from the settings table with smtp_config.php as fallback.
     *
     * monitoring_certificate_smtp_settings() and
     * monitoring_appointment_email_smtp_settings() were byte-identical copies of
     * this and now delegate to it, so a credential change is picked up
     * everywhere rather than in two of three places.
     */
    function monitoring_mail_smtp_settings(PDO $conn): array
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

if (!function_exists('monitoring_mail_address_domain')) {
    function monitoring_mail_address_domain(string $email): string
    {
        $at = strrpos($email, '@');
        if ($at === false) {
            return '';
        }

        return strtolower(trim(substr($email, $at + 1)));
    }
}

if (!function_exists('monitoring_mail_harden_deliverability')) {
    /**
     * Apply the anti-spam settings every client-facing message should carry.
     *
     * What this can and cannot fix, so nobody expects more of it than it gives:
     *
     *  - Message-ID domain. PHPMailer builds the Message-ID from the server
     *    hostname, which on XAMPP is "localhost". A Message-ID of
     *    <...@localhost> is a well-known spam signal and costs nothing to fix -
     *    we point it at the sending address's own domain.
     *  - List-Unsubscribe (+ One-Click). Gmail and Yahoo have expected this on
     *    automated mail since February 2024; its absence is scored against the
     *    sender. Needs a real support address, so it is only added when one is
     *    configured, and only for mail sent to somebody who could sensibly stop
     *    receiving it - see $includeUnsubscribe.
     *  - UTF-8 + quoted-printable. Mis-declared encoding trips content filters
     *    on nothing more than an accented client name.
     *  - Precedence/Auto-Submitted. Marks these as automated so mail servers
     *    neither bounce-loop nor auto-reply to them.
     *
     * What it cannot do: SPF, DKIM and DMARC are DNS records, not code. They
     * already pass here because the From address is the same Gmail account
     * PHPMailer authenticates as - Google signs the message on the way out.
     * Sending as a different From than the SMTP user is what would break
     * alignment and land everything in spam, so callers must not do that.
     *
     * @param bool $includeUnsubscribe Pass false for mail the office sends to
     *        itself - the contact-form notification and the SMTP test. There is
     *        nothing for the recipient to unsubscribe from, the header would
     *        point them at their own inbox, and acting on it would teach their
     *        provider to treat this sender as bulk.
     */
    function monitoring_mail_harden_deliverability(
        \PHPMailer\PHPMailer\PHPMailer $mail,
        string $fromEmail,
        string $supportEmail = '',
        bool $includeUnsubscribe = true
    ): void {
        $mail->CharSet = 'UTF-8';
        $mail->Encoding = \PHPMailer\PHPMailer\PHPMailer::ENCODING_QUOTED_PRINTABLE;

        $senderDomain = monitoring_mail_address_domain($fromEmail);
        if ($senderDomain !== '') {
            $mail->Hostname = $senderDomain;
            $mail->MessageID = sprintf(
                '<%s.%s@%s>',
                date('YmdHis'),
                bin2hex(random_bytes(8)),
                $senderDomain
            );
        }

        // Transactional service updates, so there is no mailing list to leave -
        // but an unsubscribe route still has to reach a human.
        $unsubscribeEmail = trim($supportEmail) !== '' ? trim($supportEmail) : trim($fromEmail);
        if ($includeUnsubscribe && $unsubscribeEmail !== '' && filter_var($unsubscribeEmail, FILTER_VALIDATE_EMAIL)) {
            $mail->addCustomHeader('List-Unsubscribe', '<mailto:' . $unsubscribeEmail . '?subject=unsubscribe>');
            $mail->addCustomHeader('List-Unsubscribe-Post', 'List-Unsubscribe=One-Click');
        }

        $mail->addCustomHeader('Auto-Submitted', 'auto-generated');
        $mail->addCustomHeader('X-Auto-Response-Suppress', 'OOF, AutoReply');
    }
}
