import { findMatchingNavItem, isNavPathActive, normalizePath, resolveNavKey } from "./layout_utils";

/**
 * Regression cover for "the sidebar keeps highlighting the page I just left".
 *
 * React Router commits a navigation inside `startTransition` and every page is
 * `React.lazy`. A route whose chunk is not cached yet suspends, and React
 * answers a suspended transition by holding the previous tree on screen - so
 * `useLocation()` still returns the old path for the length of the download.
 * The sidebar read its highlight straight off that location, so the item for
 * the previous page stayed lit for about a second after every first visit.
 *
 * The shell now remembers the clicked destination (`pendingNav`) and hands it
 * to the sidebar as `activePath`. `isNavPathActive` is what the sidebar
 * highlights with, replacing `NavLink`'s own `isActive` - which can only ever
 * answer for the location React has committed.
 */

describe("isNavPathActive matches what NavLink would have said", () => {
  it("marks the exact destination active", () => {
    expect(isNavPathActive("/admin/tasks", "/admin/tasks")).toBe(true);
  });

  it("marks a parent active for a nested page", () => {
    expect(isNavPathActive("/admin/tasks/42", "/admin/tasks")).toBe(true);
  });

  it("does not mark a parent active when the item is exact", () => {
    expect(isNavPathActive("/admin/tasks/42", "/admin/tasks", { end: true })).toBe(false);
    expect(isNavPathActive("/admin/tasks", "/admin/tasks", { end: true })).toBe(true);
  });

  it("stops at a segment boundary rather than a bare prefix", () => {
    // "/admin/task-limit" must not light up "/admin/task".
    expect(isNavPathActive("/admin/task-limit", "/admin/task")).toBe(false);
    expect(isNavPathActive("/admin/tasks", "/admin/task")).toBe(false);
  });

  it("ignores a trailing slash on either side", () => {
    expect(isNavPathActive("/admin/tasks/", "/admin/tasks")).toBe(true);
    expect(isNavPathActive("/admin/tasks", "/admin/tasks/")).toBe(true);
  });

  it("compares case-insensitively, as NavLink does by default", () => {
    expect(isNavPathActive("/Admin/Tasks", "/admin/tasks")).toBe(true);
  });

  it("treats the root as a parent of everything unless it is exact", () => {
    expect(isNavPathActive("/admin/tasks", "/")).toBe(true);
    expect(isNavPathActive("/admin/tasks", "/", { end: true })).toBe(false);
    expect(isNavPathActive("/", "/", { end: true })).toBe(true);
  });

  it("matches nothing when either side is missing", () => {
    // A group parent carries no `to`. Normalizing "" yields "/", which is a
    // parent of every route, so an unguarded version lights up everywhere.
    expect(isNavPathActive("/admin", "")).toBe(false);
    expect(isNavPathActive("/admin", null)).toBe(false);
    expect(isNavPathActive("/admin", undefined)).toBe(false);
    expect(isNavPathActive("/admin", "   ")).toBe(false);
    expect(isNavPathActive("", "/admin")).toBe(false);
    expect(isNavPathActive(undefined, undefined)).toBe(false);
  });
});

describe("the highlight follows the clicked destination, not the committed one", () => {
  const navItems = [
    { key: "dashboard", label: "Dashboard", to: "/admin" },
    { key: "tasks", label: "Task Management", to: "/admin/tasks" },
    {
      key: "records",
      label: "Records",
      to: "/admin/records",
      children: [
        { key: "clients", label: "Clients", to: "/admin/records/clients" },
        { key: "history", label: "History", to: "/admin/records/history" },
      ],
    },
  ];

  // What the sidebar highlights with: the pending destination while a
  // navigation is in flight, otherwise the router's committed location.
  const activePathFor = (committedPath, pendingNav) =>
    pendingNav?.toPath || normalizePath(committedPath);

  // Only leaf items carry the active highlight. A group parent renders as a
  // button and uses the expanded-group styling instead, so it is left out here
  // exactly as the component leaves it out.
  const litItemKeys = (activePath) =>
    navItems
      .flatMap((item) => (item.children?.length ? item.children : [item]))
      .filter((item) =>
        isNavPathActive(activePath, item.to, {
          end: Boolean(item?.end || item?.exact || item?.key === "dashboard"),
        })
      )
      .map((item) => item.key);

  it("lights the destination while the route is still suspended", () => {
    // The reader clicked Task Management; React has not committed yet, so the
    // router still reports the dashboard.
    const activePath = activePathFor("/admin", { toPath: "/admin/tasks", fromPath: "/admin" });

    expect(activePath).toBe("/admin/tasks");
    expect(litItemKeys(activePath)).toEqual(["tasks"]);
    expect(litItemKeys(activePath)).not.toContain("dashboard");
  });

  it("lights the same item once the route commits", () => {
    // pendingNav is cleared by then, so the answer must not change.
    expect(litItemKeys(activePathFor("/admin/tasks", null))).toEqual(["tasks"]);
  });

  it("lights the dashboard when nothing is pending", () => {
    expect(litItemKeys(activePathFor("/admin", null))).toEqual(["dashboard"]);
  });

  it("opens the destination's group before the route commits", () => {
    // The group a pending child belongs to has to expand at click time too,
    // or the highlighted child is hidden inside a collapsed group.
    const activePath = activePathFor("/admin", {
      toPath: "/admin/records/history",
      fromPath: "/admin",
    });

    expect(findMatchingNavItem(activePath, navItems)?.key).toBe("history");
    expect(resolveNavKey(activePath, navItems, "/admin")).toBe("history");
  });

  it("falls back to the router for a navigation the shell did not start", () => {
    // Browser Back has no click to read a destination from.
    expect(activePathFor("/admin/records/clients", null)).toBe("/admin/records/clients");
    expect(litItemKeys("/admin/records/clients")).toEqual(["clients"]);
  });

  it("lights exactly one leaf item for every destination in the menu", () => {
    navItems
      .flatMap((item) => (item.children?.length ? item.children : [item]))
      .forEach((item) => {
        expect(litItemKeys(activePathFor("/somewhere/else", { toPath: item.to }))).toEqual([item.key]);
      });
  });
});

describe("pendingNav is released as soon as the router catches up", () => {
  // Mirrors the effect in dashboard_shell.jsx: the pending destination is held
  // only while the location is still the one navigated away from.
  const shouldRelease = (committedPath, pendingNav) =>
    Boolean(pendingNav) && normalizePath(committedPath) !== pendingNav.fromPath;

  const pending = { toPath: "/admin/tasks", fromPath: "/admin" };

  it("holds while the location is still the page being left", () => {
    expect(shouldRelease("/admin", pending)).toBe(false);
  });

  it("releases when the destination commits", () => {
    expect(shouldRelease("/admin/tasks", pending)).toBe(true);
  });

  it("releases when the route redirects somewhere else entirely", () => {
    // Landing anywhere new means React committed; the router is authoritative
    // again even though the click pointed elsewhere.
    expect(shouldRelease("/admin/reports/overview", pending)).toBe(true);
  });

  it("ignores a trailing slash when deciding to release", () => {
    expect(shouldRelease("/admin/", pending)).toBe(false);
  });

  it("has nothing to release when no navigation is pending", () => {
    expect(shouldRelease("/admin", null)).toBe(false);
  });

  it("survives a second click while the first chunk is still downloading", () => {
    // `fromPath` is the committed location, so redirecting the pending
    // highlight mid-flight still waits on the location the router is actually
    // sitting on - not on the destination that never arrived.
    const redirected = { toPath: "/admin/reports", fromPath: "/admin" };

    expect(shouldRelease("/admin", redirected)).toBe(false);
    expect(shouldRelease("/admin/reports", redirected)).toBe(true);
  });
});
