<?php

declare(strict_types=1);

use PHPUnit\Framework\TestCase;

/**
 * The backend half of the authorization decision.
 *
 * The frontend's copy of these rules is already covered by module_permissions.test.js,
 * but the server is the side that actually enforces them - and until this logic was
 * split out of module_permission_store.php it could not be loaded into a test process
 * at all, because that file opens a MySQL connection at file scope.
 *
 * The rules worth pinning are the ones that are not obvious from reading a call site:
 * a module's own flag is *derived* from its actions rather than stored, except for the
 * two modules that opt out; a stored value always beats the role default, including
 * when it is an explicit false; and the tasks module answers to a legacy action key.
 * Each of those is a place where a wrong answer means someone sees a screen they
 * should not, or loses one they should have.
 */
final class ModulePermissionResolverTest extends TestCase
{
    public static function setUpBeforeClass(): void
    {
        monitoring_test_require('module_permission_resolver.php');
    }

    /** The four built-in roles, which is what the resolver falls back to with no connection. */
    private const ROLES = ['admin', 'secretary', 'accountant', 'client'];

    private static function reference(): array
    {
        return [
            'reports' => [
                'admin' => true,
                'secretary' => false,
                'accountant' => false,
                'client' => false,
                'actions' => [
                    'view' => ['admin' => true, 'secretary' => true, 'accountant' => false, 'client' => false],
                    'export' => ['admin' => true, 'secretary' => false, 'accountant' => false, 'client' => false],
                ],
            ],
        ];
    }

    // --- role identity -------------------------------------------------------

    public function testBuiltInRolesMapToTheirNames(): void
    {
        $this->assertSame('admin', monitoring_module_permission_role_key_for_id(1));
        $this->assertSame('secretary', monitoring_module_permission_role_key_for_id(2));
        $this->assertSame('accountant', monitoring_module_permission_role_key_for_id(3));
        $this->assertSame('client', monitoring_module_permission_role_key_for_id(4));
    }

    public function testACustomRoleGetsAGeneratedKey(): void
    {
        // Custom roles come from the role table and have no name in the catalogue.
        $this->assertSame('role_37', monitoring_module_permission_role_key_for_id(37));
    }

    public function testAnInvalidRoleIdHasNoKey(): void
    {
        // Returning a key for role 0 would hand an unauthenticated caller a lookup slot.
        $this->assertNull(monitoring_module_permission_role_key_for_id(0));
        $this->assertNull(monitoring_module_permission_role_key_for_id(-1));
    }

    public function testWithNoConnectionOnlyTheBuiltInRolesExist(): void
    {
        $this->assertSame([1, 2, 3, 4], monitoring_module_permission_select_role_ids(null));
        $this->assertSame(self::ROLES, array_values(monitoring_module_permission_role_key_map(null)));
    }

    public function testTheRoleIdMapIsTheInverseOfTheKeyMap(): void
    {
        $keyMap = monitoring_module_permission_role_key_map(null);
        $idMap = monitoring_module_permission_role_id_map(null);

        $this->assertSame(array_values($keyMap), array_keys($idMap));
        $this->assertSame(array_keys($keyMap), array_values($idMap));
    }

    // --- value coercion ------------------------------------------------------

    /**
     * Grants arrive as MySQL tinyints, JSON booleans and form strings, so the
     * coercion is load-bearing rather than defensive.
     */
    public function testStoredGrantValuesCoerceAcrossEveryShapeTheyArriveIn(): void
    {
        foreach ([true, 1, '1', 'true', 'TRUE', 'yes', 'on', 1.0] as $truthy) {
            $this->assertTrue(
                monitoring_module_permission_normalize_bool($truthy, false),
                'Expected truthy: ' . var_export($truthy, true)
            );
        }

        foreach ([false, 0, '0', 'false', 'no', 'off', 0.0] as $falsy) {
            $this->assertFalse(
                monitoring_module_permission_normalize_bool($falsy, true),
                'Expected falsy: ' . var_export($falsy, true)
            );
        }
    }

    public function testAnUnrecognisedValueFallsBackToTheRoleDefault(): void
    {
        // The default is the role's defaultAccess, so guessing here would silently
        // grant or revoke rather than defer to the catalogue.
        $this->assertTrue(monitoring_module_permission_normalize_bool('maybe', true));
        $this->assertFalse(monitoring_module_permission_normalize_bool('maybe', false));
        $this->assertTrue(monitoring_module_permission_normalize_bool(null, true));
        $this->assertTrue(monitoring_module_permission_normalize_bool('', true));
    }

    // --- permission names ----------------------------------------------------

    public function testPermissionNamesRoundTrip(): void
    {
        $this->assertSame('tasks.edit', monitoring_module_permission_build_name('tasks', 'edit'));
        $this->assertSame('tasks', monitoring_module_permission_build_name('tasks', ''));
        $this->assertSame(['tasks', 'edit'], monitoring_module_permission_parse_name('tasks.edit'));
        $this->assertSame(['tasks', ''], monitoring_module_permission_parse_name('tasks'));
        $this->assertSame(['', ''], monitoring_module_permission_parse_name('   '));
    }

    public function testAnActionKeyContainingADotIsKeptWhole(): void
    {
        // Split on the first dot only: "reports.client.export" is one action on
        // reports, not a module called "reports.client".
        $this->assertSame(['reports', 'client.export'], monitoring_module_permission_parse_name('reports.client.export'));
    }

    // --- the rollup rule -----------------------------------------------------

    public function testAModuleIsOpenWhenAnyOfItsActionsIs(): void
    {
        $resolved = monitoring_module_permission_normalize(
            ['reports' => ['actions' => ['view' => ['secretary' => true], 'export' => ['secretary' => false]]]],
            self::reference(),
            null
        );

        // Secretary is false on the module row in the reference, but holds one
        // action - the module flag is derived, not stored.
        $this->assertTrue($resolved['reports']['secretary']);
    }

    public function testAModuleIsClosedWhenEveryActionIs(): void
    {
        $resolved = monitoring_module_permission_normalize(
            ['reports' => ['admin' => true, 'actions' => ['view' => ['admin' => false], 'export' => ['admin' => false]]]],
            self::reference(),
            null
        );

        // Even with the module row explicitly granted: revoking every action has to
        // close the module, or the sidebar keeps an entry that leads nowhere.
        $this->assertFalse($resolved['reports']['admin']);
    }

    public function testTheCertificateModulesKeepTheirOwnFlagInstead(): void
    {
        $reference = [
            'certificate' => [
                'admin' => true,
                'secretary' => false,
                'accountant' => false,
                'client' => false,
                'actions' => ['view' => ['admin' => false, 'secretary' => false, 'accountant' => false, 'client' => false]],
            ],
        ];

        $resolved = monitoring_module_permission_normalize(
            ['certificate' => ['admin' => true, 'actions' => ['view' => ['admin' => false]]]],
            $reference,
            null
        );

        // certificate and edit-certificate are reachable in their own right, so the
        // rollup must not close them when their actions happen to be off.
        $this->assertTrue(monitoring_module_permission_uses_independent_access('certificate'));
        $this->assertTrue(monitoring_module_permission_uses_independent_access('edit-certificate'));
        $this->assertTrue($resolved['certificate']['admin']);
    }

    public function testAnOrdinaryModuleDoesNotGetIndependentAccess(): void
    {
        $this->assertFalse(monitoring_module_permission_uses_independent_access('reports'));
        $this->assertFalse(monitoring_module_permission_uses_independent_access(''));
    }

    // --- defaults vs stored values -------------------------------------------

    public function testMissingRolesFallBackToTheCatalogueDefault(): void
    {
        $resolved = monitoring_module_permission_normalize([], self::reference(), null);

        $this->assertTrue($resolved['reports']['actions']['view']['admin']);
        $this->assertTrue($resolved['reports']['actions']['view']['secretary']);
        $this->assertFalse($resolved['reports']['actions']['export']['secretary']);
    }

    public function testAnExplicitFalseBeatsATrueDefault(): void
    {
        $resolved = monitoring_module_permission_normalize(
            ['reports' => ['actions' => ['view' => ['admin' => false], 'export' => ['admin' => false]]]],
            self::reference(),
            null
        );

        // A revoke that lost to its own default would be the worst possible bug
        // here: the Permissions UI would look saved and change nothing.
        $this->assertFalse($resolved['reports']['actions']['view']['admin']);
    }

    public function testEveryRoleIsPresentOnEveryModuleAndAction(): void
    {
        $resolved = monitoring_module_permission_normalize([], self::reference(), null);

        foreach (self::ROLES as $roleKey) {
            $this->assertArrayHasKey($roleKey, $resolved['reports']);
            $this->assertArrayHasKey($roleKey, $resolved['reports']['actions']['view']);
        }
    }

    public function testAModuleAbsentFromTheReferenceIsDiscarded(): void
    {
        $resolved = monitoring_module_permission_normalize(
            ['not-a-real-module' => ['admin' => true]],
            self::reference(),
            null
        );

        // The reference is the catalogue. A stored row for a module that no longer
        // exists must not reappear as a grant.
        $this->assertArrayNotHasKey('not-a-real-module', $resolved);
        $this->assertSame(['reports'], array_keys($resolved));
    }

    public function testResultsAreAlwaysStrictBooleans(): void
    {
        $resolved = monitoring_module_permission_normalize(
            ['reports' => ['actions' => ['view' => ['admin' => '1', 'secretary' => 0]]]],
            self::reference(),
            null
        );

        // These are serialised straight to the client, where `=== true` is used.
        $this->assertTrue($resolved['reports']['actions']['view']['admin']);
        $this->assertFalse($resolved['reports']['actions']['view']['secretary']);
    }

    // --- the legacy tasks key ------------------------------------------------

    public function testTasksActionsInheritFromTheLegacyShowActionsRow(): void
    {
        $reference = [
            'tasks' => [
                'admin' => false,
                'secretary' => false,
                'accountant' => false,
                'client' => false,
                'actions' => [
                    'edit' => ['admin' => false, 'secretary' => false, 'accountant' => false, 'client' => false],
                    'delete' => ['admin' => false, 'secretary' => false, 'accountant' => false, 'client' => false],
                ],
            ],
        ];

        $resolved = monitoring_module_permission_normalize(
            ['tasks' => ['actions' => ['show-actions' => ['secretary' => true]]]],
            $reference,
            null
        );

        // Databases migrated from an older version store one show-actions row
        // instead of per-action rows; dropping it would revoke a live grant.
        $this->assertTrue($resolved['tasks']['actions']['edit']['secretary']);
        $this->assertTrue($resolved['tasks']['actions']['delete']['secretary']);
        $this->assertTrue($resolved['tasks']['secretary']);
    }

    public function testTheLegacyFallbackIsScopedToTasksAlone(): void
    {
        $resolved = monitoring_module_permission_normalize(
            ['reports' => ['actions' => ['show-actions' => ['secretary' => true]]]],
            self::reference(),
            null
        );

        // Only the tasks module carries the legacy key. Applying it elsewhere would
        // grant from a row that module never had.
        $this->assertFalse($resolved['reports']['actions']['export']['secretary']);
    }

    public function testAModuleWithNoStoredActionsInheritsItsModuleRow(): void
    {
        $resolved = monitoring_module_permission_normalize(
            ['reports' => ['secretary' => true]],
            self::reference(),
            null
        );

        // Pre-action-level data: the module row is all there is, so it seeds the
        // actions rather than leaving them to defaults that would revoke access.
        $this->assertTrue($resolved['reports']['actions']['view']['secretary']);
        $this->assertTrue($resolved['reports']['actions']['export']['secretary']);
    }

    // --- shape helpers -------------------------------------------------------

    public function testKnownRoleKeysPicksUpCustomRolesFoundInStoredData(): void
    {
        $keys = monitoring_module_permission_known_role_keys(
            ['reports' => ['role_9' => true, 'actions' => ['view' => ['role_12' => false]]]],
            null
        );

        foreach (array_merge(self::ROLES, ['role_9', 'role_12']) as $expected) {
            $this->assertContains($expected, $keys);
        }
        // "actions" is structure, not a role.
        $this->assertNotContains('actions', $keys);
    }

    public function testAnEmptyRoleMapStartsEverybodyClosed(): void
    {
        $this->assertSame(
            ['admin' => false, 'secretary' => false, 'accountant' => false, 'client' => false],
            monitoring_module_permission_empty_role_map(null)
        );
    }

    public function testUserIdsNormaliseToNullWhenAbsent(): void
    {
        $this->assertSame(5, monitoring_module_permission_normalize_user_id(5));
        $this->assertSame(5, monitoring_module_permission_normalize_user_id('5'));
        $this->assertNull(monitoring_module_permission_normalize_user_id(0));
        $this->assertNull(monitoring_module_permission_normalize_user_id(null));
        $this->assertNull(monitoring_module_permission_normalize_user_id(-3));
    }

    public function testNormalizingIsStable(): void
    {
        $once = monitoring_module_permission_normalize(
            ['reports' => ['actions' => ['view' => ['secretary' => true]]]],
            self::reference(),
            null
        );
        // Every save re-normalises the result of a load, so a resolver that drifted
        // on the second pass would move grants on an unrelated save.
        $twice = monitoring_module_permission_normalize($once, self::reference(), null);

        $this->assertSame($once, $twice);
    }
}
