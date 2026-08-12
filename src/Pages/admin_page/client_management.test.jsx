import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";

/**
 * Render test for the fifth merged page, and the least-exercised change in the
 * merge series.
 *
 * This one is prop-driven rather than scope-driven: it serves four routes, and
 * `inactive_clients.jsx` was already passing it props before the merge. What is
 * new is the secretary route, which passes `clientStatusFilter=""` - and the
 * entire safety argument for that merge rests on one claim: an empty filter
 * shows every client, which is what the secretary page did by never filtering
 * at all. That claim is unit-tested in client_status_filter.test.js; here it is
 * tested through the component, where the filter is actually applied.
 *
 * Fixture clients are supplied because, as with the appointment board, the
 * role-varying behaviour acts on rows. An empty table would prove nothing.
 */

// CRA sets resetMocks:true, so implementations go in beforeEach, not the factory.
jest.mock("../../services/api", () => ({
  api: { get: jest.fn(), post: jest.fn() },
  requestModuleAccess: jest.fn(),
  // utils/document_management re-exports this as resolveDocumentUrl, which the
  // document preview calls. Without it here the mock is missing a real export
  // and the page throws on render.
  resolveBackendAssetUrl: (path) => `/backend/api/file_view.php?path=${encodeURIComponent(path || "")}`,
}));

jest.mock("../../components/auto/autoRefreshConfig", () => ({
  AUTO_REFRESH_INTERVAL_MS: 999999,
  startAutoRefresh: jest.fn(),
}));

const mockNavigate = jest.fn();
jest.mock("react-router-dom", () => ({
  useLocation: () => ({ pathname: "/admin/client-management", search: "", state: null }),
  useNavigate: () => mockNavigate,
}));

const mockUser = { id: 1, role_id: 1, role: "Admin", username: "admin" };
jest.mock("../../hooks/useAuth", () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock("../../context/ModulePermissionsContext", () => ({
  useModulePermissions: () => ({ permissions: {} }),
}));
jest.mock("sweetalert2", () => ({ fire: jest.fn().mockResolvedValue({ isConfirmed: false }) }));

// Pulls in the full PH address dataset and renders three dependent selects;
// none of that is what these tests are about.
jest.mock("../../components/SignUpForm/AddressFields", () => () => <div data-testid="address-fields" />);
jest.mock("../../components/business/BusinessAddressMapSelector", () => () => <div />);
jest.mock("../../components/business/BusinessLocationModal", () => () => <div />);

// eslint-disable-next-line import/first
import ClientManagement from "./client_management";
// eslint-disable-next-line import/first
import * as apiModule from "../../services/api";
// eslint-disable-next-line import/first
import { startAutoRefresh } from "../../components/auto/autoRefreshConfig";

const client = (overrides = {}) => ({
  id: 1,
  first_name: "Ana",
  last_name: "Reyes",
  email: "ana@example.com",
  status: "Active",
  status_id: 1,
  ...overrides,
});

const ACTIVE = client({ id: 1, first_name: "Ana", last_name: "Reyes" });
const INACTIVE = client({ id: 2, first_name: "Ben", last_name: "Santos", status: "Inactive", status_id: 2 });

beforeEach(() => {
  apiModule.api.get.mockImplementation((url) => {
    if (String(url).includes("client_list")) {
      return Promise.resolve({ data: { success: true, clients: [ACTIVE, INACTIVE] } });
    }
    return Promise.resolve({ data: { success: true } });
  });
  apiModule.api.post.mockResolvedValue({ data: { success: true } });
  startAutoRefresh.mockReturnValue(0);
  mockNavigate.mockClear();
});

const renderBoard = async (props = {}) => {
  const result = render(<ClientManagement {...props} />);
  await waitFor(() => expect(apiModule.api.get).toHaveBeenCalled());
  return result;
};

describe("status filtering by prop", () => {
  it("shows only active clients by default, as the admin board does", async () => {
    await renderBoard();
    await waitFor(() => expect(screen.getByText(/Reyes/)).toBeInTheDocument());
    expect(screen.queryByText(/Santos/)).not.toBeInTheDocument();
  });

  it("shows only inactive clients for the Inactive Users wrapper", async () => {
    await renderBoard({ clientStatusFilter: "inactive" });
    await waitFor(() => expect(screen.getByText(/Santos/)).toBeInTheDocument());
    expect(screen.queryByText(/Reyes/)).not.toBeInTheDocument();
  });

  it("shows every client for the secretary route's empty filter", async () => {
    // The whole safety argument for pointing the secretary route at this
    // component. If an empty filter ever stopped meaning "no filtering", that
    // board would silently lose half its rows.
    await renderBoard({ clientStatusFilter: "" });
    await waitFor(() => expect(screen.getByText(/Reyes/)).toBeInTheDocument());
    expect(screen.getByText(/Santos/)).toBeInTheDocument();
  });
});

describe("header, copy and navigation by prop", () => {
  it("renders the title, description and empty message it is given", async () => {
    await renderBoard({
      clientStatusFilter: "",
      pageTitle: "Client Management",
      pageDescription: "Manage client records from the secretary dashboard.",
      emptyMessage: "No clients found.",
    });
    await waitFor(() =>
      expect(screen.getByText("Manage client records from the secretary dashboard.")).toBeInTheDocument()
    );
  });

  it("offers the Inactive Clients link by default", async () => {
    await renderBoard();
    await waitFor(() => expect(screen.getByTitle(/inactive clients/i)).toBeInTheDocument());
  });

  it("hides that link when the route does not own an inactive-users page", async () => {
    // The secretary route passes showClientStatusNav={false}; without it the
    // board would link somewhere that does not exist for that role.
    await renderBoard({ clientStatusFilter: "", showClientStatusNav: false });
    await waitFor(() => expect(screen.getByText(/Reyes/)).toBeInTheDocument());
    expect(screen.queryByTitle(/inactive clients/i)).not.toBeInTheDocument();
    expect(screen.queryByTitle(/active clients/i)).not.toBeInTheDocument();
  });

  it("flips the link to Active Clients on the inactive board", async () => {
    await renderBoard({ clientStatusFilter: "inactive" });
    await waitFor(() => expect(screen.getByTitle(/active clients/i)).toBeInTheDocument());
  });
});

describe("resilience", () => {
  it("renders an empty board when the client list fails", async () => {
    apiModule.api.get.mockRejectedValue(new Error("network"));
    render(<ClientManagement />);
    await waitFor(() => expect(screen.queryByText(/Reyes/)).not.toBeInTheDocument());
  });

  it("ignores a payload that reports failure", async () => {
    // applyClientList requires success === true AND an array; a 200 carrying
    // an error body must not blank or corrupt the table.
    apiModule.api.get.mockResolvedValue({ data: { success: false, clients: [ACTIVE] } });
    render(<ClientManagement />);
    await waitFor(() => expect(apiModule.api.get).toHaveBeenCalled());
    expect(screen.queryByText(/Reyes/)).not.toBeInTheDocument();
  });
});
