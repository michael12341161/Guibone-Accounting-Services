<?php

declare(strict_types=1);

use PHPUnit\Framework\TestCase;

/**
 * The task boards' data dependencies, pinned.
 *
 * Both task pages load the client list, the user list and the specialization
 * catalogue in a single `Promise.all`. That is fine while all three succeed and
 * bad the moment one does not: a 403 on any of them rejects the whole batch, so
 * the page loses its clients *and* its assignees, not just the one thing it was
 * denied. There is no partial-failure path.
 *
 * `specialization_type_list.php` used to require the admin role or
 * `user-management`. The secretary board has neither - it has `tasks` - so once
 * that board started consulting the catalogue (to stop offering staff whose only
 * specialization has been disabled), the old gate would have blanked the page
 * entirely rather than degrading. The gate now admits `tasks` as well.
 *
 * This test exists because that coupling is invisible from either side: nothing
 * in the endpoint says a task page depends on it, and nothing in the task page
 * says the fetch is load-bearing for unrelated data.
 */
final class TaskPageDataAccessTest extends TestCase
{
    private const API = __DIR__ . '/../../backend/api';

    public function testSpecializationCatalogueAdmitsTheTaskModule(): void
    {
        $source = (string)file_get_contents(self::API . '/specialization_type_list.php');

        $this->assertMatchesRegularExpression(
            '/monitoring_require_role_or_any_module_access\s*\(/',
            $source,
            "specialization_type_list.php no longer uses the multi-module gate.\n"
            . 'Both task boards fetch this endpoint inside the same Promise.all as their '
            . "client and user lists, so denying it does not hide a specialization filter -\n"
            . 'it empties the whole page.'
        );

        $this->assertMatchesRegularExpression(
            "/\['module'\s*=>\s*'tasks'/",
            $source,
            "specialization_type_list.php no longer admits the 'tasks' module.\n"
            . "The secretary task board holds 'tasks' but not 'user-management'. Without this "
            . "entry it cannot read the catalogue,\nand because the fetch shares a Promise.all "
            . 'with the client and user lists, the board loads nothing at all.'
        );

        // The original grant must survive: user management still reads this.
        $this->assertMatchesRegularExpression(
            "/\['module'\s*=>\s*'user-management'/",
            $source,
            "specialization_type_list.php dropped the 'user-management' grant it started with."
        );
    }

    public function testTheCatalogueStillDistinguishesDisabledSpecializations(): void
    {
        // The disabled flag is the entire reason the task boards read this
        // endpoint. If it stops being reported, both boards silently go back to
        // offering staff whose specialization was switched off.
        $source = (string)file_get_contents(self::API . '/specialization_type_list.php');

        $this->assertMatchesRegularExpression(
            '/\$includeDisabled\s*=\s*!empty\(\$_GET\[\'include_disabled\'\]\)/',
            $source,
            'specialization_type_list.php no longer honours ?include_disabled=1.'
        );

        $this->assertMatchesRegularExpression(
            "/'disabled'\s*=>\s*\\\$disabled/",
            $source,
            "specialization_type_list.php no longer reports a per-specialization 'disabled' flag.\n"
            . 'buildActiveSpecializationMaps filters on exactly this field; without it every '
            . 'specialization reads as enabled.'
        );
    }

    /**
     * Documents a real gap rather than asserting it away.
     *
     * `user_list.php` denormalises each user's specialization service names by
     * reading the same settings map that carries the `disabled` flag - and never
     * checks it. So `employee_specialization_service_names` includes services
     * from disabled specializations. That is why the frontend has to
     * cross-reference the catalogue instead of trusting the user row.
     *
     * Filtering it server-side would be the better fix, but that field is also
     * read by the user-management screens, where showing a now-disabled
     * assignment is arguably correct. Left alone deliberately; this test records
     * the reasoning so the next reader does not have to rediscover it.
     */
    public function testUserListStillDenormalisesServiceNamesWithoutTheDisabledFlag(): void
    {
        $source = (string)file_get_contents(self::API . '/user_list.php');

        $this->assertStringContainsString(
            'employee_specialization_service_names',
            $source,
            'user_list.php no longer emits the denormalised service names.'
        );

        $this->assertMatchesRegularExpression(
            '/function buildUserListSpecializationMetadata/',
            $source,
            'user_list.php restructured its specialization metadata builder; re-check whether '
            . 'it now filters disabled specializations, and if so simplify the frontend matcher.'
        );
    }
}
