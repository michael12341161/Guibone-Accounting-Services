import { countApprovedAppointmentsReadyForTasks } from "./task_attention";

// The number behind two things that have to agree: the Client Appointments
// badge in the sidebar, and the Appointments card on the admin dashboard. Both
// answer "approved client appointments that still need a task", so an
// appointment is counted until somebody creates the task for it and then stops
// being counted - the deduction is the whole point of the card.
//
// Matching an appointment to its task is the part worth pinning. A task created
// through the Client Appointments flow carries "[Appointment_ID] n" in its
// description, but one typed in by hand does not, so there is a second match on
// client + service + date. If either side of that drifts, the card quietly
// over-reports work that is already underway and nothing else goes wrong.

const ACTIVE_CLIENT = { client_id: "7", status: "Active" };

function approvedAppointment(overrides = {}) {
  return {
    id: "31",
    client_id: "7",
    service_name: "Bookkeeping",
    status: "Approved",
    date: "2026-08-20",
    ...overrides,
  };
}

function count({ appointments, tasks = [], clients = [ACTIVE_CLIENT] }) {
  return countApprovedAppointmentsReadyForTasks({ appointments, tasks, clients });
}

describe("countApprovedAppointmentsReadyForTasks", () => {
  it("counts an approved appointment that has no task yet", () => {
    expect(count({ appointments: [approvedAppointment()] })).toBe(1);
  });

  it("deducts the appointment once a task records its id", () => {
    const tasks = [{ id: 5, description: "[Appointment_ID] 31\n[Deadline] 2026-08-20" }];

    expect(count({ appointments: [approvedAppointment()], tasks })).toBe(0);
  });

  it("deducts a task that carries the appointment id as a field", () => {
    const tasks = [{ id: 5, appointment_id: 31 }];

    expect(count({ appointments: [approvedAppointment()], tasks })).toBe(0);
  });

  it("deducts a hand-made task on client, service and date when no id was recorded", () => {
    const tasks = [
      { id: 5, client_id: "7", service_name: "Bookkeeping", deadline: "2026-08-20" },
    ];

    expect(count({ appointments: [approvedAppointment()], tasks })).toBe(0);
  });

  it("still counts a task for the same client on a different date", () => {
    const tasks = [
      { id: 5, client_id: "7", service_name: "Bookkeeping", deadline: "2026-09-01" },
    ];

    expect(count({ appointments: [approvedAppointment()], tasks })).toBe(1);
  });

  it("still counts a task for a different client on the same day", () => {
    const tasks = [
      { id: 5, client_id: "8", service_name: "Bookkeeping", deadline: "2026-08-20" },
    ];

    expect(count({ appointments: [approvedAppointment()], tasks })).toBe(1);
  });

  it("matches services across the spellings the two sides use", () => {
    // The appointment says "Tax Filing (VAT)"; the task's service label is
    // stored differently. Both normalise to the same key, so the appointment
    // is deducted rather than counted twice over.
    const appointments = [approvedAppointment({ service_name: "Tax Filing (VAT)" })];
    const tasks = [{ id: 5, client_id: "7", service_name: "Tax Filing - VAT", deadline: "2026-08-20" }];

    expect(count({ appointments, tasks })).toBe(0);
  });

  it("deducts only the appointment its task belongs to", () => {
    const appointments = [
      approvedAppointment({ id: "31", service_name: "Bookkeeping" }),
      approvedAppointment({ id: "32", service_name: "Auditing" }),
      approvedAppointment({ id: "33", service_name: "Tax Computation" }),
    ];
    const tasks = [{ id: 5, description: "[Appointment_ID] 32" }];

    expect(count({ appointments, tasks })).toBe(2);
  });

  it("ignores appointments that are not approved yet", () => {
    const appointments = [
      approvedAppointment({ id: "31", status: "Pending" }),
      approvedAppointment({ id: "32", status: "Declined" }),
      approvedAppointment({ id: "33", status: "Reschedule" }),
    ];

    expect(count({ appointments })).toBe(0);
  });

  it("ignores appointments belonging to a client who is no longer active", () => {
    const clients = [{ client_id: "7", status: "Inactive" }];

    expect(count({ appointments: [approvedAppointment()], clients })).toBe(0);
  });

  it("ignores rows missing the id, client or service it would be matched on", () => {
    const appointments = [
      approvedAppointment({ id: "" }),
      approvedAppointment({ id: "32", client_id: "" }),
      approvedAppointment({ id: "33", service_name: "" }),
    ];

    expect(count({ appointments })).toBe(0);
  });

  it("returns zero rather than throwing when nothing has loaded", () => {
    // The dashboard renders before its three requests land.
    expect(countApprovedAppointmentsReadyForTasks()).toBe(0);
    expect(countApprovedAppointmentsReadyForTasks({})).toBe(0);
    expect(count({ appointments: [], tasks: [], clients: [] })).toBe(0);
  });

  it("counts an appointment when the task list failed to load", () => {
    // Nothing is known to cancel it out, so it stays in the backlog rather
    // than disappearing from the card.
    expect(count({ appointments: [approvedAppointment()], tasks: [] })).toBe(1);
  });
});
