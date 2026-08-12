<?php

declare(strict_types=1);

use PHPUnit\Framework\TestCase;

/**
 * The database half of administrator security alerts, against in-memory SQLite.
 *
 * The unit tests cover the wording; what needs a database is the delivery rule,
 * and it is the part with a real failure mode on each side:
 *
 *  - fan out to too few people and a blocked account goes unnoticed
 *  - fan out without a cooldown and a bot re-tripping one lock fills every
 *    administrator's panel with the same sentence
 *
 * The cooldown is keyed by the notification type, and the type carries the
 * account id, so "the same account again" and "a second account" have to come
 * out differently. That distinction is what these tests pin down.
 *
 * SQLite is used so the suite still runs with no MySQL server or credentials.
 * The SQL under test is plain INSERT/SELECT with named placeholders, so it is
 * the same behaviour production runs.
 */
final class SecurityAlertDeliveryTest extends TestCase
{
    private PDO $db;

    public static function setUpBeforeClass(): void
    {
        monitoring_test_require('security_alert_helpers.php');
    }

    protected function setUp(): void
    {
        if (!in_array('sqlite', PDO::getAvailableDrivers(), true)) {
            $this->markTestSkipped('pdo_sqlite is not enabled.');
        }

        $this->db = new PDO('sqlite::memory:', null, null, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        ]);

        $this->db->exec(
            'CREATE TABLE notifications (
                notifications_ID INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                sender_id INTEGER NULL,
                type TEXT NOT NULL,
                message TEXT NOT NULL,
                is_read INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL DEFAULT (datetime(\'now\'))
            )'
        );
        $this->db->exec('CREATE TABLE role (Role_id INTEGER PRIMARY KEY, Role_name TEXT NOT NULL)');
        $this->db->exec('CREATE TABLE user (User_id INTEGER PRIMARY KEY, Role_id INTEGER NOT NULL)');

        $this->db->exec("INSERT INTO role (Role_id, Role_name) VALUES (1, 'Admin'), (4, 'Client')");
        // Two administrators and a client: the client must never be told.
        $this->db->exec('INSERT INTO user (User_id, Role_id) VALUES (1, 1), (2, 1), (9, 4)');

        // The cooldown compares a PHP-generated cutoff against a database-generated
        // created_at. That is only sound because backend/timezone.php puts the
        // MySQL session on the same zone as PHP - without it the two clocks drift
        // apart and the window is meaningless. SQLite's datetime('now') is UTC, so
        // this trigger restores the alignment production actually has; otherwise
        // every row would look older than the cutoff and no dedupe would ever be
        // exercised.
        $this->db->exec(
            "CREATE TRIGGER notifications_php_clock AFTER INSERT ON notifications
             BEGIN
                UPDATE notifications
                SET created_at = '" . date('Y-m-d H:i:s') . "'
                WHERE notifications_ID = NEW.notifications_ID;
             END"
        );
    }

    /** @return array<int, array<string, mixed>> */
    private function notifications(): array
    {
        return $this->db->query('SELECT * FROM notifications ORDER BY notifications_ID')->fetchAll(PDO::FETCH_ASSOC);
    }

    public function testTheAdminRoleIsResolvedByNameRatherThanAssumed(): void
    {
        self::assertSame(1, monitoring_security_alert_admin_role_id($this->db));
    }

    public function testAdminRecipientsExcludeEveryOtherRole(): void
    {
        $ids = monitoring_security_alert_admin_user_ids($this->db);
        sort($ids);

        self::assertSame([1, 2], $ids);
    }

    public function testAnAlertReachesEveryAdministratorOnce(): void
    {
        $sent = monitoring_security_alert_notify_admins($this->db, 'security_account_blocked:12', 'Account 12 blocked.');

        self::assertSame(2, $sent);
        $rows = $this->notifications();
        self::assertCount(2, $rows);
        self::assertSame([1, 2], array_map(static fn ($row) => (int)$row['user_id'], $rows));
        self::assertSame('Account 12 blocked.', $rows[0]['message']);
    }

    public function testTheAlertIsRaisedBySystemRatherThanAttributedToAPerson(): void
    {
        monitoring_security_alert_notify_admins($this->db, 'security_account_blocked:12', 'Account 12 blocked.');

        // The actor is usually the person being refused, so attributing the
        // notification to them would read as though they sent it.
        foreach ($this->notifications() as $row) {
            self::assertNull($row['sender_id']);
        }
    }

    public function testARepeatForTheSameAccountIsSuppressedInsideTheCooldown(): void
    {
        monitoring_security_alert_notify_admins($this->db, 'security_account_locked:12', 'First lock.');
        $second = monitoring_security_alert_notify_admins($this->db, 'security_account_locked:12', 'Second lock.');

        self::assertSame(0, $second);
        self::assertCount(2, $this->notifications());
    }

    public function testADifferentAccountStillAlertsInsideTheSameWindow(): void
    {
        monitoring_security_alert_notify_admins($this->db, 'security_account_locked:12', 'Account 12 locked.');
        $second = monitoring_security_alert_notify_admins($this->db, 'security_account_locked:77', 'Account 77 locked.');

        // Two people locked out in the same minute is two things to look at.
        self::assertSame(2, $second);
        self::assertCount(4, $this->notifications());
    }

    public function testACooldownOfZeroLetsConsecutiveWindowsBothReport(): void
    {
        // How the aggregate alerts run: the monitor's own throttle is the
        // interval, so a second busy window must not be swallowed here.
        monitoring_security_alert_notify_admins($this->db, 'security_rate_limit', 'First burst.', 0);
        $second = monitoring_security_alert_notify_admins($this->db, 'security_rate_limit', 'Second burst.', 0);

        self::assertSame(2, $second);
        self::assertCount(4, $this->notifications());
    }

    public function testAnExpiredCooldownAllowsTheNextAlert(): void
    {
        monitoring_security_alert_notify_admins($this->db, 'security_account_locked:12', 'First lock.');
        $this->db->exec(
            "UPDATE notifications SET created_at = '" . date('Y-m-d H:i:s', time() - 7200) . "'"
        );

        $second = monitoring_security_alert_notify_admins($this->db, 'security_account_locked:12', 'Later lock.');

        self::assertSame(2, $second);
    }

    public function testAnEmptyMessageOrTypeIsNotDelivered(): void
    {
        self::assertSame(0, monitoring_security_alert_notify_admins($this->db, 'security_rate_limit', '   '));
        self::assertSame(0, monitoring_security_alert_notify_admins($this->db, '  ', 'Something happened.'));
        self::assertCount(0, $this->notifications());
    }

    public function testNoAdministratorsMeansNoAlertRatherThanAnError(): void
    {
        $this->db->exec('DELETE FROM user WHERE Role_id = 1');

        self::assertSame(0, monitoring_security_alert_notify_admins($this->db, 'security_rate_limit', 'A burst.'));
    }

    public function testTheTypeIsTruncatedToTheColumnWidth(): void
    {
        // notifications.type is varchar(50) in MySQL. SQLite would happily store
        // more, which is exactly why the trim has to happen in PHP.
        monitoring_security_alert_notify_admins($this->db, str_repeat('security_x', 12), 'Overlong type.');

        foreach ($this->notifications() as $row) {
            self::assertLessThanOrEqual(50, strlen((string)$row['type']));
        }
    }
}
