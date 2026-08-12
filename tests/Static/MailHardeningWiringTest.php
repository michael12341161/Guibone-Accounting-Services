<?php

declare(strict_types=1);

use PHPUnit\Framework\TestCase;

/**
 * Guards that every outbound message is hardened before it is sent.
 *
 * monitoring_mail_harden_deliverability() is pinned by MailDeliverabilityTest,
 * but a helper is only as good as its call sites and this is a codebase where
 * mailers were repeatedly written by copying a neighbouring one. That is how it
 * ended up with fourteen send sites of which four were hardened, one hand-rolled
 * a partial copy - setting Auto-Submitted and X-Auto-Response-Suppress itself,
 * so calling the helper as well would have put two of each on every message -
 * and nine sent with a Message-ID of <...@localhost>.
 *
 * Nothing about that failure is visible from the application: the send succeeds,
 * the log says sent, and the only symptom is a client saying they never got the
 * email. So the wiring is checked at the source level, where it can be seen.
 */
final class MailHardeningWiringTest extends TestCase
{
    private const API = __DIR__ . '/../../backend/api';

    /**
     * Every file that sends mail, with the number of sends in it.
     *
     * Discovered rather than listed: a new mailer has to be caught by this test
     * on the day it is written, not on the day somebody remembers to add it.
     *
     * @return array<string, int>
     */
    private static function senders(): array
    {
        $senders = [];
        foreach (glob(self::API . '/*.php') ?: [] as $path) {
            $source = (string)file_get_contents($path);
            if (!str_contains($source, 'PHPMailer')) {
                continue;
            }

            $sendCount = preg_match_all('/->send\(\s*\)/', $source);
            if ($sendCount > 0) {
                $senders[basename($path)] = (int)$sendCount;
            }
        }

        return $senders;
    }

    public function testTheSearchActuallyFindsTheMailers(): void
    {
        // A rename that made senders() return nothing would turn every check
        // below into a silent pass.
        $senders = self::senders();

        $this->assertGreaterThanOrEqual(10, count($senders), 'The mailer discovery found suspiciously few files.');
        $this->assertArrayHasKey('password_reset_send_code.php', $senders);
        $this->assertArrayHasKey('document_upload_email_helpers.php', $senders);
    }

    public function testEverySendSiteIsHardenedFirst(): void
    {
        foreach (self::senders() as $file => $sendCount) {
            $source = (string)file_get_contents(self::API . '/' . $file);
            $hardenCount = preg_match_all('/monitoring_mail_harden_deliverability\s*\(/', $source);

            $this->assertGreaterThanOrEqual(
                $sendCount,
                $hardenCount,
                "{$file} sends {$sendCount} message(s) but hardens {$hardenCount}. Every message needs"
                . ' monitoring_mail_harden_deliverability() or it goes out with a localhost Message-ID.'
            );
        }
    }

    public function testNoSenderHandRollsWhatTheHelperAlreadySets(): void
    {
        // Setting these alongside the helper puts the header on the message
        // twice, which filters score against on its own.
        $ownedByTheHelper = ['Auto-Submitted', 'X-Auto-Response-Suppress', 'List-Unsubscribe'];

        foreach (self::senders() as $file => $__) {
            $source = (string)file_get_contents(self::API . '/' . $file);
            foreach ($ownedByTheHelper as $header) {
                $this->assertDoesNotMatchRegularExpression(
                    '/addCustomHeader\s*\(\s*[\'"]' . preg_quote($header, '/') . '/i',
                    $source,
                    "{$file} sets {$header} itself; monitoring_mail_harden_deliverability() already does."
                );
            }
        }
    }

    public function testEverySendSiteOffersAPlainTextAlternative(): void
    {
        // HTML-only mail is one of the oldest and cheapest spam signals there is.
        foreach (self::senders() as $file => $sendCount) {
            $source = (string)file_get_contents(self::API . '/' . $file);
            $altBodyCount = preg_match_all('/->AltBody\s*=/', $source);

            $this->assertGreaterThanOrEqual(
                $sendCount,
                $altBodyCount,
                "{$file} sends {$sendCount} message(s) but sets AltBody {$altBodyCount} time(s)."
            );
        }
    }

    public function testEverySendSiteBoundsHowLongItWillWait(): void
    {
        // PHPMailer defaults to 300s. Every one of these runs inside a request
        // somebody is waiting on, so an unreachable SMTP host would hold the
        // page open for five minutes.
        foreach (self::senders() as $file => $sendCount) {
            $source = (string)file_get_contents(self::API . '/' . $file);
            $timeoutCount = preg_match_all('/->Timeout\s*=/', $source);

            $this->assertGreaterThanOrEqual(
                $sendCount,
                $timeoutCount,
                "{$file} sends {$sendCount} message(s) but sets Timeout {$timeoutCount} time(s)."
            );
        }
    }

    public function testEverySendSiteSendsAsTheAccountItAuthenticatesAs(): void
    {
        // The one change that would undo all of the above: SPF and DKIM pass
        // because From is the same mailbox PHPMailer logs in as, so Google signs
        // the message on the way out. A From of anything else fails DMARC
        // alignment and is filtered no matter what other headers are set.
        foreach (self::senders() as $file => $__) {
            $source = (string)file_get_contents(self::API . '/' . $file);
            preg_match_all('/->setFrom\(\s*([^,\)]+)/', $source, $matches);

            foreach ($matches[1] as $fromArgument) {
                $argument = trim($fromArgument);
                $this->assertMatchesRegularExpression(
                    '/^(\$smtp\[[\'"]user[\'"]\]|\$smtpUser|\$senderEmail)$/',
                    $argument,
                    "{$file} calls setFrom({$argument}). It must send as the authenticated SMTP account"
                    . ' - anything else breaks SPF/DKIM alignment and lands the mail in spam.'
                );
            }
        }
    }
}
