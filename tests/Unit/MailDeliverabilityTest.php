<?php

declare(strict_types=1);

use PHPMailer\PHPMailer\PHPMailer;
use PHPUnit\Framework\TestCase;

/**
 * backend/api/mail_helpers.php - monitoring_mail_harden_deliverability()
 *
 * Every outbound message in the system now goes through this one function:
 * signup and approval mail, the password reset code, the Gmail change code, new
 * staff accounts and their temporary password, appointment and consultation
 * updates, certificates, task completions, payment reminders, client reports,
 * document uploads, the website contact form and the SMTP test. That makes it
 * the single point where a mistake would push all of them into spam at once, so
 * what it sets is pinned here rather than left to a reading of the code.
 *
 * What it cannot do is worth stating too: SPF, DKIM and DMARC are DNS records.
 * They pass today because the From address is the same Gmail account PHPMailer
 * authenticates as, which is why testTheEnvelopeSenderStaysAlignedWithFrom()
 * exists - sending as a different From is the one change that would undo all of
 * this.
 */
final class MailDeliverabilityTest extends TestCase
{
    public static function setUpBeforeClass(): void
    {
        monitoring_test_require('mail_helpers.php');
    }

    private function harden(string $fromEmail, string $supportEmail = '', bool $includeUnsubscribe = true): PHPMailer
    {
        $mail = new PHPMailer(true);
        monitoring_mail_harden_deliverability($mail, $fromEmail, $supportEmail, $includeUnsubscribe);

        return $mail;
    }

    /** @return array<string, string> header name (lowercased) => value */
    private function customHeaders(PHPMailer $mail): array
    {
        $headers = [];
        foreach ($mail->getCustomHeaders() as $header) {
            $headers[strtolower((string)$header[0])] = (string)$header[1];
        }

        return $headers;
    }

    public function testTheMessageIdUsesTheSendingDomainRatherThanLocalhost(): void
    {
        // PHPMailer builds this from the server hostname, which on XAMPP is
        // "localhost" - a well-known spam signal that costs nothing to fix.
        $mail = $this->harden('accounts@example.com');

        $this->assertStringEndsWith('@example.com>', $mail->MessageID);
        $this->assertStringNotContainsString('localhost', $mail->MessageID);
    }

    public function testTwoMessagesNeverShareAMessageId(): void
    {
        $this->assertNotSame(
            $this->harden('accounts@example.com')->MessageID,
            $this->harden('accounts@example.com')->MessageID
        );
    }

    public function testTheHostnameMatchesTheSendingDomain(): void
    {
        $this->assertSame('example.com', $this->harden('accounts@example.com')->Hostname);
    }

    public function testLeavesTheMessageIdAloneWhenTheFromAddressIsUnusable(): void
    {
        // Better PHPMailer's own default than a malformed Message-ID.
        $mail = $this->harden('not-an-address');

        $this->assertSame('', $mail->MessageID);
        $this->assertSame('', $mail->Hostname);
    }

    public function testDeclaresUtf8AndQuotedPrintable(): void
    {
        // Mis-declared encoding trips content filters on nothing more than an
        // accented client name.
        $mail = $this->harden('accounts@example.com');

        $this->assertSame('UTF-8', $mail->CharSet);
        $this->assertSame(PHPMailer::ENCODING_QUOTED_PRINTABLE, $mail->Encoding);
    }

    public function testCarriesTheOneClickUnsubscribeGmailHasExpectedSince2024(): void
    {
        $headers = $this->customHeaders($this->harden('accounts@example.com', 'support@example.com'));

        $this->assertSame('<mailto:support@example.com?subject=unsubscribe>', $headers['list-unsubscribe'] ?? '');
        $this->assertSame('List-Unsubscribe=One-Click', $headers['list-unsubscribe-post'] ?? '');
    }

    public function testFallsBackToTheSendingAddressWhenNoSupportInboxIsConfigured(): void
    {
        // An unsubscribe route still has to reach a human.
        $headers = $this->customHeaders($this->harden('accounts@example.com'));

        $this->assertSame('<mailto:accounts@example.com?subject=unsubscribe>', $headers['list-unsubscribe'] ?? '');
    }

    public function testOmitsTheUnsubscribeRouteForMailTheOfficeSendsToItself(): void
    {
        // The contact-form notification and the SMTP test. Pointing an
        // unsubscribe header at the recipient's own inbox is meaningless, and
        // acting on it would teach their provider to treat this sender as bulk.
        $headers = $this->customHeaders($this->harden('accounts@example.com', 'support@example.com', false));

        $this->assertArrayNotHasKey('list-unsubscribe', $headers);
        $this->assertArrayNotHasKey('list-unsubscribe-post', $headers);
    }

    public function testSkipsAnUnsubscribeRouteThatIsNotAValidAddress(): void
    {
        $headers = $this->customHeaders($this->harden('not-an-address', 'also not an address'));

        $this->assertArrayNotHasKey('list-unsubscribe', $headers);
    }

    public function testMarksTheMailAutomatedSoNothingBounceLoopsOrAutoReplies(): void
    {
        $headers = $this->customHeaders($this->harden('accounts@example.com'));

        $this->assertSame('auto-generated', $headers['auto-submitted'] ?? '');
        $this->assertSame('OOF, AutoReply', $headers['x-auto-response-suppress'] ?? '');
    }

    public function testSetsEveryHeaderExactlyOnce(): void
    {
        // Duplicated headers are scored against on their own, and a caller that
        // hand-rolls what the helper already sets is how that happens.
        $names = array_map(
            static fn (array $header): string => strtolower((string)$header[0]),
            $this->harden('accounts@example.com', 'support@example.com')->getCustomHeaders()
        );

        $this->assertSame(array_unique($names), $names, 'a header was added twice: ' . implode(', ', $names));
    }

    public function testTheEnvelopeSenderStaysAlignedWithFrom(): void
    {
        // SPF and DKIM pass because the From address is the account PHPMailer
        // authenticates as. Sending as a different From is what would break
        // alignment and filter everything, so this pins that setFrom() carries
        // the envelope sender with it.
        $mail = $this->harden('accounts@example.com', 'support@example.com');
        $mail->setFrom('accounts@example.com', 'Example Accounting');

        $this->assertSame('accounts@example.com', $mail->Sender);
        $this->assertSame('accounts@example.com', $mail->From);
    }

    public function testProducesAMultipartMessageWithARealPlainTextPart(): void
    {
        // HTML-only mail is one of the oldest and cheapest spam signals there
        // is, so the two-part shape is checked on a composed message.
        $mail = $this->harden('accounts@example.com', 'support@example.com');
        $mail->isMail();
        $mail->setFrom('accounts@example.com', 'Example Accounting');
        $mail->addAddress('client@example.net', 'Juan Dela Cruz');
        $mail->Subject = 'Example Accounting - Your Business Permit has been uploaded';
        $mail->isHTML(true);
        $mail->Body = '<html><body><p>Hello Juan Dela Cruz,</p></body></html>';
        $mail->AltBody = "Hello Juan Dela Cruz,\n";
        $mail->preSend();

        $raw = $mail->getSentMIMEMessage();

        $this->assertStringContainsString('Content-Type: multipart/alternative', $raw);
        $this->assertStringContainsString('Content-Type: text/plain; charset=UTF-8', $raw);
        $this->assertStringContainsString('Content-Type: text/html; charset=UTF-8', $raw);
    }
}
