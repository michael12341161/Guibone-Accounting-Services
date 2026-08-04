import {
  countEnabledPermissions,
  createDefaultPermissions,
  featureUsesIndependentAccess,
  filterNavItemsByAccess,
  getFeatureActionLabel,
  getMessagingTargetActionKey,
  getMessagingTargetRoleKey,
  getModuleLabelByKey,
  getRoleKeyFromId,
  hasFeatureActionAccess,
  hasModuleAccess,
  mergePermissions,
} from "./module_permissions";

// The RBAC catalogue is the single source of truth for what each role may open.
// A silent regression here grants or denies access without any visible symptom,
// so these tests pin the merge rules, the legacy key migrations, and the two
// module/action rollup modes.

const ADMIN = { role_id: 1 };
const SECRETARY = { role_id: 2 };
const ACCOUNTANT = { role_id: 3 };
const CLIENT = { role_id: 4 };

describe("getRoleKeyFromId", () => {
  it("maps the four built-in role ids to their catalogue keys", () => {
    expect(getRoleKeyFromId(1)).toBe("admin");
    expect(getRoleKeyFromId(2)).toBe("secretary");
    expect(getRoleKeyFromId(3)).toBe("accountant");
    expect(getRoleKeyFromId(4)).toBe("client");
  });

  it("synthesises a key for custom roles created in the role table", () => {
    expect(getRoleKeyFromId(9)).toBe("role_9");
  });

  it("rejects ids that cannot identify a role", () => {
    expect(getRoleKeyFromId(0)).toBeNull();
    expect(getRoleKeyFromId(-1)).toBeNull();
    expect(getRoleKeyFromId("abc")).toBeNull();
    expect(getRoleKeyFromId(null)).toBeNull();
    expect(getRoleKeyFromId(undefined)).toBeNull();
  });
});

describe("createDefaultPermissions", () => {
  const defaults = createDefaultPermissions();

  it("emits an entry for every catalogue module", () => {
    expect(defaults).toHaveProperty("dashboard");
    expect(defaults).toHaveProperty("user-management");
    expect(defaults).toHaveProperty("work-update");
    expect(defaults).toHaveProperty("edit-certificate");
  });

  it("gives every role a concrete boolean rather than undefined", () => {
    ["admin", "secretary", "accountant", "client"].forEach((roleKey) => {
      expect(typeof defaults.dashboard[roleKey]).toBe("boolean");
    });
  });

  it("keeps the admin-only modules closed to the other roles", () => {
    expect(defaults.permissions).toMatchObject({
      admin: true,
      secretary: false,
      accountant: false,
      client: false,
    });
  });

  it("nests action grants under modules that define actions", () => {
    expect(defaults["user-management"].actions).toHaveProperty("add-user");
    expect(defaults["user-management"].actions["add-user"].secretary).toBe(false);
    expect(defaults.dashboard.actions).toBeUndefined();
  });
});

describe("mergePermissions", () => {
  it("falls back to the catalogue defaults when nothing is stored", () => {
    expect(mergePermissions(null)).toEqual(createDefaultPermissions());
    expect(mergePermissions(undefined)).toEqual(createDefaultPermissions());
    expect(mergePermissions("not an object")).toEqual(createDefaultPermissions());
  });

  it("lets a stored grant override the default for a module without actions", () => {
    const merged = mergePermissions({ permissions: { secretary: true } });
    expect(merged.permissions.secretary).toBe(true);
    expect(merged.permissions.accountant).toBe(false);
  });

  it("fills gaps with defaults instead of dropping unstored roles", () => {
    const merged = mergePermissions({ permissions: { secretary: true } });
    expect(merged.permissions.admin).toBe(true);
  });

  it("keeps custom role keys found only in the stored payload", () => {
    const merged = mergePermissions({ dashboard: { role_9: true } });
    expect(merged.dashboard.role_9).toBe(true);
    expect(merged.dashboard.admin).toBe(true);
  });

  describe("module/action rollup", () => {
    it("derives module access from the actions for a normal module", () => {
      // Module-level says no, but a single action grant must still open the page,
      // otherwise the nav entry disappears and the granted action is unreachable.
      const merged = mergePermissions({
        "user-management": { secretary: false, actions: { view: { secretary: true } } },
      });

      expect(merged["user-management"].actions.view.secretary).toBe(true);
      expect(merged["user-management"].secretary).toBe(true);
    });

    it("closes the module when no action is granted", () => {
      const merged = mergePermissions({
        "user-management": {
          secretary: true,
          actions: {
            view: { secretary: false },
            edit: { secretary: false },
            "add-user": { secretary: false },
            "account-status": { secretary: false },
          },
        },
      });

      expect(merged["user-management"].secretary).toBe(false);
    });

    it("does NOT roll up for the independent-access modules", () => {
      // Certificate and Edit Certificate gate the page separately from their
      // actions, so an action grant must not imply page access.
      expect(featureUsesIndependentAccess("certificate")).toBe(true);
      expect(featureUsesIndependentAccess("edit-certificate")).toBe(true);
      expect(featureUsesIndependentAccess("tasks")).toBe(false);

      const merged = mergePermissions({
        certificate: { secretary: false, actions: { edit: { secretary: true }, remove: { secretary: true } } },
      });

      expect(merged.certificate.actions.edit.secretary).toBe(true);
      expect(merged.certificate.secretary).toBe(false);
    });
  });

  describe("legacy key migration", () => {
    it("migrates a stored `my-tasks` module onto `work-update`", () => {
      // Older databases expose a top-level `my-tasks` row; the app routes on
      // `work-update`. Without the migration an accountant loses My Tasks.
      const merged = mergePermissions({ "my-tasks": { accountant: true } });

      expect(merged["work-update"].accountant).toBe(true);
      expect(merged["work-update"].actions["check-steps"].accountant).toBe(true);
    });

    // Documents CURRENT behaviour, which is not obviously the intended one: when
    // both rows exist, the legacy `my-tasks` grant overrides an explicit
    // `work-update: false`, so a revoke made in the Permissions UI would not
    // stick. The shipped schema contains no `my-tasks` rows and no backend file
    // writes that key, so this is latent rather than live -- it can only be
    // reached by a database migrated from an older version. Pinned here so that
    // whoever changes the precedence does so deliberately.
    it("lets the legacy `my-tasks` row win over an explicit `work-update` revoke", () => {
      const merged = mergePermissions({
        "my-tasks": { client: true },
        "work-update": { client: false, actions: { "check-steps": { client: false } } },
      });

      expect(merged["work-update"].client).toBe(true);
      expect(merged["work-update"].actions["check-steps"].client).toBe(true);
    });

    it("leaves `work-update` alone when no legacy row is present", () => {
      const merged = mergePermissions({
        "work-update": { client: false, actions: { "check-steps": { client: false } } },
      });

      expect(merged["work-update"].actions["check-steps"].client).toBe(false);
    });

    it("migrates legacy `certificate.actions.edit` onto `edit-certificate`", () => {
      const merged = mergePermissions({
        certificate: { admin: true, actions: { edit: { secretary: true } } },
      });

      expect(merged["edit-certificate"].secretary).toBe(true);
    });

    it("prefers a stored `edit-certificate` over the legacy certificate action", () => {
      const merged = mergePermissions({
        certificate: { actions: { edit: { secretary: true } } },
        "edit-certificate": { secretary: false },
      });

      expect(merged["edit-certificate"].secretary).toBe(false);
    });

    it("maps the retired `show-actions` task key onto every task action", () => {
      const merged = mergePermissions({
        tasks: { actions: { "show-actions": { secretary: true } } },
      });

      expect(merged.tasks.actions["create-task"].secretary).toBe(true);
      expect(merged.tasks.actions["remove-step"].secretary).toBe(true);
    });
  });

  it("builds one messaging action per role", () => {
    const merged = mergePermissions(null);
    expect(merged.messaging.actions).toHaveProperty("contact-admin");
    expect(merged.messaging.actions).toHaveProperty("contact-client");
    // A client may reach staff but not other clients.
    expect(merged.messaging.actions["contact-client"].client).toBe(false);
    expect(merged.messaging.actions["contact-secretary"].client).toBe(true);
  });
});

describe("hasModuleAccess", () => {
  it("always allows an admin", () => {
    expect(hasModuleAccess(ADMIN, "permissions")).toBe(true);
    expect(hasModuleAccess(ADMIN, "settings")).toBe(true);
  });

  it("honours the catalogue defaults for the other roles", () => {
    expect(hasModuleAccess(SECRETARY, "permissions")).toBe(false);
    expect(hasModuleAccess(SECRETARY, "client-management")).toBe(true);
    expect(hasModuleAccess(ACCOUNTANT, "client-management")).toBe(false);
    expect(hasModuleAccess(CLIENT, "dashboard")).toBe(true);
  });

  it("treats a missing module key as unrestricted", () => {
    expect(hasModuleAccess(SECRETARY, "")).toBe(true);
    expect(hasModuleAccess(SECRETARY, null)).toBe(true);
  });

  it("does not gate a user whose role id is unreadable", () => {
    // Layouts render before the session resolves; blocking here would flash a
    // denial on every reload.
    expect(hasModuleAccess({}, "permissions")).toBe(true);
    expect(hasModuleAccess(null, "permissions")).toBe(true);
  });

  it("denies an unknown module that is absent from the catalogue", () => {
    expect(hasModuleAccess(SECRETARY, "no-such-module")).toBe(false);
  });

  it("respects a stored grant passed by the caller", () => {
    expect(hasModuleAccess(SECRETARY, "permissions", { permissions: { secretary: true } })).toBe(true);
  });
});

describe("hasFeatureActionAccess", () => {
  it("always allows an admin", () => {
    expect(hasFeatureActionAccess(ADMIN, "client-management", "edit")).toBe(true);
  });

  it("honours per-action defaults", () => {
    expect(hasFeatureActionAccess(SECRETARY, "client-management", "edit")).toBe(true);
    expect(hasFeatureActionAccess(ACCOUNTANT, "client-management", "edit")).toBe(false);
  });

  it("requires both a feature key and an action key", () => {
    expect(hasFeatureActionAccess(SECRETARY, "client-management", "")).toBe(false);
    expect(hasFeatureActionAccess(SECRETARY, "", "edit")).toBe(false);
  });

  it("falls back to module access when the action is not in the catalogue", () => {
    expect(hasFeatureActionAccess(SECRETARY, "dashboard", "unknown-action")).toBe(true);
    expect(hasFeatureActionAccess(SECRETARY, "permissions", "unknown-action")).toBe(false);
  });

  it("reflects a stored action grant", () => {
    const stored = { "user-management": { actions: { view: { secretary: true } } } };
    expect(hasFeatureActionAccess(SECRETARY, "user-management", "view", stored)).toBe(true);
    expect(hasFeatureActionAccess(SECRETARY, "user-management", "add-user", stored)).toBe(false);
  });
});

describe("filterNavItemsByAccess", () => {
  const navItems = [
    { label: "Dashboard", accessKey: "dashboard" },
    { label: "Permissions", accessKey: "permissions" },
    { label: "Always", },
  ];

  it("removes the entries the role cannot open", () => {
    const visible = filterNavItemsByAccess(SECRETARY, navItems).map((item) => item.label);
    expect(visible).toEqual(["Dashboard", "Always"]);
  });

  it("keeps everything for an admin", () => {
    expect(filterNavItemsByAccess(ADMIN, navItems)).toHaveLength(3);
  });

  it("keeps a blocked parent when a child is still reachable", () => {
    const nested = [
      { label: "Group", accessKey: "permissions", children: [{ label: "Child", accessKey: "dashboard" }] },
    ];
    const visible = filterNavItemsByAccess(SECRETARY, nested);

    expect(visible).toHaveLength(1);
    expect(visible[0].children.map((child) => child.label)).toEqual(["Child"]);
  });

  it("drops a parent once every child is filtered out", () => {
    const nested = [
      { label: "Group", accessKey: "permissions", children: [{ label: "Child", accessKey: "settings" }] },
    ];
    expect(filterNavItemsByAccess(SECRETARY, nested)).toHaveLength(0);
  });

  it("filters on the action when the entry names one", () => {
    const nested = [{ label: "Add User", accessKey: "user-management", actionKey: "add-user" }];
    expect(filterNavItemsByAccess(SECRETARY, nested)).toHaveLength(0);
    expect(filterNavItemsByAccess(ACCOUNTANT, nested)).toHaveLength(1);
  });

  it("tolerates an empty or malformed nav list", () => {
    expect(filterNavItemsByAccess(SECRETARY, null)).toEqual([]);
    expect(filterNavItemsByAccess(SECRETARY, [null, "nope"])).toEqual([]);
  });
});

describe("labels and messaging keys", () => {
  it("uses the catalogue label for a known module", () => {
    expect(getModuleLabelByKey("work-update")).toBe("My tasks");
    expect(getModuleLabelByKey("scheduling")).toBe("Consultation");
  });

  it("humanises an unknown module key", () => {
    expect(getModuleLabelByKey("some-new-module")).toBe("Some New Module");
    expect(getModuleLabelByKey("")).toBe("this page");
  });

  it("labels a known action", () => {
    expect(getFeatureActionLabel("user-management", "add-user")).toBe("Add User");
  });

  it("round-trips a messaging target role key", () => {
    expect(getMessagingTargetActionKey("secretary")).toBe("contact-secretary");
    expect(getMessagingTargetRoleKey("contact-secretary")).toBe("secretary");
    expect(getMessagingTargetActionKey("")).toBe("");
    expect(getMessagingTargetRoleKey("not-a-contact-key")).toBe("");
  });
});

describe("countEnabledPermissions", () => {
  const defaults = createDefaultPermissions();

  it("counts more grants for an admin than for any other role", () => {
    const admin = countEnabledPermissions(defaults, "admin");
    expect(admin).toBeGreaterThan(countEnabledPermissions(defaults, "secretary"));
    expect(countEnabledPermissions(defaults, "secretary")).toBeGreaterThan(
      countEnabledPermissions(defaults, "client")
    );
  });

  it("returns zero for a role with no grants at all", () => {
    expect(countEnabledPermissions(defaults, "role_99")).toBe(0);
    expect(countEnabledPermissions(null, "admin")).toBe(0);
  });
});
