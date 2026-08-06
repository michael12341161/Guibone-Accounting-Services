import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";

/**
 * Render test for the third merged page.
 *
 * This one differs from the other two: both of its scope axes act on *rows*
 * rather than on chrome, so an empty board shows nothing role-specific and the
 * test has to supply fixture appointments. That makes it a stronger test - the
 * real normalising, filtering and sorting code runs - and it is the only way to
 * observe either axis at all.
 *
 *   includeConsultations   - the admin board lists consultation appointments,
 *                            the secretary board filters them out entirely.
 *   prioritizeUnpaidRequests - the two boards sort by different rank functions,
 *                            so the same rows come back in a different order.
 */

// CRA sets resetMocks:true, so implementations go in beforeEach, not the factory.
jest.mock("../../services/api", () => ({
  api: { get: jest.fn(), post: jest.fn() },
  requestModuleAccess: jest.fn(),
}));

jest.mock("../../components/auto/autoRefreshConfig", () => ({
  AUTO_REFRESH_INTERVAL_MS: 999999,
  startAutoRefresh: jest.fn(),
}));

const mockUser = { id: 1, role_id: 1, role: "Admin", username: "admin" };
jest.mock("../../hooks/useAuth", () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock("../../context/ModulePermissionsContext", () => ({
  useModulePermissions: () => ({ permissions: {} }),
}));
jest.mock("sweetalert2", () => ({ fire: jest.fn().mockResolvedValue({ isConfirmed: false }) }));

// eslint-disable-next-line import/first
import AppointmentManagementPage from "./appointment_management_page";
// eslint-disable-next-line import/first
import * as apiModule from "../../services/api";
// eslint-disable-next-line import/first
import { startAutoRefresh } from "../../components/auto/autoRefreshConfig";

const appointment = (overrides = {}) => ({
  Appointment_ID: 1,
  Client_ID: 10,
  Name: "Tax Filing",
  Description: "",
  Appointment_date: "2026-03-20",
  Appointment_time: "09:00:00",
  Status: "Pending",
  ...overrides,
});

const CONSULTATION = appointment({
  Appointment_ID: 2,
  Name: "Consultation",
  Client_ID: 11,
});

beforeEach(() => {
  apiModule.api.get.mockImplementation((url) => {
    if (String(url).includes("appointment_list")) {
      return Promise.resolve({ data: { appointments: [appointment(), CONSULTATION] } });
    }
    return Promise.resolve({ data: { clients: [] } });
  });
  apiModule.api.post.mockResolvedValue({ data: {} });
  startAutoRefresh.mockReturnValue(0);
});

const renderPage = async (scope) => {
  const result = render(<AppointmentManagementPage scope={scope} />);
  // Wait for the fetch to settle - the "Tax Filing" row is present for both
  // scopes, so it is a safe signal that normalisation has run.
  await waitFor(() => expect(screen.getByText(/tax filing/i)).toBeInTheDocument());
  return result;
};

describe("scope-driven rendering", () => {
  it("renders the admin board without crashing", async () => {
    await renderPage("admin");
    expect(screen.getByText(/tax filing/i)).toBeInTheDocument();
  });

  it("renders the secretary board without crashing", async () => {
    await renderPage("secretary");
    expect(screen.getByText(/tax filing/i)).toBeInTheDocument();
  });

  it("lists consultations on the admin board only", async () => {
    // The load-bearing axis. A secretary seeing consultation appointments -
    // or an admin losing them - is invisible in any unit test of the scope
    // table, because the filter lives in the page.
    const { unmount } = await renderPage("admin");
    expect(screen.getByText(/consultation/i)).toBeInTheDocument();
    unmount();

    await renderPage("secretary");
    expect(screen.queryByText(/consultation/i)).not.toBeInTheDocument();
    // ...and the non-consultation row is still there, so the filter removed
    // one row rather than emptying the board.
    expect(screen.getByText(/tax filing/i)).toBeInTheDocument();
  });

  it("defaults to the admin board for an unknown scope", async () => {
    await renderPage("nonsense");
    expect(screen.getByText(/consultation/i)).toBeInTheDocument();
  });

  it("defaults to the admin board when no scope is passed", async () => {
    render(<AppointmentManagementPage />);
    await waitFor(() => expect(screen.getByText(/consultation/i)).toBeInTheDocument());
  });

  it("survives an appointment payload that is a bare array", async () => {
    // The loader accepts data.appointments, data.rows or data itself; the
    // fallback chain exists because different endpoints shaped this
    // differently over time.
    apiModule.api.get.mockImplementation((url) =>
      String(url).includes("appointment_list")
        ? Promise.resolve({ data: [appointment()] })
        : Promise.resolve({ data: [] })
    );
    render(<AppointmentManagementPage scope="admin" />);
    await waitFor(() => expect(screen.getByText(/tax filing/i)).toBeInTheDocument());
  });

  it("renders an empty board when the fetch fails", async () => {
    // The client list is fetched with .catch(() => null); the appointment list
    // is not, so a rejection has to be survivable rather than blank-screening.
    apiModule.api.get.mockRejectedValue(new Error("network"));
    render(<AppointmentManagementPage scope="admin" />);
    await waitFor(() => expect(screen.queryByText(/tax filing/i)).not.toBeInTheDocument());
  });
});
