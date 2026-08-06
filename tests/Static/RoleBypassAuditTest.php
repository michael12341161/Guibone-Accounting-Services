<?php

declare(strict_types=1);

use PHPUnit\Framework\TestCase;

/**
 * Where the permission matrix can and cannot deny access.
 *
 * Twenty-one endpoints authorise with `role OR module access`:
 *
 *     monitoring_user_has_any_role($user, $allowedRoleIds)
 *         || monitoring_user_has_any_module_access($conn, $user, $moduleChecks)
 *
 * The consequence is easy to miss when reading either half on its own. If a
 * role is named in `$allowedRoleIds`, the module check is never reached for it,
 * so **turning that module off in the permissions UI denies that role nothing
 * on that endpoint**. The switch still moves, the buttons still disappear, and
 * the data is still served.
 *
 * That is the system's access model rather than a hole - role grants baseline
 * access, module permissions refine the UI - and two things make it safe:
 *
 *   1. The permissive endpoints scope rows by identity, not by permission. A
 *      client asking `task_list.php` for everything still receives only their
 *      own rows, because the query forces `Client_ID` to the session's client.
 *   2. The module path is live and load-bearing for **custom roles**. Any role
 *      outside the four built-ins - the database has one, `gawgaw` at id 5 - is
 *      absent from every `$allowedRoleIds` list, so the matrix is its *only*
 *      control. Widening a role list therefore does not just relax a built-in
 *      role, it changes what the matrix governs at all.
 *
 * These tests pin the audit so the shape stays deliberate. They are not asserting
 * that the current lists are the right ones; they are asserting that changing
 * one is a visible act rather than a side effect.
 */
final class RoleBypassAuditTest extends TestCase
{
    private const API = __DIR__ . '/../../backend/api';

    /**
     * Endpoints whose role list covers **every** built-in role, making the
     * module check unreachable for all of them.
     *
     * Both are read paths that scope rows by identity, which is what makes the
     * coarse gate acceptable. A new entry here is a genuine finding: it means a
     * resource stopped being deniable through the matrix for anyone built in.
     */
    private const ROLE_LISTS_COVERING_EVERY_BUILT_IN_ROLE = [
        'task_list.php',
        'system_changes.php',
    ];

    /**
     * @return array<string, array{roles: string[], line: int}[]>
     */
    private function collectGates(): array
    {
        $gates = [];
        $files = glob(self::API . '/*.php') ?: [];

        foreach ($files as $path) {
            $name = basename($path);
            if ($name === 'auth.php') {
                // Declares the helper rather than calling it.
                continue;
            }

            $source = (string)file_get_contents($path);
            $pattern = '/monitoring_(?:user_has|require)_role_or_any_module_access\s*\((.{0,700}?)\)\s*[;){]/s';
            if (!preg_match_all($pattern, $source, $matches, PREG_OFFSET_CAPTURE)) {
                continue;
            }

            foreach ($matches[1] as $index => $capture) {
                $args = $capture[0];
                if (!preg_match_all('/MONITORING_ROLE_([A-Z]+)/', $args, $roleMatches)) {
                    continue;
                }

                $roles = array_values(array_unique(array_map('strtolower', $roleMatches[1])));
                $offset = $matches[0][$index][1];
                $gates[$name][] = [
                    'roles' => $roles,
                    'line' => substr_count(substr($source, 0, $offset), "\n") + 1,
                ];
            }
        }

        return $gates;
    }

    public function testTheAuditStillFindsTheGates(): void
    {
        // A parser that silently matches nothing would make every other
        // assertion here vacuously true.
        $gates = $this->collectGates();
        $callSites = array_sum(array_map('count', $gates));

        $this->assertGreaterThanOrEqual(
            20,
            $callSites,
            "The role-or-module gate audit found only {$callSites} call sites.\n"
            . 'Either the gates were refactored or this test stopped parsing them; '
            . 'until that is resolved the rest of this file proves nothing.'
        );
    }

    public function testOnlyKnownEndpointsBypassTheMatrixForEveryBuiltInRole(): void
    {
        $builtIn = ['admin', 'secretary', 'accountant', 'client'];
        $found = [];

        foreach ($this->collectGates() as $file => $sites) {
            foreach ($sites as $site) {
                if (count(array_intersect($builtIn, $site['roles'])) === count($builtIn)) {
                    $found[$file] = true;
                }
            }
        }

        $found = array_keys($found);
        sort($found);
        $expected = self::ROLE_LISTS_COVERING_EVERY_BUILT_IN_ROLE;
        sort($expected);

        $this->assertSame(
            $expected,
            $found,
            "An endpoint's role list now covers every built-in role.\n"
            . "That makes its module check unreachable for all of them: the permissions UI\n"
            . "can no longer deny any built-in role this resource, whatever the matrix shows.\n"
            . 'Acceptable only where rows are scoped by identity - confirm that, then add the '
            . 'file to ROLE_LISTS_COVERING_EVERY_BUILT_IN_ROLE.'
        );
    }

    public function testThePermissiveTaskReadScopesRowsByIdentity(): void
    {
        // The reason task_list.php can afford to admit every built-in role: a
        // client's request is narrowed to their own records before the query
        // runs, so the coarse gate never decides what data comes back.
        $source = (string)file_get_contents(self::API . '/task_list.php');

        $this->assertMatchesRegularExpression(
            '/\$roleId\s*===\s*MONITORING_ROLE_CLIENT/',
            $source,
            "task_list.php no longer special-cases the client role.\n"
            . 'Its authorization gate admits every built-in role, so this row scoping is '
            . "the only thing keeping one client's tasks away from another."
        );

        $this->assertMatchesRegularExpression(
            '/\$clientId\s*=\s*\(int\)\(\$sessionUser\[[\'"]client_id[\'"]\]/',
            $source,
            "task_list.php stopped forcing the client id from the session.\n"
            . 'Taking it from the request instead would let any authenticated client read '
            . "another client's tasks, because the role gate admits them all."
        );
    }

    public function testUserListStillAuthorisesSecretariesByRole(): void
    {
        // Pinned because the frontend implies otherwise. The user-management
        // `view` action hides the row button but withholds no data: every
        // secretary passes this gate on role alone. Recorded so the mismatch
        // between the matrix and the endpoint is visible from the backend side
        // too - see the matching test in user_management.test.jsx.
        $source = (string)file_get_contents(self::API . '/user_list.php');

        $this->assertMatchesRegularExpression(
            '/\[MONITORING_ROLE_ADMIN,\s*MONITORING_ROLE_SECRETARY\],\s*\[\s*[\'"]user-management[\'"]/s',
            $source,
            "user_list.php's gate changed.\n"
            . 'If MONITORING_ROLE_SECRETARY was removed, the user-management "view" permission '
            . "became a real boundary for secretaries - which is a product decision worth making\n"
            . 'deliberately, and worth updating user_management.test.jsx to match.'
        );
    }

    public function testNoGateNamesACustomRoleId(): void
    {
        // The matrix is the only control a custom role has. A numeric role id
        // spliced into an allow-list would carve out an exception invisible to
        // the permissions UI, which knows roles by key and not by literal.
        foreach ($this->collectGates() as $file => $sites) {
            foreach ($sites as $site) {
                foreach ($site['roles'] as $role) {
                    $this->assertContains(
                        $role,
                        ['admin', 'secretary', 'accountant', 'client'],
                        "{$file}:{$site['line']} names an unexpected role constant in its allow-list."
                    );
                }
            }
        }
    }
}
