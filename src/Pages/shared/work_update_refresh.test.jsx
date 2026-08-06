import React from "react";
import { render, screen, waitFor, act, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom";

/**
 * The three refresh guards, driven through the UI.
 *
 * When the accountant board was folded into this page the guards came with it,
 * and I recorded them as "carried, not verified" - the fold's render test proved
 * no *fetch* happened after unmount, but the guards protect a later *setState*,
 * which React 18 does not surface. This file closes what can be closed.
 *
 * Two of the three are genuinely observable and are asserted here:
 *
 *   - in-flight deduplication, via the auto-refresh callback, which the page
 *     calls without `force`;
 *   - response sequencing, via two Cancel clicks, which refresh with `force`
 *     and so are the only way to get two requests in flight at once.
 *
 * The third - `pageMountedRef` - is not observable, and that is measured rather
 * than assumed: stripping every `pageMountedRef.current` check out of `refresh`
 * leaves all 50 tests in this directory green. Under React 18 a setState on an
 * unmounted component is a silent no-op, so a page with the ref and a page
 * without it behave identically from outside. The last test pins the only thing
 * left to pin - the late resolution is harmless - and says so rather than
 * pretending to more coverage than it has.
 *
 * Writing this file found a bug. The silent-failure branch skips setTasks([]) so
 * a background poll losing the network cannot clear a board someone is reading -
 * but the card grid was gated on `error ? null`, so the rows it preserved were
 * hidden anyway and the board went blank with no explanation until some later
 * refresh happened to succeed. See the comment above the grid.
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
  useLocation: () => ({ pathname: "/admin/work-update", search: "", state: null }),
  useNavigate: () => jest.fn(),
}));

// role_id 1 short-circuits hasFeatureActionAccess, so every per-task action
// button renders. Cancel is the one this file needs.
const mockUser = { id: 1, role_id: 1, role: "Admin", username: "admin" };
jest.mock("../../hooks/useAuth", () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock("../../context/ModulePermissionsContext", () => ({
  useModulePermissions: () => ({ permissions: {} }),
}));
jest.mock("sweetalert2", () => ({ fire: jest.fn() }));

// eslint-disable-next-line import/first
import WorkUpdatePage from "./work_update_page";
// eslint-disable-next-line import/first
import * as apiModule from "../../services/api";
// eslint-disable-next-line import/first
import { startAutoRefresh } from "../../components/auto/autoRefreshConfig";
// eslint-disable-next-line import/first
import Swal from "sweetalert2";

/** A promise whose settlement this test controls, so two can overlap. */
const deferred = () => {
  const box = {};
  box.promise = new Promise((resolve, reject) => {
    box.resolve = resolve;
    box.reject = reject;
  });
  // Nothing awaits a rejected deferred until the page does; keep node quiet.
  box.promise.catch(() => {});
  return box;
};

const task = (id, title) => ({ id, title, status: "Pending", description: "" });

/**
 * Route api.get by URL. task_list.php is the call under test; the page also
 * fetches clients and users on mount and those must not interfere.
 */
const routeGets = (taskListImpl) => {
  apiModule.api.get.mockImplementation((url) => {
    if (String(url).includes("task_list.php")) return taskListImpl();
    return Promise.resolve({ data: {} });
  });
};

const taskListCallCount = () =>
  apiModule.api.get.mock.calls.filter(([url]) => String(url).includes("task_list.php")).length;

/**
 * The callback the page handed to startAutoRefresh - a silent, unforced refresh.
 * Returns the function; call it to poll. (Awaiting it without the second pair of
 * parentheses awaits a function object, which resolves immediately and proves
 * nothing - two tests here did exactly that before a call-count check caught it.)
 */
const getPollCallback = () => startAutoRefresh.mock.calls[0][0];

beforeEach(() => {
  apiModule.api.get.mockResolvedValue({ data: {} });
  apiModule.api.post.mockResolvedValue({ data: {} });
  apiModule.fetchAvailableServices.mockResolvedValue({ data: { services: [] } });
  startAutoRefresh.mockReturnValue(0);
  Swal.fire.mockResolvedValue({ isConfirmed: true });
});

describe("in-flight deduplication", () => {
  it("collapses polls that arrive while a request is still open", async () => {
    // The mount fetch never settles, so every later poll lands on top of it.
    const first = deferred();
    routeGets(() => first.promise);

    render(<WorkUpdatePage scope="admin" />);
    await waitFor(() => expect(startAutoRefresh).toHaveBeenCalled());
    expect(taskListCallCount()).toBe(1);

    const poll = getPollCallback();
    await act(async () => {
      poll();
      poll();
      poll();
    });

    // Without the guard this is 4: the mount fetch plus one per poll.
    expect(taskListCallCount()).toBe(1);

    await act(async () => {
      first.resolve({ data: { tasks: [task(1, "ALPHA")] } });
      await first.promise;
    });
    expect(await screen.findByText("ALPHA")).toBeInTheDocument();
  });

  it("lets the next poll through once the request has settled", async () => {
    // The complement, and the one that catches a guard that never releases:
    // deduplication must be a window, not a latch.
    routeGets(() => Promise.resolve({ data: { tasks: [task(1, "ALPHA")] } }));

    render(<WorkUpdatePage scope="admin" />);
    expect(await screen.findByText("ALPHA")).toBeInTheDocument();

    const before = taskListCallCount();
    await act(async () => {
      await getPollCallback()();
    });
    expect(taskListCallCount()).toBe(before + 1);
  });
});

describe("response sequencing", () => {
  it("ignores a slow reply that a newer request has already superseded", async () => {
    // Cancel forces a refresh, so two clicks put two requests in flight - the
    // only way to reach this guard from the UI. The first click's reply is
    // resolved last, which is exactly the interleaving that would otherwise
    // stamp stale rows back onto the board.
    let taskListCalls = 0;
    const slow = deferred();
    const fast = deferred();
    routeGets(() => {
      taskListCalls += 1;
      if (taskListCalls === 1) return Promise.resolve({ data: { tasks: [task(1, "ALPHA"), task(2, "BETA")] } });
      if (taskListCalls === 2) return slow.promise;
      return fast.promise;
    });

    render(<WorkUpdatePage scope="admin" />);
    expect(await screen.findByText("ALPHA")).toBeInTheDocument();

    const cancelButtons = screen.getAllByRole("button", { name: /^cancel$/i });
    expect(cancelButtons.length).toBe(2);

    await act(async () => {
      fireEvent.click(cancelButtons[0]);
    });
    await act(async () => {
      fireEvent.click(cancelButtons[1]);
    });
    expect(taskListCalls).toBe(3);

    // Newest reply lands first, stale reply second.
    await act(async () => {
      fast.resolve({ data: { tasks: [task(9, "NEWEST")] } });
      await fast.promise;
    });
    await act(async () => {
      slow.resolve({ data: { tasks: [task(8, "STALE")] } });
      await slow.promise;
    });

    expect(screen.getByText("NEWEST")).toBeInTheDocument();
    expect(screen.queryByText("STALE")).not.toBeInTheDocument();
  });
});

describe("the error path", () => {
  it("keeps the board on screen when a background poll fails", async () => {
    // The asymmetry the fold introduced for the admin and secretary boards: a
    // failure the user did not trigger must not call setTasks([]).
    //
    // Writing this is what found the bug it now guards. The skipped setTasks([])
    // was real, but the card grid was gated on `error ? null`, so the preserved
    // rows were hidden anyway and the board went blank on any network blip.
    let taskListCalls = 0;
    routeGets(() => {
      taskListCalls += 1;
      if (taskListCalls === 1) return Promise.resolve({ data: { tasks: [task(1, "ALPHA")] } });
      return Promise.reject(new Error("network"));
    });

    render(<WorkUpdatePage scope="admin" />);
    expect(await screen.findByText("ALPHA")).toBeInTheDocument();

    const before = taskListCallCount();
    await act(async () => {
      await getPollCallback()();
    });
    // Guard against the poll silently not happening, which would make the
    // assertion below vacuous.
    expect(taskListCallCount()).toBe(before + 1);

    expect(screen.getByText("ALPHA")).toBeInTheDocument();
  });

  it("explains itself when the first load fails", async () => {
    // The loud path does clear the list, which is right - there is nothing
    // trustworthy to show. What it must not do is render nothing at all: the
    // toast is transient, so the board still owes the user an empty state.
    routeGets(() => Promise.reject(new Error("network")));

    render(<WorkUpdatePage scope="admin" />);

    expect(await screen.findByText(/no tasks found/i)).toBeInTheDocument();
  });
});

describe("the mount guard", () => {
  it("settles a request that outlives the page without crashing", async () => {
    // Honest scope: React 18 makes a setState on an unmounted component a silent
    // no-op, so this cannot distinguish a page that checks pageMountedRef from
    // one that does not. It pins the observable part - the late resolution is
    // harmless - and no more.
    const pending = deferred();
    routeGets(() => pending.promise);
    const consoleError = jest.spyOn(console, "error").mockImplementation(() => {});

    const { unmount } = render(<WorkUpdatePage scope="admin" />);
    await waitFor(() => expect(startAutoRefresh).toHaveBeenCalled());
    unmount();

    await act(async () => {
      pending.resolve({ data: { tasks: [task(1, "ALPHA")] } });
      await pending.promise;
    });

    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
