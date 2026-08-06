import {
  TASK_MANAGEMENT_SCOPES,
  canManageTaskWorkloadLimit,
  getPartnerAccountantEmptyStateMessage,
  getPartnerAccountantErrorMessage,
  isTaskArchivedForScope,
  isTaskHiddenFromActiveList,
  resolveTaskManagementScope,
} from "./task_management_helpers";

/**
 * The role differences between the two task-management boards, pinned before
 * the pages are merged.
 *
 * These pages are ~3,030 lines each and now differ on 193. Merging them means
 * moving the other ~2,930 verbatim behind a `scope` prop, and the whole risk of
 * that is a role difference being flattened by accident - which no build error
 * would catch. So each difference gets a test that fails if it disappears, and
 * the one behaviour that is *supposed* to be identical gets a test asserting
 * that it is.
 */

describe("task-management scope table", () => {
  it("defines the same keys for every scope", () => {
    // A key present on one scope and missing on another reads as undefined,
    // which in a className or a message position fails silently rather than
    // loudly - so shape equality is the thing to assert, not just values.
    const shapes = Object.values(TASK_MANAGEMENT_SCOPES).map((scope) =>
      Object.keys(scope).sort().join(",")
    );
    expect(new Set(shapes).size).toBe(1);
  });

  it("differs on exactly the axes that were measured", () => {
    // A new axis has to be added deliberately and tested, not discovered later
    // as a board behaving wrongly for one role.
    const { admin, secretary } = TASK_MANAGEMENT_SCOPES;
    const differing = Object.keys(admin).filter(
      (key) => JSON.stringify(admin[key]) !== JSON.stringify(secretary[key])
    );
    expect(differing.sort()).toEqual([
      "archiveDescription",
      "archiveIncludesAdminArchived",
      "archiveListScope",
      "assignee",
      "autoRefreshScopes",
      "emptySearchMessage",
      "notifyOnTaskCreated",
      "partnerUnavailableMessage",
      "requireAdminRoleForWorkloadLimit",
      "searchPlaceholder",
      "serviceRequiredMessage",
      "showAssignedClientLine",
      "showServiceDuration",
      "workloadLimitDeniedMessage",
    ]);
  });

  it("cannot be mutated at runtime", () => {
    expect(Object.isFrozen(TASK_MANAGEMENT_SCOPES)).toBe(true);
    expect(Object.isFrozen(TASK_MANAGEMENT_SCOPES.admin)).toBe(true);
    expect(Object.isFrozen(TASK_MANAGEMENT_SCOPES.admin.assignee)).toBe(true);
  });

  it("falls back to admin for an unknown scope name", () => {
    expect(resolveTaskManagementScope("secretary")).toBe(TASK_MANAGEMENT_SCOPES.secretary);
    expect(resolveTaskManagementScope("nope")).toBe(TASK_MANAGEMENT_SCOPES.admin);
    expect(resolveTaskManagementScope(undefined)).toBe(TASK_MANAGEMENT_SCOPES.admin);
  });

  it("keeps the secretary bypass on the secretary board only", () => {
    // The load-bearing one: it decides who may be handed a task.
    expect(TASK_MANAGEMENT_SCOPES.admin.assignee.allowSecretaries).toBe(false);
    expect(TASK_MANAGEMENT_SCOPES.secretary.assignee.allowSecretaries).toBe(true);
  });
});

describe("archiving", () => {
  const adminArchived = { description: "Do the thing\n[Archived] 1" };
  const secretaryArchived = { description: "Do the thing\n[SecretaryArchived] 1" };
  const bothArchived = { description: "x\n[Archived] 1\n[SecretaryArchived] 1" };
  const plain = { description: "Do the thing\n[Priority] High" };

  describe("the active board — identical for both roles", () => {
    /**
     * The two pages computed this differently: the admin page tested both tags
     * inside its own `isTaskArchived`, the secretary page tested only its own
     * tag there and dropped admin-archived tasks through a separate
     * `!isAdminArchivedTask(task)` term in the filter. Same answer, two
     * implementations - which is exactly the shape that drifts.
     */
    it("hides a task archived by either role, from both boards", () => {
      expect(isTaskHiddenFromActiveList(adminArchived)).toBe(true);
      expect(isTaskHiddenFromActiveList(secretaryArchived)).toBe(true);
      expect(isTaskHiddenFromActiveList(bothArchived)).toBe(true);
    });

    it("leaves ordinary tasks alone", () => {
      expect(isTaskHiddenFromActiveList(plain)).toBe(false);
      expect(isTaskHiddenFromActiveList({ description: "" })).toBe(false);
      expect(isTaskHiddenFromActiveList({})).toBe(false);
      expect(isTaskHiddenFromActiveList(null)).toBe(false);
    });

    it("only matches a tag on its own line", () => {
      expect(isTaskHiddenFromActiveList({ description: "do not write [Archived] here" })).toBe(false);
    });

    it("handles CRLF descriptions", () => {
      // Descriptions round-trip through a MySQL text column and Windows clients.
      expect(isTaskHiddenFromActiveList({ description: "line\r\n[Archived] 1\r\n" })).toBe(true);
    });
  });

  describe("the archive listing — genuinely different per board", () => {
    const { admin, secretary } = TASK_MANAGEMENT_SCOPES;

    /**
     * This is the trap in this merge. Both pages answered "is it archived?"
     * with one function, and that function is equivalent for the active list
     * but NOT for the archive listing. Sharing a single `isTaskArchived` would
     * either leak secretary archives into a modal captioned "archived from this
     * page", or hide admin archives from the board meant to show them - with
     * nothing failing to say so.
     */
    it("lists tasks archived by either role on the admin board", () => {
      expect(isTaskArchivedForScope(adminArchived, admin)).toBe(true);
      expect(isTaskArchivedForScope(secretaryArchived, admin)).toBe(true);
    });

    it("lists only its own archives on the secretary board", () => {
      expect(isTaskArchivedForScope(secretaryArchived, secretary)).toBe(true);
      expect(isTaskArchivedForScope(adminArchived, secretary)).toBe(false);
    });

    it("differs on exactly one input", () => {
      // Everything except an admin-archived task must agree; if the boards ever
      // diverge further this is the assertion that notices.
      [secretaryArchived, bothArchived, plain, {}].forEach((task) => {
        expect(isTaskArchivedForScope(task, admin)).toBe(isTaskArchivedForScope(task, secretary));
      });
      expect(isTaskArchivedForScope(adminArchived, admin)).not.toBe(
        isTaskArchivedForScope(adminArchived, secretary)
      );
    });

    it("never lists a task the active board still shows", () => {
      // The archive is a subset of what the active list hides, on both boards.
      [adminArchived, secretaryArchived, bothArchived, plain].forEach((task) => {
        Object.values(TASK_MANAGEMENT_SCOPES).forEach((scope) => {
          if (isTaskArchivedForScope(task, scope)) {
            expect(isTaskHiddenFromActiveList(task)).toBe(true);
          }
        });
      });
    });

    it("captions each listing to match what it contains", () => {
      expect(admin.archiveDescription).toContain("this page");
      expect(secretary.archiveDescription).toContain("secretary task management");
    });
  });
});

describe("canManageTaskWorkloadLimit", () => {
  const adminById = { role_id: 1, role: "Something Else" };
  const adminByName = { role_id: 7, role: "  ADMIN " };
  const custom = { role_id: 5, role: "gawgaw" };
  const { admin, secretary } = TASK_MANAGEMENT_SCOPES;

  it("requires the permission on both boards", () => {
    expect(canManageTaskWorkloadLimit(adminById, false, admin)).toBe(false);
    expect(canManageTaskWorkloadLimit(adminById, false, secretary)).toBe(false);
  });

  it("adds a built-in-admin test on the admin board only", () => {
    // ⚠️ Drift, preserved. The same custom role holding tasks:task-limit can
    // edit the same global setting from the secretary board and not from the
    // admin one. See system_analysis.md finding 2.
    expect(canManageTaskWorkloadLimit(custom, true, admin)).toBe(false);
    expect(canManageTaskWorkloadLimit(custom, true, secretary)).toBe(true);
  });

  it("recognises an admin by role id or by role name", () => {
    expect(canManageTaskWorkloadLimit(adminById, true, admin)).toBe(true);
    expect(canManageTaskWorkloadLimit(adminByName, true, admin)).toBe(true);
  });

  it("accepts the camelCase role id the auth payload sometimes carries", () => {
    expect(canManageTaskWorkloadLimit({ roleId: 1 }, true, admin)).toBe(true);
  });

  it("survives a missing user", () => {
    expect(canManageTaskWorkloadLimit(null, true, admin)).toBe(false);
    expect(canManageTaskWorkloadLimit(undefined, true, secretary)).toBe(true);
  });

  it("explains the denial differently on each board", () => {
    expect(admin.workloadLimitDeniedMessage).toBe("Only admins can change this limit.");
    expect(secretary.workloadLimitDeniedMessage).toBe(
      "You need Task Limit permission to update this limit."
    );
  });
});

describe("partner-accountant messages", () => {
  const { admin, secretary } = TASK_MANAGEMENT_SCOPES;

  it("shares one empty state, worded identically on both boards", () => {
    // The admin page inlined this ternary and the secretary page had already
    // extracted it; the strings were the same, so sharing changes nothing.
    expect(getPartnerAccountantEmptyStateMessage(true)).toBe("No partner accountant is available yet.");
    expect(getPartnerAccountantEmptyStateMessage(false)).toBe(
      "No partner accountant matches this task specialization yet."
    );
  });

  it("keeps the two different error wordings", () => {
    expect(getPartnerAccountantErrorMessage(true, admin)).toBe(
      "No accountant partners are available right now."
    );
    expect(getPartnerAccountantErrorMessage(false, admin)).toBe(
      "No accountant partners are available right now."
    );
    // The secretary board reuses its empty state, so its error varies.
    expect(getPartnerAccountantErrorMessage(true, secretary)).toBe(
      "No partner accountant is available yet."
    );
    expect(getPartnerAccountantErrorMessage(false, secretary)).toBe(
      "No partner accountant matches this task specialization yet."
    );
  });
});

describe("features that landed on one board only", () => {
  const { admin, secretary } = TASK_MANAGEMENT_SCOPES;

  /**
   * ⚠️ Each of these is drift, not design: an improvement applied to one copy
   * and never the other. They are pinned so the merge does not silently hand
   * either board something it has never had - and so that granting one is a
   * visible, deliberate edit.
   */
  it("keeps the service-duration badge on the admin board", () => {
    expect(admin.showServiceDuration).toBe(true);
    expect(secretary.showServiceDuration).toBe(false);
  });

  it("keeps the assigned-client line on the secretary board", () => {
    expect(secretary.showAssignedClientLine).toBe(true);
    expect(admin.showAssignedClientLine).toBe(false);
  });

  it("keeps the immediate notification refresh on the secretary board", () => {
    // Not a lost notification either way - task_create.php writes the rows, and
    // this only decides whether the bell updates now or on the next poll.
    expect(secretary.notifyOnTaskCreated).toBe(true);
    expect(admin.notifyOnTaskCreated).toBe(false);
  });

  it("keeps the scoped auto-refresh on the secretary board", () => {
    expect(secretary.autoRefreshScopes).toEqual(["tasks"]);
    expect(admin.autoRefreshScopes).toBeUndefined();
  });
});
