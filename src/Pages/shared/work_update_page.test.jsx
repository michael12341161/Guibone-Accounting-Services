import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";

/**
 * Render test for the second merged page.
 *
 * Follows the pattern established in task_management_page.test.jsx, with one
 * difference worth noting: this page's search placeholder is NOT scope-driven -
 * it is shared wording - so the assertions here hang off the axes that actually
 * vary. On an empty board that means `includeInProgress`, which decides whether
 * the status filter offers an "In Progress" option and whether the summary
 * strip carries a third tile.
 *
 * The colour axes (cardBorder, panelBorder, countBadge, …) are deliberately not
 * asserted here: they only render inside a task card, so pinning them would
 * require fixture tasks and would test Tailwind class strings rather than
 * behaviour. work_update_scope.test.js already pins them as data.
 */

// CRA sets resetMocks:true, so implementations go in beforeEach, not the factory.
jest.mock("../../services/api", () => ({
  api: { get: jest.fn(), post: jest.fn() },
  fetchAvailableServices: jest.fn(),
}));

jest.mock("../../components/auto/autoRefreshConfig", () => ({
  AUTO_REFRESH_INTERVAL_MS: 999999,
  startAutoRefresh: jest.fn(),
}));

jest.mock("react-router-dom", () => ({
  // eslint-disable-next-line jsx-a11y/anchor-has-content
  Link: ({ to, children, ...rest }) => <a href={String(to)} {...rest}>{children}</a>,
  // useWorkspacePrefix reads the first path segment to build its links.
  useLocation: () => ({ pathname: "/admin/work-update", search: "", state: null }),
  useNavigate: () => jest.fn(),
}));

const mockUser = { id: 1, role_id: 1, role: "Admin", username: "admin" };
jest.mock("../../hooks/useAuth", () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock("../../context/ModulePermissionsContext", () => ({
  useModulePermissions: () => ({ permissions: {} }),
}));

jest.mock("sweetalert2", () => ({ fire: jest.fn().mockResolvedValue({ isConfirmed: false }) }));

// eslint-disable-next-line import/first
import WorkUpdatePage from "./work_update_page";
// eslint-disable-next-line import/first
import { WORK_UPDATE_SCOPES } from "./work_update_helpers";
// eslint-disable-next-line import/first
import * as apiModule from "../../services/api";
// eslint-disable-next-line import/first
import { startAutoRefresh } from "../../components/auto/autoRefreshConfig";

beforeEach(() => {
  apiModule.api.get.mockResolvedValue({ data: {} });
  apiModule.api.post.mockResolvedValue({ data: {} });
  apiModule.fetchAvailableServices.mockResolvedValue({ data: { services: [] } });
  startAutoRefresh.mockReturnValue(0);
});

const renderPage = async (scope) => {
  const result = render(<WorkUpdatePage scope={scope} />);
  await waitFor(() =>
    expect(screen.getByPlaceholderText(/search tasks by title/i)).toBeInTheDocument()
  );
  return result;
};

describe("scope-driven rendering", () => {
  it("renders the admin board without crashing", async () => {
    await renderPage("admin");
    expect(screen.getByPlaceholderText(/search tasks by title/i)).toBeInTheDocument();
  });

  it("renders the secretary board without crashing", async () => {
    await renderPage("secretary");
    expect(screen.getByPlaceholderText(/search tasks by title/i)).toBeInTheDocument();
  });

  it("offers the In Progress filter to the admin board only", async () => {
    // The load-bearing visible axis. The secretary board has no in-progress
    // bucket, so the option must not be selectable there - and
    // matchesWorkUpdateStatusFilter would not honour it if it were.
    expect(WORK_UPDATE_SCOPES.admin.includeInProgress).toBe(true);
    expect(WORK_UPDATE_SCOPES.secretary.includeInProgress).toBe(false);

    const { unmount } = await renderPage("admin");
    expect(screen.getByRole("option", { name: /in progress/i })).toBeInTheDocument();
    unmount();

    await renderPage("secretary");
    expect(screen.queryByRole("option", { name: /in progress/i })).not.toBeInTheDocument();
  });

  it("defaults to the admin board for an unknown scope", async () => {
    // Routes pass a string; a typo must not render a blank or broken board.
    await renderPage("nonsense");
    expect(screen.getByRole("option", { name: /in progress/i })).toBeInTheDocument();
  });

  it("defaults to the admin board when no scope is passed", async () => {
    render(<WorkUpdatePage />);
    await waitFor(() =>
      expect(screen.getByRole("option", { name: /in progress/i })).toBeInTheDocument()
    );
  });

  it("keeps the shared filter options on both boards", async () => {
    // Everything except In Progress is common wording. If a merge had scoped
    // one of these by accident, one board would silently lose a filter.
    //
    // "All" is matched with getAllByRole because the board has two selects -
    // status and priority - and both offer it.
    for (const scope of ["admin", "secretary"]) {
      const { unmount } = await renderPage(scope);
      expect(screen.getAllByRole("option", { name: /^all$/i }).length).toBeGreaterThanOrEqual(2);
      expect(screen.getByRole("option", { name: /declined/i })).toBeInTheDocument();
      unmount();
    }
  });
});
