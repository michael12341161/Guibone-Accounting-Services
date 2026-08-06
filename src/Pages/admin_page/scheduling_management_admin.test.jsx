import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom";

/**
 * First coverage for the admin scheduling board.
 *
 * This page had no test at all until the consultation status rules were pulled
 * out of it into `shared/consultation_status_helpers.js`. Those rules now have
 * 38 tests of their own, but a helper test cannot see whether the page still
 * *uses* them correctly - the import is aliased to the page's original local
 * name (`normalizeStatus`, `REJECTED_STATUS_KEYS`) precisely so no call site had
 * to change, and an aliased import that resolves to the wrong thing fails at
 * runtime, not at build time.
 *
 * So the assertions here are about the rules as the page applies them: which
 * rows offer a Reschedule action. That is the decision the shared module exists
 * to keep in step with the client-facing page, and it is the one a regression
 * would show up in first.
 */

jest.mock("../../services/api", () => ({ api: { get: jest.fn(), post: jest.fn() } }));
jest.mock("../../services/consultationSlots", () => ({
  fetchConsultationSlots: jest.fn(),
  saveConsultationSlots: jest.fn(),
}));
jest.mock("../../components/auto/autoRefreshConfig", () => ({
  AUTO_REFRESH_INTERVAL_MS: 999999,
  startAutoRefresh: jest.fn(),
}));

// role_id 1 short-circuits hasFeatureActionAccess, so every row action renders
// and the status rules are the only thing deciding what is offered.
jest.mock("../../hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: 1, role_id: 1, role: "Admin", username: "admin" } }),
}));
jest.mock("../../context/ModulePermissionsContext", () => ({
  useModulePermissions: () => ({ permissions: {} }),
}));
jest.mock("sweetalert2", () => ({ fire: jest.fn() }));

// eslint-disable-next-line import/first
import SchedulingManagementAdmin from "./scheduling_management_admin";
// eslint-disable-next-line import/first
import { api } from "../../services/api";
// eslint-disable-next-line import/first
import { fetchConsultationSlots } from "../../services/consultationSlots";
// eslint-disable-next-line import/first
import { startAutoRefresh } from "../../components/auto/autoRefreshConfig";
// eslint-disable-next-line import/first
import Swal from "sweetalert2";

const consultationRow = (id, name, status) => ({
  consultation_id: id,
  id,
  // Required: the page also refuses to reschedule a consultation with no client
  // (`!!row.clientId`). Omitting it disables the action for a reason that has
  // nothing to do with status, which made the rejected-row test below pass
  // vacuously until this was added.
  client_id: 100 + id,
  client_name: name,
  status,
  record_kind: "consultation",
  consultation_service: "Consultation",
  date: "2026-09-01",
  time: "09:00:00",
});

// CRA sets resetMocks:true, so implementations go in beforeEach, not the factory.
beforeEach(() => {
  api.get.mockResolvedValue({ data: { rows: [] } });
  api.post.mockResolvedValue({ data: {} });
  fetchConsultationSlots.mockResolvedValue({ slots: [] });
  startAutoRefresh.mockReturnValue(0);
  Swal.fire.mockResolvedValue({ isConfirmed: false });
});

const renderBoard = async (rows = []) => {
  // The page reads res.data.rows (then .scheduling, then the body as an array).
  api.get.mockResolvedValue({ data: { rows } });
  const result = render(<SchedulingManagementAdmin />);
  await waitFor(() =>
    expect(screen.getByPlaceholderText(/search consultation/i)).toBeInTheDocument()
  );
  return result;
};

describe("the admin scheduling board", () => {
  it("renders without crashing", async () => {
    await renderBoard();
    // "Consultation Requests" appears as both the card title and a tab label.
    expect(screen.getAllByText(/consultation requests/i).length).toBeGreaterThanOrEqual(1);
  });

  it("loads the consultation list on mount", async () => {
    await renderBoard();
    expect(api.get).toHaveBeenCalledWith("/scheduling_list.php");
  });

  it("survives a list that fails to load", async () => {
    api.get.mockRejectedValue(new Error("network"));
    render(<SchedulingManagementAdmin />);
    await waitFor(() =>
      expect(screen.getByPlaceholderText(/search consultation/i)).toBeInTheDocument()
    );
  });

  it("enables Reschedule on a pending request", async () => {
    // The action is always rendered when the user holds the permission; the
    // status rule decides whether it is usable. Asserting the disabled state is
    // therefore the assertion that tracks the rule.
    await renderBoard([consultationRow(1, "Ana Reyes", "Pending")]);
    expect(await screen.findByText("Ana Reyes")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /reschedule ana reyes/i })).toBeEnabled();
  });

  it("disables Reschedule on a rejected request", async () => {
    // The rule the shared module carries: the server refuses to move a rejected
    // consultation, so offering it would accept a request in the UI that is
    // then quietly turned down. "Reject" is the literal stored status name.
    await renderBoard([consultationRow(2, "Ben Cruz", "Reject")]);
    expect(await screen.findByText("Ben Cruz")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /reschedule ben cruz/i })).toBeDisabled();
  });

  it("applies the rule per row, not per board", async () => {
    // A mixed list is the case a status check applied to the wrong row would
    // break, and it is the realistic one.
    await renderBoard([
      consultationRow(3, "Cara Lim", "Pending"),
      consultationRow(4, "Dan Uy", "Reject"),
    ]);
    expect(await screen.findByText("Cara Lim")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /reschedule cara lim/i })).toBeEnabled();
    expect(screen.getByRole("button", { name: /reschedule dan uy/i })).toBeDisabled();
  });

  it("disables Reschedule on a row with no client, whatever its status", async () => {
    // A second, independent guard: rescheduling posts a client id, so a row
    // without one cannot be moved even though its status permits it. Added
    // because a mutation removing `!!row.clientId` passed every other test here
    // - every fixture had a client, so nothing exercised the guard.
    const orphan = { ...consultationRow(6, "Fay Ong", "Pending"), client_id: null };
    await renderBoard([orphan]);
    expect(await screen.findByText("Fay Ong")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /reschedule fay ong/i })).toBeDisabled();
  });

  it("shows the stored 'Reject' row using the word the rest of the UI uses", async () => {
    // normalizeStatus is imported aliased from the shared module; if that alias
    // ever resolved to the wrong export this is what would change.
    await renderBoard([consultationRow(5, "Eve Tan", "Reject")]);
    const cell = await screen.findByText("Eve Tan");
    // Scoped to the row: the status filter dropdown also offers "Rejected", so
    // an unscoped query would pass without the row rendering anything at all.
    const row = cell.closest("tr");
    expect(row).not.toBeNull();
    expect(within(row).getByText(/rejected/i)).toBeInTheDocument();
  });
});
