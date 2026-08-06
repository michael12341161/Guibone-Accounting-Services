import {
  MODULE_ACCESS_VIEW,
  hasModuleAccess,
  mergePermissions,
  resolveModuleAccessView,
} from "./module_permissions";

/**
 * Regression cover for the "Access restricted flashes on the client dashboard
 * right after login" bug.
 *
 * ModulePermissionsContext seeds itself from a localStorage cache written by an
 * earlier session, and refreshes silently (isLoading stays false) when a cache
 * is present. The gate could not tell that copy apart from a server answer, so
 * a cache that disagreed with the server rendered the full "Access restricted"
 * screen until the refresh landed and the page swapped itself back.
 */

// The states the gate is in once a session exists and nothing has failed.
const signedIn = {
  isAuthReady: true,
  hasResolvedUser: true,
  hasUser: true,
  hasPermissions: true,
  isPermissionsLoading: false,
  isPermissionsConfirmed: true,
  hasError: false,
  hasAccess: true,
};

const view = (overrides = {}) => resolveModuleAccessView({ ...signedIn, ...overrides });

describe("a denial is never rendered from unconfirmed permissions", () => {
  it("waits instead of denying while the cached copy is all the gate has", () => {
    // The reported bug: cache says no, server has not answered yet.
    expect(view({ hasAccess: false, isPermissionsConfirmed: false })).toBe(MODULE_ACCESS_VIEW.LOADING);
  });

  it("denies once the server has confirmed the answer", () => {
    expect(view({ hasAccess: false })).toBe(MODULE_ACCESS_VIEW.DENIED);
  });

  it("waits while the session itself is still being restored", () => {
    // isAuthReady false means the user's role may still change under us.
    expect(view({ hasAccess: false, isAuthReady: false, isPermissionsConfirmed: false })).toBe(
      MODULE_ACCESS_VIEW.LOADING
    );
  });

  it("offers a retry rather than a denial when the refresh failed", () => {
    // Denying on a stale cache the server could not confirm is a dead end;
    // "Unable to load permissions" at least gives the user something to press.
    expect(view({ hasAccess: false, isPermissionsConfirmed: false, hasError: true })).toBe(
      MODULE_ACCESS_VIEW.ERROR
    );
  });

  it("keeps denying after a later refresh fails, since the answer was confirmed", () => {
    expect(view({ hasAccess: false, hasError: true })).toBe(MODULE_ACCESS_VIEW.DENIED);
  });
});

describe("access is still granted without waiting", () => {
  it("grants on the cached copy so an allowed page paints with no spinner", () => {
    expect(view({ isPermissionsConfirmed: false })).toBe(MODULE_ACCESS_VIEW.GRANTED);
  });

  it("grants on the cached copy even before the session is restored", () => {
    expect(view({ isAuthReady: false, isPermissionsConfirmed: false })).toBe(MODULE_ACCESS_VIEW.GRANTED);
  });

  it("grants once confirmed", () => {
    expect(view()).toBe(MODULE_ACCESS_VIEW.GRANTED);
  });
});

describe("the states that existed before the fix still behave the same", () => {
  it("waits when nothing at all is known yet", () => {
    expect(
      view({
        isAuthReady: false,
        hasResolvedUser: false,
        hasUser: false,
        hasPermissions: false,
        isPermissionsConfirmed: false,
        hasAccess: false,
      })
    ).toBe(MODULE_ACCESS_VIEW.LOADING);
  });

  it("waits when a user is on file but no permissions have arrived", () => {
    expect(view({ hasPermissions: false, isPermissionsConfirmed: false, hasAccess: false })).toBe(
      MODULE_ACCESS_VIEW.LOADING
    );
  });

  it("sends a signed-out visitor to the login page", () => {
    expect(
      view({
        hasResolvedUser: false,
        hasUser: false,
        hasPermissions: false,
        isPermissionsConfirmed: false,
        hasAccess: false,
      })
    ).toBe(MODULE_ACCESS_VIEW.LOGIN);
  });

  it("prefers the login redirect over a stale grant for a signed-out visitor", () => {
    // hasModuleAccess fails open on an unknown role, so hasAccess can be true
    // here; the redirect must still win.
    expect(
      view({
        hasResolvedUser: false,
        hasUser: false,
        hasPermissions: false,
        isPermissionsConfirmed: false,
        hasAccess: true,
      })
    ).toBe(MODULE_ACCESS_VIEW.LOGIN);
  });

  it("waits during the very first load, before any cache exists", () => {
    expect(
      view({
        hasPermissions: false,
        isPermissionsLoading: true,
        isPermissionsConfirmed: false,
        hasAccess: false,
      })
    ).toBe(MODULE_ACCESS_VIEW.LOADING);
  });

  it("offers a retry when the only fetch of the session failed outright", () => {
    expect(
      view({
        hasPermissions: false,
        isPermissionsConfirmed: false,
        hasError: true,
        hasAccess: false,
      })
    ).toBe(MODULE_ACCESS_VIEW.ERROR);
  });

  it("defaults to waiting when called with nothing", () => {
    expect(resolveModuleAccessView()).toBe(MODULE_ACCESS_VIEW.LOADING);
  });
});

describe("the reported scenario, end to end", () => {
  // A client whose dashboard access was switched off and back on again: the
  // browser still holds the "off" copy from the previous session.
  const client = { id: 21, role_id: 4 };
  const staleCache = mergePermissions({ dashboard: { admin: true, client: false } });
  const fromServer = mergePermissions({ dashboard: { admin: true, client: true } });

  it("holds the loading panel instead of flashing Access restricted", () => {
    expect(hasModuleAccess(client, "dashboard", staleCache)).toBe(false);

    expect(
      resolveModuleAccessView({
        isAuthReady: true,
        hasResolvedUser: true,
        hasUser: true,
        hasPermissions: true,
        // The context refreshes silently when a cache is present, so this
        // stays false - it is what let the denial through.
        isPermissionsLoading: false,
        isPermissionsConfirmed: false,
        hasError: false,
        hasAccess: hasModuleAccess(client, "dashboard", staleCache),
      })
    ).toBe(MODULE_ACCESS_VIEW.LOADING);
  });

  it("shows the dashboard once the refresh lands", () => {
    expect(hasModuleAccess(client, "dashboard", fromServer)).toBe(true);

    expect(
      resolveModuleAccessView({
        isAuthReady: true,
        hasResolvedUser: true,
        hasUser: true,
        hasPermissions: true,
        isPermissionsLoading: false,
        isPermissionsConfirmed: true,
        hasError: false,
        hasAccess: hasModuleAccess(client, "dashboard", fromServer),
      })
    ).toBe(MODULE_ACCESS_VIEW.GRANTED);
  });

  it("still denies a client the pages they genuinely cannot open", () => {
    expect(hasModuleAccess(client, "user-management", fromServer)).toBe(false);

    expect(
      resolveModuleAccessView({
        isAuthReady: true,
        hasResolvedUser: true,
        hasUser: true,
        hasPermissions: true,
        isPermissionsLoading: false,
        isPermissionsConfirmed: true,
        hasError: false,
        hasAccess: hasModuleAccess(client, "user-management", fromServer),
      })
    ).toBe(MODULE_ACCESS_VIEW.DENIED);
  });
});
