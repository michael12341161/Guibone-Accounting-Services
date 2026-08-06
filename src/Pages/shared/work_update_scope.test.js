import {
  WORK_UPDATE_SCOPES,
  countWorkUpdateStatuses,
  matchesWorkUpdateStatusFilter,
  isWorkUpdateTaskArchived,
} from "./work_update_helpers";

/**
 * The role differences between the three work-update views, pinned before the
 * pages are merged.
 *
 * These pages are ~1,780 lines each and differ on 118. Merging them means moving
 * the other ~1,590 lines verbatim behind a `scope` prop - and the whole risk of
 * that is a role difference being flattened by accident, which no build error
 * would catch. So each difference gets a test that fails if it disappears, and
 * the two behaviours that are *supposed* to be identical get a test asserting
 * they are.
 */

describe("work-update scope table", () => {
  it("gives each view its own step role", () => {
    // The load-bearing difference: this decides which steps a user may complete.
    expect(WORK_UPDATE_SCOPES.admin.stepRole).toBe("owner");
    expect(WORK_UPDATE_SCOPES.secretary.stepRole).toBe("secretary");
  });

  it("offers the in-progress bucket to the admin board alone", () => {
    expect(WORK_UPDATE_SCOPES.admin.includeInProgress).toBe(true);
    expect(WORK_UPDATE_SCOPES.secretary.includeInProgress).toBe(false);
  });

  it("gives the secretary board a palette of its own", () => {
    // There was an `accent: "indigo" | "amber"` key here. It was dead config -
    // nothing ever read it - and folding in the accountant board proved why it
    // could not survive: that board's palette is byte-identical to the admin
    // board's, so a "distinct accents" rule would have failed on two screens
    // that were always meant to look the same. The real distinction is between
    // the secretary board and the other two, and it lives in the classes.
    const { admin, secretary, accountant } = WORK_UPDATE_SCOPES;
    expect(secretary.cardBorder).not.toBe(admin.cardBorder);
    expect(secretary.countBadge).not.toBe(admin.countBadge);
    expect(accountant.cardBorder).toBe(admin.cardBorder);
    expect(accountant.countBadge).toBe(admin.countBadge);
  });

  it("narrows the accountant board's request and no one else's", () => {
    // The correctness cliff in this fold. Without view=my_tasks an accountant
    // sees every task in the system, and it reads as "more rows than expected"
    // rather than as an error.
    expect(WORK_UPDATE_SCOPES.accountant.listRequestConfig).toEqual({
      monitoringChangeResources: ["tasks"],
      params: { view: "my_tasks" },
    });
    // undefined, so `api.get(url, undefined)` is the request these two boards
    // always issued.
    expect(WORK_UPDATE_SCOPES.admin.listRequestConfig).toBeUndefined();
    expect(WORK_UPDATE_SCOPES.secretary.listRequestConfig).toBeUndefined();
  });

  it("gives each board its own step role", () => {
    const roles = Object.values(WORK_UPDATE_SCOPES).map((scope) => scope.stepRole);
    expect(roles).toEqual(["owner", "secretary", "accountant"]);
    expect(new Set(roles).size).toBe(roles.length);
  });

  it("defines the same keys for every scope", () => {
    // A key present on one scope and missing on another renders as undefined,
    // which in a className position silently drops the styling rather than
    // failing - so shape equality is the thing to assert, not just values.
    const shapes = Object.values(WORK_UPDATE_SCOPES).map((scope) => Object.keys(scope).sort().join(","));
    expect(new Set(shapes).size).toBe(1);
  });

  it("differs on exactly the axes that were measured", () => {
    // If a new axis appears it has to be added deliberately and tested - not
    // discovered later as a page rendering wrongly for one role.
    const { admin, secretary } = WORK_UPDATE_SCOPES;
    const differing = Object.keys(admin).filter((key) => admin[key] !== secretary[key]);
    expect(differing.sort()).toEqual([
      "assignedLabel",
      "cardBorder",
      "countBadge",
      "includeInProgress",
      "panelBorder",
      "panelEyebrow",
      "panelHint",
      "panelTitle",
      "remarkLabel",
      "stepRole",
      "stepsBadge",
    ]);
  });

  it("differs from the accountant board on only role and request", () => {
    // The accountant board is the admin board with a different step role, a
    // different word, and its own narrowed request. Stating that here is what
    // makes the fold reviewable: anything else drifting apart shows up as a
    // new entry in this list.
    const { admin, accountant } = WORK_UPDATE_SCOPES;
    const differing = Object.keys(admin).filter((key) => admin[key] !== accountant[key]);
    expect(differing.sort()).toEqual([
      "assignedLabel",
      "listRequestConfig",
      "remarkLabel",
      "stepRole",
    ]);
  });

  it("keeps the admin page\u2019s own wording inconsistency visible", () => {
    // The admin card says "owner-assigned steps" in one place and
    // "admin-assigned steps" in another. Both are live UI text, so the merge
    // preserves them rather than silently picking one.
    expect(WORK_UPDATE_SCOPES.admin.assignedLabel).toBe("owner");
    expect(WORK_UPDATE_SCOPES.admin.remarkLabel).toBe("admin");
    // The secretary page is self-consistent.
    expect(WORK_UPDATE_SCOPES.secretary.assignedLabel).toBe("secretary");
    expect(WORK_UPDATE_SCOPES.secretary.remarkLabel).toBe("secretary");
  });

  it("cannot be mutated at runtime", () => {
    expect(Object.isFrozen(WORK_UPDATE_SCOPES)).toBe(true);
    expect(Object.isFrozen(WORK_UPDATE_SCOPES.admin)).toBe(true);
  });
});

describe("countWorkUpdateStatuses", () => {
  const tasks = [
    { status: "pending" },
    { status: "In Progress" },
    { status: "declined" },
    { status: "declined" },
    { status: "" },
    {},
  ];

  it("counts in-progress separately for the admin board", () => {
    expect(countWorkUpdateStatuses(tasks, WORK_UPDATE_SCOPES.admin)).toEqual({
      total: 6,
      pending: 3,
      declined: 2,
      progress: 1,
    });
  });

  it("folds in-progress into pending everywhere else", () => {
    // Not a missing feature: the secretary board has no in-progress tile, so the
    // task has to land somewhere, and pending is where it already landed.
    expect(countWorkUpdateStatuses(tasks, WORK_UPDATE_SCOPES.secretary)).toEqual({
      total: 6,
      pending: 4,
      declined: 2,
    });
  });

  it("never reports a progress bucket the view does not render", () => {
    const counts = countWorkUpdateStatuses(tasks, WORK_UPDATE_SCOPES.secretary);
    expect("progress" in counts).toBe(false);
  });

  it("agrees on the total regardless of scope", () => {
    const admin = countWorkUpdateStatuses(tasks, WORK_UPDATE_SCOPES.admin);
    const secretary = countWorkUpdateStatuses(tasks, WORK_UPDATE_SCOPES.secretary);
    expect(admin.total).toBe(secretary.total);
    expect(admin.pending + admin.progress).toBe(secretary.pending);
  });

  it("treats a missing or blank status as pending", () => {
    expect(countWorkUpdateStatuses([{}, { status: "" }, { status: null }])).toEqual({
      total: 3,
      pending: 3,
      declined: 0,
    });
  });

  it("survives a non-array", () => {
    // The list is null on first paint, before the fetch resolves.
    expect(countWorkUpdateStatuses(null)).toEqual({ total: 0, pending: 0, declined: 0 });
    expect(countWorkUpdateStatuses(undefined).total).toBe(0);
  });
});

describe("matchesWorkUpdateStatusFilter", () => {
  it("passes everything through on 'all'", () => {
    expect(matchesWorkUpdateStatusFilter("declined", "all")).toBe(true);
    expect(matchesWorkUpdateStatusFilter("", "all")).toBe(true);
  });

  it.each([
    ["declined", "declined", true],
    ["incomplete", "declined", false],
    ["incomplete", "incomplete", true],
    ["declined", "incomplete", false],
  ])("matches %s against filter %s", (status, filter, expected) => {
    expect(matchesWorkUpdateStatusFilter(status, filter)).toBe(expected);
  });

  it("counts pending, blank and legacy values as 'not started'", () => {
    // Tasks predating the status column carry no status at all.
    expect(matchesWorkUpdateStatusFilter("pending", "not started")).toBe(true);
    expect(matchesWorkUpdateStatusFilter("not started", "not started")).toBe(true);
    expect(matchesWorkUpdateStatusFilter("", "not started")).toBe(true);
    expect(matchesWorkUpdateStatusFilter(null, "not started")).toBe(true);
    expect(matchesWorkUpdateStatusFilter("declined", "not started")).toBe(false);
  });

  it("honours the in-progress filter only where the option is rendered", () => {
    expect(
      matchesWorkUpdateStatusFilter("in progress", "in progress", WORK_UPDATE_SCOPES.admin)
    ).toBe(true);
    // The secretary board never renders this option; if it somehow arrived, it
    // must not silently behave like "all" and show declined tasks too.
    expect(
      matchesWorkUpdateStatusFilter("in progress", "in progress", WORK_UPDATE_SCOPES.secretary)
    ).toBe(false);
  });

  it("is case-insensitive on both sides", () => {
    expect(matchesWorkUpdateStatusFilter("DECLINED", "Declined")).toBe(true);
    expect(matchesWorkUpdateStatusFilter("In Progress", "IN PROGRESS", WORK_UPDATE_SCOPES.admin)).toBe(true);
  });

  it("shows everything for a filter it does not recognise", () => {
    // Failing open matches what both pages already do. Failing closed would
    // empty the board with no explanation.
    expect(matchesWorkUpdateStatusFilter("declined", "something-else")).toBe(true);
  });
});

describe("isWorkUpdateTaskArchived", () => {
  const archivedByAdmin = { description: "Do the thing\n[Archived] 1" };
  const archivedBySecretary = { description: "Do the thing\n[SecretaryArchived] 1" };
  const notArchived = { description: "Do the thing\n[Priority] High" };

  it("hides a task archived by either role, from either board", () => {
    // The two pages reach this by different routes today - admin tests both tags
    // inline, secretary tests one tag plus a separate admin-archived id set.
    // Same answer, which is the property that must survive the merge.
    expect(isWorkUpdateTaskArchived(archivedByAdmin)).toBe(true);
    expect(isWorkUpdateTaskArchived(archivedBySecretary)).toBe(true);
  });

  it("leaves ordinary tasks alone", () => {
    expect(isWorkUpdateTaskArchived(notArchived)).toBe(false);
    expect(isWorkUpdateTaskArchived({ description: "" })).toBe(false);
    expect(isWorkUpdateTaskArchived({})).toBe(false);
    expect(isWorkUpdateTaskArchived(null)).toBe(false);
  });

  it("only matches a tag on its own line", () => {
    // The tag is a marker line, not prose. A task whose description merely
    // mentions it must stay visible.
    expect(isWorkUpdateTaskArchived({ description: "please do not use [Archived] here" })).toBe(false);
  });

  it("accepts the tag forms the writers actually emit", () => {
    expect(isWorkUpdateTaskArchived({ description: "[Archived]" })).toBe(true);
    expect(isWorkUpdateTaskArchived({ description: "[Archived] true" })).toBe(true);
    expect(isWorkUpdateTaskArchived({ description: "[archived] yes" })).toBe(true);
    expect(isWorkUpdateTaskArchived({ description: "  [SecretaryArchived]  " })).toBe(true);
  });

  it("handles CRLF descriptions", () => {
    // Descriptions round-trip through a MySQL text column and Windows clients.
    expect(isWorkUpdateTaskArchived({ description: "line\r\n[Archived] 1\r\n" })).toBe(true);
  });
});
