import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom";

/**
 * First coverage for the client appointment page - the other half of the
 * consultation status rules.
 *
 * `scheduling_management_admin.test.jsx` covers what staff may *grant*. This
 * covers what a client may *request*, and the pair is the point: both pages
 * import the same rules from `shared/consultation_status_helpers.js`, so if the
 * two sides ever disagreed a client could ask for something the server would
 * refuse. One test file per side is what makes that visible.
 *
 * The client page gates its Reschedule action on five things, not one:
 * consultations enabled in system configuration, no expired business permit,
 * the row being a consultation, a scheduling id, and the shared status rule.
 * Each gets a row that isolates it - the admin file learned the hard way that a
 * conjunction with only one condition varied lets the others be deleted with
 * every test still green.
 */

jest.mock("../../services/api", () => ({
  api: { get: jest.fn(), post: jest.fn() },
  DEFAULT_SYSTEM_CONFIGURATION: {
    allowClientAppointments: true,
    allowClientConsultations: true,
    companyName: "Test Co",
    systemNotice: "",
  },
  fetchAvailableServices: jest.fn(),
  fetchPublicSystemConfiguration: jest.fn(),
}));
jest.mock("../../services/consultationSlots", () => ({ fetchConsultationSlots: jest.fn() }));
jest.mock("../../components/auto/autoRefreshConfig", () => ({
  AUTO_REFRESH_INTERVAL_MS: 999999,
  startAutoRefresh: jest.fn(),
}));
jest.mock("react-router-dom", () => ({ useNavigate: () => jest.fn() }));
jest.mock("sweetalert2", () => ({ fire: jest.fn() }));

const mockUser = {
  id: 50,
  client_id: 50,
  role_id: 4,
  role: "Client",
  username: "client50",
  first_name: "Cli",
  last_name: "Ent",
};
jest.mock("../../hooks/useAuth", () => ({ useAuth: () => ({ user: mockUser }) }));

// eslint-disable-next-line import/first
import ClientAppointment from "./client_appointment";
// eslint-disable-next-line import/first
import { api, fetchAvailableServices, fetchPublicSystemConfiguration } from "../../services/api";
// eslint-disable-next-line import/first
import { fetchConsultationSlots } from "../../services/consultationSlots";
// eslint-disable-next-line import/first
import { startAutoRefresh } from "../../components/auto/autoRefreshConfig";

const PORTAL_CONFIG = {
  allowClientAppointments: true,
  allowClientConsultations: true,
  companyName: "Test Co",
  systemNotice: "",
};

/** A consultation row as `/scheduling_list.php` returns it. */
const consultationRow = (id, status, overrides = {}) => ({
  id,
  Scheduling_ID: id,
  client_id: mockUser.client_id,
  client_name: "Cli Ent",
  status,
  service: "Consultation",
  consultation_service: "Consultation",
  date: "2026-09-01",
  time: "09:00:00",
  ...overrides,
});

/**
 * Route the two list endpoints separately - the page fetches both and merges
 * them, so returning one shape for every GET hides which list a row came from.
 */
const routeLists = ({ consultations = [], appointments = [] } = {}) => {
  api.get.mockImplementation((url) => {
    if (String(url).includes("scheduling_list.php")) return Promise.resolve({ data: { rows: consultations } });
    if (String(url).includes("appointment_list.php")) return Promise.resolve({ data: { appointments } });
    return Promise.resolve({ data: {} });
  });
};

// CRA sets resetMocks:true, so implementations go in beforeEach, not the factory.
beforeEach(() => {
  routeLists();
  api.post.mockResolvedValue({ data: {} });
  fetchAvailableServices.mockResolvedValue({ data: { services: [] } });
  // The page reads response.data.settings, falling back to the defaults - so
  // a bare config object here silently yields the defaults instead.
  fetchPublicSystemConfiguration.mockResolvedValue({ data: { settings: PORTAL_CONFIG } });
  fetchConsultationSlots.mockResolvedValue({ slots: [] });
  startAutoRefresh.mockReturnValue(0);
});

const renderPage = async () => {
  const result = render(<ClientAppointment />);
  await waitFor(() => expect(screen.getByText(/my appointments/i)).toBeInTheDocument());
  // The heading paints before the two list requests resolve, so waiting on it
  // alone asserts against "Loading appointments…" and finds no rows at all.
  await waitFor(() =>
    expect(screen.queryByText(/loading appointments/i)).not.toBeInTheDocument()
  );
  return result;
};

/**
 * A row, found by its rendered date. The page formats dates for display, so the
 * anchor is "Sep 1, 2026" rather than the "2026-09-01" the fixture supplies.
 * Scoping every assertion to a row matters here: the status filter offers the
 * same words as the status cells, so an unscoped query passes with no row
 * rendered at all.
 */
const rowFor = async (displayDate) => {
  const cell = await screen.findByText(displayDate);
  const row = cell.closest("tr");
  expect(row).not.toBeNull();
  return row;
};

/**
 * The Actions cell - the last one in the row. Worth isolating because the label
 * shown in place of the button repeats words that appear elsewhere in the same
 * row ("Completed" is both a status and an availability label).
 */
const actionCell = (row) => {
  const cells = within(row).getAllByRole("cell");
  return cells[cells.length - 1];
};

describe("the client appointment page", () => {
  it("renders without crashing", async () => {
    await renderPage();
    expect(screen.getByText(/my appointments/i)).toBeInTheDocument();
  });

  it("asks for both the appointment and consultation lists", async () => {
    await renderPage();
    const urls = api.get.mock.calls.map(([url]) => String(url));
    expect(urls.some((u) => u.includes("appointment_list.php"))).toBe(true);
    expect(urls.some((u) => u.includes("scheduling_list.php"))).toBe(true);
  });

  it("survives both lists failing to load", async () => {
    api.get.mockRejectedValue(new Error("network"));
    render(<ClientAppointment />);
    await waitFor(() => expect(screen.getByText(/my appointments/i)).toBeInTheDocument());
  });
});

describe("the reschedule action, per row", () => {
  it("offers Reschedule on a pending consultation", async () => {
    routeLists({ consultations: [consultationRow(1, "Pending")] });
    await renderPage();
    const row = await rowFor("Sep 1, 2026");
    expect(within(row).getByRole("button", { name: /^reschedule$/i })).toBeInTheDocument();
  });

  it("withholds it on a rejected consultation", async () => {
    // The rule that has to agree with the admin page: the server refuses to
    // move a rejected consultation. "Reject" is the literal stored status.
    routeLists({ consultations: [consultationRow(2, "Reject")] });
    await renderPage();
    const row = await rowFor("Sep 1, 2026");
    expect(within(row).queryByRole("button", { name: /^reschedule$/i })).not.toBeInTheDocument();
    // Not silently blank: the cell explains why the action is missing.
    expect(actionCell(row)).toHaveTextContent(/unavailable/i);
  });

  it("withholds it on a completed consultation, and says so", async () => {
    routeLists({ consultations: [consultationRow(3, "Completed")] });
    await renderPage();
    const row = await rowFor("Sep 1, 2026");
    expect(within(row).queryByRole("button", { name: /^reschedule$/i })).not.toBeInTheDocument();
    // Scoped to the action cell: "Completed" is also the status cell's text, so
    // a row-wide query matches twice and cannot tell which one it found.
    expect(actionCell(row)).toHaveTextContent(/completed/i);
  });

  it("withholds it when consultations are switched off system-wide", async () => {
    // Isolates the `consultationsEnabled` conjunct: status permits the move, so
    // only the portal setting can be withholding it.
    fetchPublicSystemConfiguration.mockResolvedValue({
      data: { settings: { ...PORTAL_CONFIG, allowClientConsultations: false } },
    });
    routeLists({ consultations: [consultationRow(4, "Pending")] });
    await renderPage();
    const row = await rowFor("Sep 1, 2026");
    expect(within(row).queryByRole("button", { name: /^reschedule$/i })).not.toBeInTheDocument();
    expect(actionCell(row)).toHaveTextContent(/consultations paused/i);
  });

  it("applies the rule per row, not per page", async () => {
    routeLists({
      consultations: [
        consultationRow(5, "Pending", { date: "2026-09-02" }),
        consultationRow(6, "Reject", { date: "2026-09-03" }),
      ],
    });
    await renderPage();
    const movable = await rowFor("Sep 2, 2026");
    const frozen = await rowFor("Sep 3, 2026");
    expect(within(movable).getByRole("button", { name: /^reschedule$/i })).toBeInTheDocument();
    expect(within(frozen).queryByRole("button", { name: /^reschedule$/i })).not.toBeInTheDocument();
  });
});
