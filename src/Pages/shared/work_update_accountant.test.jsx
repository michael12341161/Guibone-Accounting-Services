import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";

/**
 * Proof that folding the accountant board into the shared page kept it intact.
 *
 * This file started as my_tasks.test.jsx, written against the standalone
 * `accountant_page/my_tasks.jsx` before the fold. The assertions are unchanged;
 * only the component under test moved. That is the whole point of writing a
 * characterization test first - the same expectations that described the old
 * file now verify the new one, and anything the fold dropped fails here.
 *
 * The two properties that mattered, because they were the only real differences
 * between that file and the merged page:
 *
 *   1. `view=my_tasks` on the list request. Losing it shows every accountant
 *      every task in the system, and the symptom is "more rows than expected"
 *      rather than an error.
 *   2. The refresh guards. Those went the other way - the merged page adopted
 *      them from the accountant board, so the admin and secretary boards gained
 *      unmount safety and in-flight deduplication they never had.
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
  useLocation: () => ({ pathname: "/accountant/work-update", search: "", state: null }),
  useNavigate: () => jest.fn(),
}));

const mockUser = { id: 7, role_id: 3, role: "Accountant", username: "acct" };
jest.mock("../../hooks/useAuth", () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock("../../context/ModulePermissionsContext", () => ({
  useModulePermissions: () => ({ permissions: {} }),
}));
jest.mock("sweetalert2", () => ({ fire: jest.fn().mockResolvedValue({ isConfirmed: false }) }));

// eslint-disable-next-line import/first
import WorkUpdatePage from "./work_update_page";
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

const renderAccountantBoard = async () => {
  const result = render(<WorkUpdatePage scope="accountant" />);
  await waitFor(() =>
    expect(screen.getByPlaceholderText(/search tasks by title/i)).toBeInTheDocument()
  );
  return result;
};

const taskListCall = () =>
  apiModule.api.get.mock.calls.find(([url]) => String(url).includes("task_list.php"));

describe("the accountant board, after the fold", () => {
  it("renders without crashing", async () => {
    await renderAccountantBoard();
    expect(screen.getByPlaceholderText(/search tasks by title/i)).toBeInTheDocument();
  });

  it("still asks the server only for its own tasks", async () => {
    await renderAccountantBoard();
    const call = taskListCall();
    expect(call).toBeDefined();
    expect(call[1]).toMatchObject({ params: expect.objectContaining({ view: "my_tasks" }) });
  });

  it("still subscribes its long-poll to the tasks resource", async () => {
    await renderAccountantBoard();
    expect(taskListCall()[1]).toMatchObject({ monitoringChangeResources: ["tasks"] });
  });

  it("leaves the other two boards' requests unnarrowed", async () => {
    // The inverse assertion, and the one that catches a scope key leaking. If
    // the admin board ever started sending view=my_tasks it would show an
    // administrator only their own work, silently.
    for (const scope of ["admin", "secretary"]) {
      apiModule.api.get.mockClear();
      const { unmount } = render(<WorkUpdatePage scope={scope} />);
      await waitFor(() =>
        expect(screen.getByPlaceholderText(/search tasks by title/i)).toBeInTheDocument()
      );
      expect(taskListCall()[1]).toBeUndefined();
      unmount();
    }
  });

  it("still offers the In Progress filter", async () => {
    await renderAccountantBoard();
    expect(screen.getByRole("option", { name: /in progress/i })).toBeInTheDocument();
  });

  it("still keeps the shared filter options", async () => {
    await renderAccountantBoard();
    // Two selects (status and priority) both offer "All".
    expect(screen.getAllByRole("option", { name: /^all$/i }).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole("option", { name: /declined/i })).toBeInTheDocument();
  });

  it("survives a task list that fails to load", async () => {
    apiModule.api.get.mockRejectedValue(new Error("network"));
    render(<WorkUpdatePage scope="accountant" />);
    await waitFor(() =>
      expect(screen.getByPlaceholderText(/search tasks by title/i)).toBeInTheDocument()
    );
  });

  it("does not fetch again after unmounting", async () => {
    const { unmount } = await renderAccountantBoard();
    const callsAtUnmount = apiModule.api.get.mock.calls.length;
    unmount();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(apiModule.api.get.mock.calls.length).toBe(callsAtUnmount);
  });
});
