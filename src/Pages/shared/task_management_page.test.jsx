import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";

/**
 * The first render test of a merged page.
 *
 * `task_management_page.jsx` replaced two ~3,030-line files that differed on 14
 * axes. Those axes are unit-tested as data in task_management_scope.test.js -
 * but a scope table can be perfectly correct while the page reads the wrong key,
 * or no key at all. Nothing caught that class of mistake until now: the merge
 * dropped a `notifyTaskCreated()` call and neither the build nor 479 tests
 * noticed, only a manual line-by-line diff against the deleted original.
 *
 * So this renders the real component under both scopes and asserts that the
 * role-specific strings actually reach the DOM.
 *
 * The page pulls from six endpoints and three contexts, all mocked below. The
 * mocks return empty-but-well-shaped payloads: the point is to exercise the
 * scope wiring, not the data layer, and an empty board still renders its
 * heading, its search box and its empty-state message - which is where the
 * scope-driven text lives.
 */

// Create React App sets `resetMocks: true`, which clears every mock
// implementation before each test - including ones declared inside the factory
// below. So the factory only creates bare jest.fn()s and the resolved values
// are (re)applied in beforeEach, which runs after the reset.
jest.mock("../../services/api", () => ({
  api: { get: jest.fn(), post: jest.fn() },
  fetchSpecializationTypes: jest.fn(),
  fetchAvailableServices: jest.fn(),
  fetchTaskWorkloadSettings: jest.fn(),
  saveTaskWorkloadSettings: jest.fn(),
  updateServiceType: jest.fn(),
}));

// task_step_helpers is deliberately NOT mocked: fetchTaskManagementTasks is a
// thin wrapper over api.get, so the api mock above already covers it and the
// real parsing/filtering code stays under test.

// The polling timer would keep the test alive and re-fetch mid-assertion.
jest.mock("../../components/auto/autoRefreshConfig", () => ({
  AUTO_REFRESH_INTERVAL_MS: 999999,
  startAutoRefresh: jest.fn(),
}));

jest.mock("react-router-dom", () => ({
  useLocation: () => ({ pathname: "/admin/tasks", search: "", state: null }),
  useNavigate: () => jest.fn(),
}));

const mockUser = { id: 1, role_id: 1, role: "Admin", username: "admin" };
jest.mock("../../hooks/useAuth", () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock("../../context/ModulePermissionsContext", () => ({
  useModulePermissions: () => ({ permissions: {} }),
}));
jest.mock("../../hooks/useNotification", () => ({
  useNotification: () => ({ notifyTaskCreated: jest.fn() }),
}));

jest.mock("sweetalert2", () => ({
  fire: jest.fn().mockResolvedValue({ isConfirmed: false }),
}));

// eslint-disable-next-line import/first
import TaskManagementPage from "./task_management_page";
// eslint-disable-next-line import/first
import { TASK_MANAGEMENT_SCOPES } from "./task_management_helpers";
// eslint-disable-next-line import/first
import * as apiModule from "../../services/api";
// eslint-disable-next-line import/first
import { startAutoRefresh } from "../../components/auto/autoRefreshConfig";

beforeEach(() => {
  // Empty but well-shaped: the board still renders its heading, search box and
  // empty state, which is where every scope-driven string lives.
  apiModule.api.get.mockResolvedValue({ data: {} });
  apiModule.api.post.mockResolvedValue({ data: {} });
  apiModule.fetchSpecializationTypes.mockResolvedValue({ data: { specialization_types: [] } });
  apiModule.fetchAvailableServices.mockResolvedValue({ data: { services: [] } });
  apiModule.fetchTaskWorkloadSettings.mockResolvedValue({ data: { settings: { limit: 5 } } });
  apiModule.saveTaskWorkloadSettings.mockResolvedValue({ data: { settings: { limit: 5 } } });
  apiModule.updateServiceType.mockResolvedValue({ data: {} });
  startAutoRefresh.mockReturnValue(0);
});

const renderPage = async (scope) => {
  const result = render(<TaskManagementPage scope={scope} />);
  // The board fetches on mount; wait for the search box, which renders once the
  // first paint settles, so assertions do not race the loading state.
  await waitFor(() => expect(screen.getByPlaceholderText(/client name/i)).toBeInTheDocument());
  return result;
};

describe("scope-driven rendering", () => {
  it("renders the admin board without crashing", async () => {
    await renderPage("admin");
    expect(
      screen.getByPlaceholderText(TASK_MANAGEMENT_SCOPES.admin.searchPlaceholder)
    ).toBeInTheDocument();
  });

  it("renders the secretary board without crashing", async () => {
    await renderPage("secretary");
    expect(
      screen.getByPlaceholderText(TASK_MANAGEMENT_SCOPES.secretary.searchPlaceholder)
    ).toBeInTheDocument();
  });

  it("gives each board its own search placeholder", async () => {
    // Reads the strings from the scope table rather than repeating them, so this
    // asserts the page consults the table - not that two literals happen to
    // match two other literals.
    const { unmount } = await renderPage("admin");
    expect(
      screen.queryByPlaceholderText(TASK_MANAGEMENT_SCOPES.secretary.searchPlaceholder)
    ).not.toBeInTheDocument();
    unmount();

    await renderPage("secretary");
    expect(
      screen.queryByPlaceholderText(TASK_MANAGEMENT_SCOPES.admin.searchPlaceholder)
    ).not.toBeInTheDocument();
  });

  it("shows each board's own empty-state message", async () => {
    const { unmount } = await renderPage("admin");
    expect(screen.getByText(TASK_MANAGEMENT_SCOPES.admin.emptySearchMessage)).toBeInTheDocument();
    unmount();

    await renderPage("secretary");
    expect(screen.getByText(TASK_MANAGEMENT_SCOPES.secretary.emptySearchMessage)).toBeInTheDocument();
  });

  it("starts auto-refresh with each board's own change scope", async () => {
    // A behavioural axis rather than a string. The secretary board scopes its
    // long-poll to ["tasks"]; the admin board passes nothing and watches
    // everything. Both are easy to get wrong in a merge and invisible on screen.
    const { unmount } = await renderPage("admin");
    expect(startAutoRefresh).toHaveBeenCalled();
    expect(startAutoRefresh.mock.calls[0][2]).toBeUndefined();
    unmount();

    startAutoRefresh.mockClear();

    await renderPage("secretary");
    expect(startAutoRefresh.mock.calls[0][2]).toEqual(["tasks"]);
  });

  it("defaults to the admin board for an unknown scope", async () => {
    // Routes pass a string; a typo must not render a blank or broken board.
    await renderPage("nonsense");
    expect(
      screen.getByPlaceholderText(TASK_MANAGEMENT_SCOPES.admin.searchPlaceholder)
    ).toBeInTheDocument();
  });

  it("defaults to the admin board when no scope is passed at all", async () => {
    render(<TaskManagementPage />);
    await waitFor(() =>
      expect(
        screen.getByPlaceholderText(TASK_MANAGEMENT_SCOPES.admin.searchPlaceholder)
      ).toBeInTheDocument()
    );
  });
});
