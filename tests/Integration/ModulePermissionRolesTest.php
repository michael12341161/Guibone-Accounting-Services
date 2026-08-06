<?php

declare(strict_types=1);

use PHPUnit\Framework\TestCase;

/**
 * Custom-role enumeration against a real connection.
 *
 * The resolver's unit tests cover it with no connection at all, which only ever
 * reaches the built-in fallback. This is the other branch: the one that reads the
 * `role` table, and so the one that decides whether a role created in the admin UI
 * appears in the permission matrix at all. A custom role missing from that map is
 * silently dropped from every grant lookup.
 *
 * SQLite for the same reason as DatabaseHelpersTest - the query here is a plain
 * ordered SELECT, so it runs identically on both engines.
 */
final class ModulePermissionRolesTest extends TestCase
{
    private PDO $db;

    public static function setUpBeforeClass(): void
    {
        monitoring_test_require('module_permission_resolver.php');
    }

    protected function setUp(): void
    {
        if (!in_array('sqlite', PDO::getAvailableDrivers(), true)) {
            $this->markTestSkipped('pdo_sqlite is not enabled.');
        }

        $this->db = new PDO('sqlite::memory:', null, null, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        ]);
        $this->db->exec('CREATE TABLE role (Role_id INTEGER PRIMARY KEY, Role_name TEXT NOT NULL)');
    }

    private function addRole(int $id, string $name): void
    {
        $stmt = $this->db->prepare('INSERT INTO role (Role_id, Role_name) VALUES (:id, :name)');
        $stmt->execute([':id' => $id, ':name' => $name]);
    }

    public function testTheFourBuiltInRolesSurviveAnEmptyRoleTable(): void
    {
        // The built-ins are constants in code, not rows. Losing them because the
        // table is empty would lock every screen for everyone.
        $this->assertSame([1, 2, 3, 4], monitoring_module_permission_select_role_ids($this->db));
    }

    public function testACustomRoleIsAddedToTheBuiltIns(): void
    {
        $this->addRole(1, 'Admin');
        $this->addRole(2, 'Secretary');
        $this->addRole(9, 'Auditor');

        $this->assertSame([1, 2, 3, 4, 9], monitoring_module_permission_select_role_ids($this->db));
        $this->assertSame('role_9', monitoring_module_permission_role_key_map($this->db)[9]);
    }

    public function testRolesAreOrderedNumericallyRatherThanAsText(): void
    {
        $this->addRole(10, 'Tenth');
        $this->addRole(9, 'Ninth');

        // A string sort would put 10 before 9 and make the map order depend on how
        // many roles exist, which the save path iterates over.
        $this->assertSame([1, 2, 3, 4, 9, 10], monitoring_module_permission_select_role_ids($this->db));
    }

    public function testARoleMatchingABuiltInIsNotDuplicated(): void
    {
        $this->addRole(1, 'Admin');
        $this->addRole(4, 'Client');

        $ids = monitoring_module_permission_select_role_ids($this->db);
        $this->assertSame($ids, array_values(array_unique($ids)));
        $this->assertSame([1, 2, 3, 4], $ids);
    }

    public function testTheBuiltInsKeepTheirNamesWhileCustomRolesAreGenerated(): void
    {
        $this->addRole(9, 'Auditor');

        $this->assertSame(
            [1 => 'admin', 2 => 'secretary', 3 => 'accountant', 4 => 'client', 9 => 'role_9'],
            monitoring_module_permission_role_key_map($this->db)
        );
    }

    public function testACustomRoleGetsAClosedSlotInAFreshPermissionMap(): void
    {
        $this->addRole(9, 'Auditor');

        $map = monitoring_module_permission_empty_role_map($this->db);

        // Present, so it can be granted - and false, so it starts with nothing.
        $this->assertArrayHasKey('role_9', $map);
        $this->assertFalse($map['role_9']);
    }

    public function testACustomRoleIsResolvedThroughTheNormalRules(): void
    {
        $this->addRole(9, 'Auditor');

        $reference = [
            'reports' => [
                'admin' => true, 'secretary' => false, 'accountant' => false, 'client' => false, 'role_9' => false,
                'actions' => [
                    'view' => ['admin' => true, 'secretary' => false, 'accountant' => false, 'client' => false, 'role_9' => false],
                ],
            ],
        ];

        $resolved = monitoring_module_permission_normalize(
            ['reports' => ['actions' => ['view' => ['role_9' => true]]]],
            $reference,
            $this->db
        );

        $this->assertTrue($resolved['reports']['actions']['view']['role_9']);
        // And the same rollup the built-ins get.
        $this->assertTrue($resolved['reports']['role_9']);
    }

    public function testARoleIdOfZeroIsIgnored(): void
    {
        $this->addRole(0, 'Broken');

        $this->assertSame([1, 2, 3, 4], monitoring_module_permission_select_role_ids($this->db));
    }
}
