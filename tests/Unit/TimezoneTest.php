<?php

declare(strict_types=1);

use PHPUnit\Framework\TestCase;

/**
 * backend/timezone.php
 *
 * The business timezone, and the `+HH:MM` string that puts the database session
 * on it. Both matter more than they look:
 *
 *  - PHP's default zone was whatever php.ini happened to say - Europe/Berlin on
 *    XAMPP, UTC on most hosts - so every bare date() call was six hours out on
 *    the development machine and eight on a server, while the dozen explicit
 *    Asia/Manila constructions were right. Nothing failed; dates were just
 *    wrong, which is the kind of bug that ships.
 *  - The offset is what MySQL is given. A wrong one silently shifts every
 *    `current_timestamp()` column, and the frontend renders those strings as
 *    local time, so the error lands in front of the client.
 */
final class TimezoneTest extends TestCase
{
    public static function setUpBeforeClass(): void
    {
        require_once __DIR__ . '/../../backend/timezone.php';
    }

    public function testThePhpDefaultZoneIsTheBusinessZone(): void
    {
        // Requiring the file is what sets it - no endpoint should have to.
        $this->assertSame('Asia/Manila', date_default_timezone_get());
    }

    public function testBareDateCallsNowAgreeWithTheExplicitManilaOnesElsewhere(): void
    {
        // The whole point: date('Y-m-d H:i') in an email or a certificate has to
        // mean the same instant as the DateTimeZone('Asia/Manila') calls that
        // compute expiries.
        $bare = date('Y-m-d H:i');
        $explicit = (new DateTimeImmutable('now', new DateTimeZone('Asia/Manila')))->format('Y-m-d H:i');

        $this->assertSame($explicit, $bare);
    }

    public function testTheSqlOffsetForTheBusinessZone(): void
    {
        // The Philippines has not observed DST since 1978, so this is constant.
        $this->assertSame('+08:00', monitoring_timezone_sql_offset());
        $this->assertSame('+08:00', monitoring_timezone_sql_offset('Asia/Manila'));
    }

    public function testTheOffsetIsNumericSoServersWithoutTimezoneTablesAccept(): void
    {
        // `SET time_zone = 'Asia/Manila'` fails with "Unknown or incorrect time
        // zone" wherever mysql_tzinfo_to_sql has never been run, which is most
        // shared hosting. A numeric offset is always understood.
        $this->assertMatchesRegularExpression('/^[+-]\d{2}:\d{2}$/', monitoring_timezone_sql_offset());
    }

    public function testFormatsWesternOffsetsWithTheRightSign(): void
    {
        // A sign or padding slip would move every timestamp by hours.
        $this->assertMatchesRegularExpression('/^-0[45]:00$/', monitoring_timezone_sql_offset('America/New_York'));
        $this->assertSame('+00:00', monitoring_timezone_sql_offset('UTC'));
    }

    public function testFormatsZonesThatAreNotAWholeNumberOfHoursFromUtc(): void
    {
        // Half- and quarter-hour zones are where a naive intdiv($seconds, 3600)
        // silently drops the minutes.
        $this->assertSame('+05:30', monitoring_timezone_sql_offset('Asia/Kolkata'));
        $this->assertSame('+05:45', monitoring_timezone_sql_offset('Asia/Kathmandu'));
    }

    public function testAnUnconfiguredTimezoneIsTheBusinessZone(): void
    {
        $this->assertSame('Asia/Manila', monitoring_resolve_timezone(''));
        $this->assertSame('Asia/Manila', monitoring_resolve_timezone(null));
        $this->assertSame('Asia/Manila', monitoring_resolve_timezone('   '));
    }

    public function testAValidTimezoneIsHonoured(): void
    {
        $this->assertSame('Asia/Singapore', monitoring_resolve_timezone('Asia/Singapore'));
    }

    public function testATypoFallsBackInsteadOfTakingTheSiteDown(): void
    {
        // A bad APP_TIMEZONE must not throw out of the very file every endpoint
        // requires first. Falling back to the business zone is also better than
        // leaving PHP on the host default, which is the bug this removes.
        $this->assertSame('Asia/Manila', monitoring_resolve_timezone('Asia/Manilla'));
        $this->assertSame('Asia/Manila', monitoring_resolve_timezone('Not/AZone'));
    }
}
