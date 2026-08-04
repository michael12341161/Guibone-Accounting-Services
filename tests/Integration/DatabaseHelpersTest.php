<?php

declare(strict_types=1);

use PHPUnit\Framework\TestCase;

/**
 * The database-backed halves of the shared helper modules, exercised against an
 * in-memory SQLite database.
 *
 * SQLite is used deliberately: the suite has to run on a clean checkout with no
 * MySQL server, no credentials and no fixture data. The SQL in these particular
 * functions is portable (plain INSERT/SELECT with named placeholders), so the
 * behaviour under test is the same one production runs.
 *
 * What SQLite cannot cover is called out on each test that is affected -
 * `SHOW COLUMNS` and `INSERT IGNORE` are MySQL-only, and the tests below assert
 * the documented fallback behaviour for those rather than pretending otherwise.
 */
final class DatabaseHelpersTest extends TestCase
{
    private PDO $db;

    public static function setUpBeforeClass(): void
    {
        monitoring_test_require('notification_helpers.php');
        monitoring_test_require('task_record_helpers.php');
        monitoring_test_require('payment_status_helpers.php');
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
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                sender_id INTEGER NULL,
                type TEXT NOT NULL,
                message TEXT NOT NULL,
                is_read INTEGER NOT NULL DEFAULT 0
            )'
        );
        $this->db->exec(
            'CREATE TABLE role (Role_id INTEGER PRIMARY KEY, Role_name TEXT NOT NULL)'
        );
        $this->db->exec(
            'CREATE TABLE user (
                User_id INTEGER PRIMARY KEY,
                Username TEXT,
                first_name TEXT,
                middle_name TEXT,
                last_name TEXT,
                Role_id INTEGER NULL
            )'
        );
        $this->db->exec(
            'CREATE TABLE status (
                Status_id INTEGER PRIMARY KEY AUTOINCREMENT,
                Status_group TEXT NOT NULL,
                Status_name TEXT NOT NULL
            )'
        );

        $this->db->exec("INSERT INTO role (Role_id, Role_name) VALUES (3, 'Accountant')");
        $this->db->exec(
            "INSERT INTO user (User_id, Username, first_name, middle_name, last_name, Role_id)
             VALUES (7, 'juan.cruz', 'Juan', 'Santos', 'Dela Cruz', 3)"
        );
        // A user with no role, to exercise the LEFT JOIN's null branch.
        $this->db->exec(
            "INSERT INTO user (User_id, Username, first_name, middle_name, last_name, Role_id)
             VALUES (8, 'no.role', 'Ana', NULL, 'Reyes', NULL)"
        );
    }

    private function notificationRows(): array
    {
        return $this->db->query('SELECT * FROM notifications ORDER BY id')->fetchAll(PDO::FETCH_ASSOC);
    }

    // --------------------------------------------------- insertNotification

    public function testInsertsANotificationAsUnread(): void
    {
        insertNotification($this->db, 7, 3, 'task_assigned', 'You have a new task.');

        $rows = $this->notificationRows();
        $this->assertCount(1, $rows);
        $this->assertSame(7, (int)$rows[0]['user_id']);
        $this->assertSame(3, (int)$rows[0]['sender_id']);
        $this->assertSame('task_assigned', $rows[0]['type']);
        $this->assertSame('You have a new task.', $rows[0]['message']);
        $this->assertSame(0, (int)$rows[0]['is_read']);
    }

    public function testStoresAMissingSenderAsNullRatherThanZero(): void
    {
        // A zero sender_id would point at a user that cannot exist and would
        // break the FK on the real schema.
        insertNotification($this->db, 7, 0, 'system', 'Automated message.');
        insertNotification($this->db, 7, null, 'system', 'Another automated message.');

        foreach ($this->notificationRows() as $row) {
            $this->assertNull($row['sender_id']);
        }
    }

    public function testIgnoresInvalidRecipientsInsteadOfThrowing(): void
    {
        insertNotification($this->db, 0, 3, 'system', 'No recipient.');
        insertNotification($this->db, -1, 3, 'system', 'Negative recipient.');
        $this->assertSame([], $this->notificationRows());
    }

    public function testIgnoresBlankMessages(): void
    {
        insertNotification($this->db, 7, 3, 'system', '');
        insertNotification($this->db, 7, 3, 'system', '    ');
        $this->assertSame([], $this->notificationRows());
    }

    public function testKeepsSurroundingWhitespaceOnMessagesThatHaveContent(): void
    {
        // Blankness is judged on the trimmed value, but the stored message is
        // the original - trimming it would silently reformat notification text.
        insertNotification($this->db, 7, 3, 'system', '  Padded message.  ');
        $this->assertSame('  Padded message.  ', $this->notificationRows()[0]['message']);
    }

    // ---------------------------------------------- fetchTaskAssignableUser

    public function testFetchesAnAssignableUserWithTheirRole(): void
    {
        $user = fetchTaskAssignableUser($this->db, 7);

        $this->assertIsArray($user);
        $this->assertSame(7, (int)$user['id']);
        $this->assertSame('juan.cruz', $user['username']);
        $this->assertSame('Juan', $user['first_name']);
        $this->assertSame('Santos', $user['middle_name']);
        $this->assertSame('Dela Cruz', $user['last_name']);
        $this->assertSame(3, (int)$user['role_id']);
        $this->assertSame('Accountant', $user['role_name']);
    }

    public function testReturnsTheUserEvenWhenNoRoleIsAttached(): void
    {
        $user = fetchTaskAssignableUser($this->db, 8);

        $this->assertIsArray($user, 'the LEFT JOIN must not drop role-less users');
        $this->assertSame('Ana', $user['first_name']);
        $this->assertNull($user['role_name']);
    }

    public function testReturnsNullForAnUnknownUser(): void
    {
        $this->assertNull(fetchTaskAssignableUser($this->db, 999));
    }

    public function testShortCircuitsOnNonPositiveIdsWithoutQuerying(): void
    {
        $this->assertNull(fetchTaskAssignableUser($this->db, 0));
        $this->assertNull(fetchTaskAssignableUser($this->db, -5));
    }

    // -------------------------------------------- resolvePaymentStatusRecord

    public function testResolvesAPaymentStatusToItsStoredIdAndName(): void
    {
        $this->db->exec("INSERT INTO status (Status_group, Status_name) VALUES ('PAYMENT', 'Paid')");
        $id = (int)$this->db->lastInsertId();

        $record = resolvePaymentStatusRecord($this->db, 'approved');

        $this->assertIsArray($record, 'the "approved" alias must reach the Paid row');
        $this->assertSame($id, (int)$record['id']);
        $this->assertSame('Paid', $record['name']);
    }

    public function testPrefersTheFirstMatchingCandidateForRejection(): void
    {
        // 'reject' maps to the candidate list ['Reject', 'Rejected', 'Declined'];
        // only the second exists here, so the lookup has to fall through.
        $this->db->exec("INSERT INTO status (Status_group, Status_name) VALUES ('PAYMENT', 'Rejected')");
        $record = resolvePaymentStatusRecord($this->db, 'declined');

        $this->assertIsArray($record);
        $this->assertSame('Rejected', $record['name']);
    }

    public function testReturnsNullForAStatusOutsideTheKnownVocabulary(): void
    {
        $this->assertNull(resolvePaymentStatusRecord($this->db, 'something invented'));
        $this->assertNull(resolvePaymentStatusRecord($this->db, ''));
    }

    public function testReturnsNullWhenTheStatusRowIsAbsentFromTheTable(): void
    {
        // A known vocabulary word with no matching row must not invent an id.
        $this->assertNull(resolvePaymentStatusRecord($this->db, 'penalty'));
    }

    public function testIgnoresStatusRowsBelongingToAnotherGroup(): void
    {
        // `status` is polymorphic: the same name can exist under TASK and
        // PAYMENT. Crossing the groups would file payments under a task status.
        $this->db->exec("INSERT INTO status (Status_group, Status_name) VALUES ('TASK', 'Processing')");
        $this->assertNull(resolvePaymentStatusRecord($this->db, 'processing'));
    }

    public function testEnsurePaymentStatusNameSwallowsAnUnsupportedInsert(): void
    {
        // `INSERT IGNORE` is MySQL-only, so this call cannot succeed on SQLite.
        // The point of the test is that failure is contained: the caller keeps
        // going and reports "unsupported status" rather than surfacing a
        // PDOException to the client.
        ensurePaymentStatusName($this->db, 'Last Day Extension');
        $this->assertNull(resolvePaymentStatusRecord($this->db, 'last day extension'));
    }

    public function testEnsurePaymentStatusNameIgnoresBlankInput(): void
    {
        ensurePaymentStatusName($this->db, '   ');
        $this->assertSame(
            0,
            (int)$this->db->query('SELECT COUNT(*) FROM status')->fetchColumn()
        );
    }
}
