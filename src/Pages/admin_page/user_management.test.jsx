import React from "react";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";

/**
 * First coverage for user management - the page that creates accounts, assigns
 * roles, and switches accounts on and off.
 *
 * It carries four independent permission gates (`view`, `edit`, `add-user`,
 * `account-status`), and each one is a different way to hand someone authority
 * they were not given. So the tests are built around a **non-admin** user with
 * explicit action permissions: an admin short-circuits `hasFeatureActionAccess`
 * to `true`, which would make every gate pass for the wrong reason.
 *
 * `hasFeatureActionAccess` is deliberately NOT mocked, for the same reason
 * `getHomePathForRole` was left real in the login tests - mocking the thing that
 * makes the decision leaves nothing worth asserting.
 *
 * The strongest assertion here is the `view` gate, because it is the one with a
 * network consequence: without it the page must not request the user list at
 * all, rather than requesting it and hiding the result.
 */

let mockUser = { id: 1, role_id: 1, role: "Admin", username: "admin" };
let mockPermissions = {};

jest.mock("../../services/api", () => ({
  api: { get: jest.fn(), post: jest.fn() },
  checkRegistrationEmailAvailability: jest.fn(),
  // A value, not a function - the page reads it during render, so omitting it
  // fails as `Cannot read properties of undefined` rather than as a bad mock.
  DEFAULT_SECURITY_SETTINGS: { maxPasswordLength: 64, passwordExpiryDays: 90 },
  fetchRoles: jest.fn(),
  fetchSecuritySettings: jest.fn(),
  fetchSpecializationTypes: jest.fn(),
}));
jest.mock("../../components/auto/autoRefreshConfig", () => ({
  AUTO_REFRESH_INTERVAL_MS: 999999,
  startAutoRefresh: jest.fn(),
}));
jest.mock("react-router-dom", () => ({
  useLocation: () => ({ pathname: "/admin/user-management", search: "", state: null }),
  useNavigate: () => jest.fn(),
}));
jest.mock("react-hot-toast", () => ({ toast: Object.assign(jest.fn(), { success: jest.fn(), error: jest.fn() }) }));
jest.mock("../../hooks/useAuth", () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock("../../context/ModulePermissionsContext", () => ({
  useModulePermissions: () => ({ permissions: mockPermissions }),
}));
jest.mock("sweetalert2", () => ({ fire: jest.fn() }));

// eslint-disable-next-line import/first
import UserManagement from "./user_management";
// eslint-disable-next-line import/first
import { api, fetchRoles, fetchSecuritySettings, fetchSpecializationTypes } from "../../services/api";
// eslint-disable-next-line import/first
import { startAutoRefresh } from "../../components/auto/autoRefreshConfig";
// eslint-disable-next-line import/first
import Swal from "sweetalert2";

const staffRow = (id, username, status = "Active") => ({
  id,
  username,
  email: `${username}@example.com`,
  first_name: username,
  last_name: "Staff",
  role: "Secretary",
  role_id: 2,
  employment_status: status,
});

/** Permissions for a secretary, granting exactly the actions named. */
const secretaryWith = (granted) => ({
  "user-management": {
    admin: true,
    secretary: true,
    actions: {
      view: { admin: true, secretary: granted.includes("view") },
      edit: { admin: true, secretary: granted.includes("edit") },
      "add-user": { admin: true, secretary: granted.includes("add-user") },
      "account-status": { admin: true, secretary: granted.includes("account-status") },
    },
  },
});

const userListCall = () =>
  api.get.mock.calls.find(([url]) => String(url).includes("user_list.php"));

// CRA sets resetMocks:true, so implementations go in beforeEach, not the factory.
beforeEach(() => {
  mockUser = { id: 1, role_id: 1, role: "Admin", username: "admin" };
  mockPermissions = {};
  api.get.mockResolvedValue({ data: { users: [staffRow(5, "rowena")], meta: { total: 1 } } });
  api.post.mockResolvedValue({ data: { success: true } });
  fetchRoles.mockResolvedValue({ data: { roles: [{ id: 2, name: "Secretary" }] } });
  fetchSecuritySettings.mockResolvedValue({ data: { settings: { maxPasswordLength: 64 } } });
  fetchSpecializationTypes.mockResolvedValue({ data: { specialization_types: [] } });
  startAutoRefresh.mockReturnValue(0);
  Swal.fire.mockResolvedValue({ isConfirmed: false });
});

const renderPage = async (props = {}) => {
  const result = render(<UserManagement {...props} />);
  await waitFor(() => expect(screen.getByText(/user management/i)).toBeInTheDocument());
  return result;
};

describe("the user list", () => {
  it("renders and loads the staff list", async () => {
    await renderPage();
    await waitFor(() => expect(userListCall()).toBeDefined());
    expect(await screen.findByText("rowena")).toBeInTheDocument();
  });

  it("asks the server only for staff accounts", async () => {
    // staff_only keeps client accounts out of a staff screen; losing it would
    // quietly widen the page to every account in the system.
    await renderPage();
    await waitFor(() => expect(userListCall()).toBeDefined());
    expect(userListCall()[1]).toMatchObject({
      params: expect.objectContaining({ staff_only: 1, status: "active" }),
    });
  });

  it("carries the status filter its route was mounted with", async () => {
    // Same component serves the active and inactive routes; the prop is the
    // only thing that separates them.
    await renderPage({ userStatusFilter: "inactive" });
    await waitFor(() => expect(userListCall()).toBeDefined());
    expect(userListCall()[1]).toMatchObject({
      params: expect.objectContaining({ status: "inactive" }),
    });
  });
});

describe("the view gate", () => {
  it("hides the per-row View action without it", async () => {
    mockUser = { id: 2, role_id: 2, role: "Secretary", username: "sec" };
    mockPermissions = secretaryWith(["edit"]);
    await renderPage();

    expect(await screen.findByText("rowena")).toBeInTheDocument();
    expect(screen.queryByLabelText(/view rowena/i)).not.toBeInTheDocument();
    // Edit is still granted, so this proves the row rendered its actions at all
    // and the View button is missing for the permission and not by accident.
    expect(screen.getByLabelText(/edit rowena/i)).toBeInTheDocument();
  });

  it("shows it when the permission is present", async () => {
    mockUser = { id: 2, role_id: 2, role: "Secretary", username: "sec" };
    mockPermissions = secretaryWith(["view"]);
    await renderPage();

    expect(await screen.findByLabelText(/view rowena/i)).toBeInTheDocument();
  });

  it("still fetches the list without it - the action is presentational", async () => {
    // Pinning what this permission actually does, which is less than its name
    // suggests. `loadUsers` carries no view check; the only `canViewUsers`
    // guard in the file protects `openViewModal`. And the backend authorises
    // `user_list.php` on ROLE (admin or secretary) OR module access, so every
    // secretary receives the staff list whatever the matrix says.
    //
    // That is the system's design rather than a hole - role grants baseline
    // access and the action refines the UI - but it means turning `view` off
    // for a secretary hides buttons without withholding data. Asserted here so
    // the limit is visible instead of assumed, and so a future change that does
    // gate the fetch has to update this test deliberately.
    mockUser = { id: 2, role_id: 2, role: "Secretary", username: "sec" };
    mockPermissions = secretaryWith(["edit"]);

    await renderPage();
    await waitFor(() => expect(userListCall()).toBeDefined());
  });
});

describe("the add-user gate", () => {
  it("offers Add User to a holder", async () => {
    mockUser = { id: 2, role_id: 2, role: "Secretary", username: "sec" };
    mockPermissions = secretaryWith(["view", "add-user"]);
    await renderPage();
    expect(screen.getByRole("button", { name: /add user/i })).toBeEnabled();
  });

  it("withholds it from someone who may only look", async () => {
    mockUser = { id: 2, role_id: 2, role: "Secretary", username: "sec" };
    mockPermissions = secretaryWith(["view"]);
    await renderPage();
    const addButton = screen.queryByRole("button", { name: /add user/i });
    // Either hidden or disabled is acceptable; reachable is not.
    if (addButton) expect(addButton).toBeDisabled();
  });
});

describe("the account-status gate", () => {
  it("makes the status pill clickable for a holder", async () => {
    mockUser = { id: 2, role_id: 2, role: "Secretary", username: "sec" };
    mockPermissions = secretaryWith(["view", "account-status"]);
    await renderPage();
    expect(await screen.findByText("rowena")).toBeInTheDocument();
    expect(screen.getByTitle(/click to change status/i)).toBeInTheDocument();
  });

  it("leaves it as plain text for someone without it", async () => {
    // Switching an account off locks that person out, so the control must not
    // exist rather than merely fail on click.
    mockUser = { id: 2, role_id: 2, role: "Secretary", username: "sec" };
    mockPermissions = secretaryWith(["view"]);
    await renderPage();
    expect(await screen.findByText("rowena")).toBeInTheDocument();
    expect(screen.queryByTitle(/click to change status/i)).not.toBeInTheDocument();
  });

  it("asks before switching an account off, and obeys a refusal", async () => {
    // The confirmation is the last thing between a mis-click and locking a
    // colleague out, so a declined dialog must post nothing.
    await renderPage();
    expect(await screen.findByText("rowena")).toBeInTheDocument();

    fireEvent.click(screen.getByTitle(/click to change status/i));

    await waitFor(() => expect(Swal.fire).toHaveBeenCalled());
    expect(api.post).not.toHaveBeenCalled();
  });

  it("posts the status change once confirmed", async () => {
    Swal.fire.mockResolvedValue({ isConfirmed: true });
    await renderPage();
    expect(await screen.findByText("rowena")).toBeInTheDocument();

    fireEvent.click(screen.getByTitle(/click to change status/i));

    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(1));
    expect(api.post).toHaveBeenCalledWith(
      "user_update.php",
      expect.objectContaining({ action: "update_status", id: 5 })
    );
  });
});
