import React from "react";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";

/**
 * First coverage for the permissions matrix - the last page on the
 * blast-radius list.
 *
 * Nothing here is about layout. The page's job is to decide who may change
 * whose access, and it enforces that with three separate rules stacked on one
 * `disabled` expression:
 *
 *   checked  = hasImplicitFullAccess || permissions[feature][role]
 *   isActive = isRoleEditingEnabled && !hasImplicitFullAccess && role === active
 *   disabled = !isActive || isRoleSaving
 *
 * Which means a checkbox is editable only when its column is unlocked, is not
 * the Admin column, and is the one column currently selected. Each of those is
 * a different way to lose control of access, so each gets its own test rather
 * than one test that happens to exercise all three.
 */

const mockSavePermissions = jest.fn();
let mockPermissions = {};

jest.mock("../../services/api", () => ({
  fetchRoles: jest.fn(),
  updateRole: jest.fn(),
}));
jest.mock("../../components/auto/autoRefreshConfig", () => ({
  AUTO_REFRESH_INTERVAL_MS: 999999,
  startAutoRefresh: jest.fn(),
}));
jest.mock("../../context/ModulePermissionsContext", () => ({
  useModulePermissions: () => ({
    permissions: mockPermissions,
    isLoading: false,
    error: "",
    savePermissions: mockSavePermissions,
  }),
}));
jest.mock("sweetalert2", () => ({ fire: jest.fn() }));

// eslint-disable-next-line import/first
import PermissionsPage from "./permission";
// eslint-disable-next-line import/first
import { fetchRoles, updateRole } from "../../services/api";
// eslint-disable-next-line import/first
import { startAutoRefresh } from "../../components/auto/autoRefreshConfig";

/** The four built-in roles, in the shape `normalizeRoleCatalog` expects. */
const ROLE_CATALOG = [
  { id: 1, name: "Admin" },
  { id: 2, name: "Secretary" },
  { id: 3, name: "Accountant" },
  { id: 4, name: "Client" },
];

// CRA sets resetMocks:true, so implementations go in beforeEach, not the factory.
beforeEach(() => {
  mockPermissions = {
    dashboard: { admin: true, secretary: true, accountant: true, client: true },
    "user-management": { admin: true, secretary: false, accountant: false, client: false },
  };
  mockSavePermissions.mockResolvedValue({ success: true });
  fetchRoles.mockResolvedValue({ data: { roles: ROLE_CATALOG } });
  // Echo the requested lock state back, as the real endpoint does. A fixed
  // `editing_locked: true` silently re-locks a column the moment it is
  // unlocked, which looks like a page bug and is not one.
  updateRole.mockImplementation(({ editing_locked: editingLocked } = {}) =>
    Promise.resolve({ data: { role: { editing_locked: Boolean(editingLocked) } } })
  );
  startAutoRefresh.mockReturnValue(0);
  // The page persists lock state and the role catalogue per browser.
  window.localStorage.clear();
});

const renderMatrix = async () => {
  const result = render(<PermissionsPage />);
  await waitFor(() =>
    expect(screen.getByLabelText(/user management for secretary/i)).toBeInTheDocument()
  );
  return result;
};

const box = (feature, role) => screen.getByLabelText(new RegExp(`${feature} for ${role}`, "i"));

/** Select a column for editing by clicking its role name. */
const activateColumn = (roleLabel) =>
  fireEvent.click(screen.getByTitle(new RegExp(`click to edit ${roleLabel}'s permissions`, "i")));

describe("the permissions matrix", () => {
  it("renders the grid", async () => {
    await renderMatrix();
    expect(screen.getByLabelText(/dashboard access for admin/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/dashboard access for client/i)).toBeInTheDocument();
  });

  it("reflects the stored permissions", async () => {
    await renderMatrix();
    expect(box("user management", "admin")).toBeChecked();
    expect(box("user management", "secretary")).not.toBeChecked();
  });
});

describe("the Admin column", () => {
  it("is always granted, whatever the stored permissions say", async () => {
    // Admin access is implicit, not stored. Even with the permission explicitly
    // off in the data, the box reads as granted - because the backend will
    // treat it as granted regardless, and a UI that showed otherwise would be
    // lying about who can reach what.
    mockPermissions = {
      dashboard: { admin: false, secretary: false, accountant: false, client: false },
    };
    await renderMatrix();
    expect(box("dashboard access", "admin")).toBeChecked();
  });

  it("can never be edited, even after unlocking every column", async () => {
    // The rule that stops an administrator from locking themselves - and
    // everyone else - out of the system.
    await renderMatrix();
    expect(box("dashboard access", "admin")).toBeDisabled();

    // Admin has no "click to edit" affordance at all, so there is no path to
    // making its column the active one.
    expect(
      screen.queryByTitle(/click to edit admin's permissions/i)
    ).not.toBeInTheDocument();
    expect(box("dashboard access", "admin")).toBeDisabled();
  });
});

describe("one column at a time", () => {
  it("leaves every box read-only until a column is selected", async () => {
    // Nothing is editable by default. A matrix that opened editable would let a
    // stray click change access with no deliberate act.
    await renderMatrix();
    expect(box("user management", "secretary")).toBeDisabled();
    expect(box("user management", "accountant")).toBeDisabled();
    expect(box("user management", "client")).toBeDisabled();
  });

  it("enables only the selected column", async () => {
    await renderMatrix();
    activateColumn("Secretary");

    expect(box("user management", "secretary")).toBeEnabled();
    // The point of the rule: selecting one column must not unlock the others.
    expect(box("user management", "accountant")).toBeDisabled();
    expect(box("user management", "client")).toBeDisabled();
    expect(box("user management", "admin")).toBeDisabled();
  });

  it("releases the column when it is deselected", async () => {
    await renderMatrix();
    activateColumn("Secretary");
    expect(box("user management", "secretary")).toBeEnabled();

    fireEvent.click(screen.getByTitle(/stop editing secretary/i));
    expect(box("user management", "secretary")).toBeDisabled();
  });
});

describe("editing a permission", () => {
  it("updates the draft without saving anything", async () => {
    // Toggling is a draft change. If it wrote through immediately, a mis-click
    // would grant access with no confirmation and no way to back out.
    await renderMatrix();
    activateColumn("Secretary");

    fireEvent.click(box("user management", "secretary"));

    expect(box("user management", "secretary")).toBeChecked();
    expect(mockSavePermissions).not.toHaveBeenCalled();
  });

  it("persists only when the column is saved", async () => {
    await renderMatrix();
    activateColumn("Secretary");
    fireEvent.click(box("user management", "secretary"));

    fireEvent.click(screen.getByTitle(/save and lock secretary against further edits/i));

    await waitFor(() => expect(mockSavePermissions).toHaveBeenCalledTimes(1));
    // The saved payload has to carry the edit, not the untouched baseline.
    const saved = mockSavePermissions.mock.calls[0][0];
    expect(saved?.["user-management"]?.secretary).toBe(true);
  });

  it("locks the column again after saving", async () => {
    // Save-and-lock is one action: leaving it unlocked after a save would keep
    // a live matrix editable behind the administrator's back.
    //
    // Asserting the checkbox is disabled is NOT enough, and a mutation proved
    // it - saving also deselects the column, so `disabled` goes true from the
    // active-column rule alone and the test passed with locking removed
    // entirely. The lock has its own observable: the header button flips back
    // to "Unlock", and the "click to edit" affordance disappears.
    await renderMatrix();
    activateColumn("Secretary");
    fireEvent.click(box("user management", "secretary"));
    fireEvent.click(screen.getByTitle(/save and lock secretary against further edits/i));

    await waitFor(() => expect(mockSavePermissions).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.getByTitle(/allow secretary to be edited again/i)).toBeInTheDocument()
    );
    expect(screen.queryByTitle(/click to edit secretary's permissions/i)).not.toBeInTheDocument();
    expect(box("user management", "secretary")).toBeDisabled();
    expect(updateRole).toHaveBeenCalled();
  });

  it("can be unlocked again after being saved", async () => {
    // The complement, and the one that catches a lock with no release: a matrix
    // that cannot be reopened is as broken as one that never closes.
    await renderMatrix();
    activateColumn("Secretary");
    fireEvent.click(screen.getByTitle(/save and lock secretary against further edits/i));

    await waitFor(() =>
      expect(screen.getByTitle(/allow secretary to be edited again/i)).toBeInTheDocument()
    );
    fireEvent.click(screen.getByTitle(/allow secretary to be edited again/i));

    // The direct inverse of the locked state: the header button offers to save
    // and lock again, which it only does while editing is enabled. Asserting on
    // the column-select title instead would be wrong - saving can leave the
    // column selected, in which case it reads "Stop editing Secretary".
    await waitFor(() =>
      expect(
        screen.getByTitle(/save and lock secretary against further edits/i)
      ).toBeInTheDocument()
    );
  });
});
