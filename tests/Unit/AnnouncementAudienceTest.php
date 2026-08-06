<?php

declare(strict_types=1);

namespace Monitoring\Tests\Unit;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * The audience rules that decide who receives an announcement.
 *
 * These run on the server because that is where the rule has to hold: a client
 * must never be sent an employees-only announcement, not merely be trusted to
 * hide one. src/utils/announcement_audience.test.js covers the same rules on
 * the browser side, where they only drive labels and the editor.
 */
final class AnnouncementAudienceTest extends TestCase
{
    private const ADMIN = 1;
    private const SECRETARY = 2;
    private const ACCOUNTANT = 3;
    private const CLIENT = 4;
    private const CUSTOM_ROLE = 5;

    public static function setUpBeforeClass(): void
    {
        monitoring_test_require('announcement_audience_helpers.php');
    }

    public function testKnownAudiencesSurviveNormalization(): void
    {
        self::assertSame('all', monitoring_announcement_normalize_audience('all'));
        self::assertSame('staff', monitoring_announcement_normalize_audience('staff'));
        self::assertSame('clients', monitoring_announcement_normalize_audience('clients'));
    }

    public function testNormalizationToleratesCasingAndPadding(): void
    {
        self::assertSame('staff', monitoring_announcement_normalize_audience('  STAFF '));
    }

    #[DataProvider('unrecognisedAudiences')]
    public function testUnrecognisedAudienceFallsBackToEveryone($value): void
    {
        // Falling back to 'all' keeps a bad value visible rather than silently
        // hiding an announcement from every single user.
        self::assertSame('all', monitoring_announcement_normalize_audience($value));
    }

    public static function unrecognisedAudiences(): array
    {
        return [
            'empty' => [''],
            'null' => [null],
            'whitespace' => ['   '],
            'wrong word' => ['employees'],
            'number' => [42],
        ];
    }

    public function testEveryoneReachesEveryRole(): void
    {
        foreach ([self::ADMIN, self::SECRETARY, self::ACCOUNTANT, self::CLIENT, self::CUSTOM_ROLE] as $roleId) {
            self::assertTrue(monitoring_announcement_audience_visible_to('all', $roleId));
        }
    }

    public function testEmployeesOnlyIsHiddenFromClients(): void
    {
        // The requirement, stated directly.
        self::assertFalse(monitoring_announcement_audience_visible_to('staff', self::CLIENT));
        self::assertTrue(monitoring_announcement_audience_visible_to('staff', self::ADMIN));
        self::assertTrue(monitoring_announcement_audience_visible_to('staff', self::SECRETARY));
        self::assertTrue(monitoring_announcement_audience_visible_to('staff', self::ACCOUNTANT));
    }

    public function testARoleAddedLaterCountsAsAnEmployee(): void
    {
        // "Employees" is defined as "not a client", so a role created through
        // the New Role page needs no change here.
        self::assertTrue(monitoring_announcement_audience_visible_to('staff', self::CUSTOM_ROLE));
        self::assertFalse(monitoring_announcement_audience_visible_to('clients', self::CUSTOM_ROLE));
    }

    public function testClientsOnlyIsHiddenFromEmployees(): void
    {
        self::assertTrue(monitoring_announcement_audience_visible_to('clients', self::CLIENT));
        self::assertFalse(monitoring_announcement_audience_visible_to('clients', self::ACCOUNTANT));
    }

    #[DataProvider('unplaceableRoles')]
    public function testAnUnplaceableRoleSeesOnlyEveryoneAnnouncements(int $roleId): void
    {
        self::assertTrue(monitoring_announcement_audience_visible_to('all', $roleId));
        self::assertFalse(monitoring_announcement_audience_visible_to('staff', $roleId));
        self::assertFalse(monitoring_announcement_audience_visible_to('clients', $roleId));
    }

    public static function unplaceableRoles(): array
    {
        return ['no role' => [0], 'negative' => [-1]];
    }

    public function testAnUnreadableAudienceBehavesAsEveryone(): void
    {
        self::assertTrue(monitoring_announcement_audience_visible_to('nonsense', self::CLIENT));
        self::assertTrue(monitoring_announcement_audience_visible_to(null, self::CLIENT));
    }

    public function testOnlyAnnouncementWritersKeepSeeingEverything(): void
    {
        // Admin and secretary write announcements. Hiding a clients-only one
        // from them would leave nobody able to edit or delete it.
        self::assertTrue(monitoring_announcement_audience_can_manage(self::ADMIN));
        self::assertTrue(monitoring_announcement_audience_can_manage(self::SECRETARY));
        self::assertFalse(monitoring_announcement_audience_can_manage(self::ACCOUNTANT));
        self::assertFalse(monitoring_announcement_audience_can_manage(self::CLIENT));
        self::assertFalse(monitoring_announcement_audience_can_manage(0));
    }

    public function testLabelsMatchWhatTheEditorShows(): void
    {
        self::assertSame('Everyone', monitoring_announcement_audience_label('all'));
        self::assertSame('Employees only', monitoring_announcement_audience_label('staff'));
        self::assertSame('Clients only', monitoring_announcement_audience_label('clients'));
        self::assertSame('Everyone', monitoring_announcement_audience_label('nonsense'));
    }

    public function testEveryOfferedValueHasALabelAndIsUnderstood(): void
    {
        foreach (monitoring_announcement_audience_values() as $value) {
            self::assertSame($value, monitoring_announcement_normalize_audience($value));
            self::assertNotSame('', monitoring_announcement_audience_label($value));
        }
    }
}
