import { firstNonEmptyString } from "../../utils/descriptionMeta";
import { formatReportDate as formatDate, normalizeTaskStatus } from "../../utils/reports";

// Field resolvers shared by the report pages. Backend list endpoints return the
// same records under several column spellings, so every value goes through a
// tolerant lookup before it reaches a table cell or an export.

export const ALL_WORK_EMPLOYEES = "all";
export const ALL_WORK_SERVICES = "all";
export const ALL_WORK_STATUSES = "all";
export const ALL_PAYMENT_STATUSES = "all";
export const ALL_APPOINTMENT_STATUSES = "all";
export const ALL_CLIENT_APPROVALS = "all";
export const ALL_EMPLOYEE_STATUSES = "all";

export const CLIENT_APPROVAL_COLORS = {
  Approved: "#10b981",
  Pending: "#f59e0b",
  Rejected: "#f43f5e",
  Other: "#94a3b8",
};

export const ROLE_COLORS = {
  Admin: "#6366f1",
  Secretary: "#0ea5e9",
  Accountant: "#10b981",
  Other: "#94a3b8",
};

export const PAYMENT_STATUS_COLORS = {
  Paid: "#10b981",
  Processing: "#0ea5e9",
  Penalty: "#f43f5e",
  Pending: "#f59e0b",
  Other: "#94a3b8",
};

export const MONTHLY_REGISTRATION_BAR_COLOR = "#4f46e5";

export const WORK_STATUS_OPTIONS = [
  { value: ALL_WORK_STATUSES, label: "All statuses" },
  { value: "Completed", label: "Completed" },
  { value: "In Progress", label: "In Progress" },
  { value: "Not Started", label: "Not Started" },
  { value: "Incomplete", label: "Incomplete" },
  { value: "Overdue", label: "Overdue" },
  { value: "Declined", label: "Declined" },
];

// The workload report only ever lists open work, so completed is not offered.
export const OPEN_WORK_STATUS_OPTIONS = WORK_STATUS_OPTIONS.filter(
  (option) => option.value !== "Completed"
);

// Mirrors the four payment reports the admin page exposed, plus an "all" entry.
export const PAYMENT_STATUS_OPTIONS = [
  { value: ALL_PAYMENT_STATUSES, label: "All payment statuses" },
  { value: "Pending", label: "Pending" },
  { value: "Processing", label: "Processing" },
  { value: "Paid", label: "Paid" },
  { value: "Penalty", label: "Penalty" },
];

// Buckets `normalizeReportAppointmentStatus` folds appointments and
// consultations into.
export const APPOINTMENT_STATUS_OPTIONS = [
  { value: ALL_APPOINTMENT_STATUSES, label: "All statuses" },
  { value: "Approved", label: "Approved" },
  { value: "Pending", label: "Pending" },
  { value: "Completed", label: "Completed" },
  { value: "Declined", label: "Declined" },
];

export const CLIENT_APPROVAL_OPTIONS = [
  { value: ALL_CLIENT_APPROVALS, label: "All approval statuses" },
  { value: "Approved", label: "Approved" },
  { value: "Pending", label: "Pending" },
  { value: "Rejected", label: "Rejected" },
];

export const EMPLOYEE_STATUS_OPTIONS = [
  { value: ALL_EMPLOYEE_STATUSES, label: "All statuses" },
  { value: "Active", label: "Active" },
  { value: "Inactive", label: "Inactive" },
  { value: "Resigned", label: "Resigned" },
];

export function normalizePaymentStatus(statusRaw) {
  const raw = String(statusRaw || "").trim();
  const status = raw.toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");

  if (status === "paid") return "Paid";
  if (status === "processing") return "Processing";
  if (status === "penalty") return "Penalty";
  if (status === "due today" || status === "duetoday") return "Due Today";
  if (status === "last day extension" || status === "lastdayextension") return "Last Day Extension";
  if (status === "reject" || status === "rejected" || status === "declined") return "Reject";
  if (status === "pending" || status === "not started" || status === "") return "Pending";

  return raw || "Other";
}

export function normalizeRoleLabel(user) {
  const role = firstNonEmptyString(user?.role, user?.Role, user?.role_name, user?.Role_name).toLowerCase();
  const roleId = Number(user?.role_id ?? user?.Role_id ?? user?.Role_ID ?? user?.roleId ?? 0);
  if (role.includes("admin") || roleId === 1) return "Admin";
  if (role.includes("secretary") || roleId === 2) return "Secretary";
  if (role.includes("accountant") || roleId === 3) return "Accountant";
  if (role.includes("client") || roleId === 4) return "Client";
  return "Other";
}

export function normalizeApprovalLabel(client) {
  const status = String(client?.approval_status || client?.status || "").trim().toLowerCase();
  if (status.includes("approved") || status === "active") return "Approved";
  if (status.includes("reject") || status.includes("declined")) return "Rejected";
  if (status.includes("pending") || status === "") return "Pending";
  return "Other";
}

export function joinPersonName(parts) {
  return parts.filter(Boolean).join(" ").trim() || "—";
}

export function composePersonName(parts) {
  return parts
    .map((part) => String(part ?? "").trim())
    .filter(Boolean)
    .join(" ")
    .trim();
}

export function normalizeReportValue(value, fallback = "-") {
  const normalized = String(value ?? "").trim();
  if (!normalized || normalized === "--" || normalized === "—" || normalized === "â€”") {
    return fallback;
  }
  return normalized;
}

export function resolveClientDisplayName(client) {
  const composedName = composePersonName([
    client?.first_name || client?.First_name || client?.First_Name,
    client?.middle_name || client?.Middle_name || client?.Middle_Name,
    client?.last_name || client?.Last_name || client?.Last_Name,
  ]);

  return normalizeReportValue(
    firstNonEmptyString(
      client?.client_name,
      client?.Client_name,
      composedName,
      client?.username,
      client?.email,
      client?.user_email,
      client?.Email
    ),
    `Client #${client?.id ?? client?.client_id ?? client?.Client_ID ?? "?"}`
  );
}

export function resolveClientEmail(client) {
  return normalizeReportValue(
    firstNonEmptyString(client?.email, client?.Email, client?.user_email, client?.User_email)
  );
}

export function resolveClientBusinessName(client) {
  return normalizeReportValue(
    firstNonEmptyString(
      client?.business_name,
      client?.Business_Name,
      client?.business_trade_name,
      client?.business_brand,
      client?.business_type,
      client?.Business_type
    )
  );
}

export function resolveEmployeeDisplayName(user) {
  const profileName = composePersonName([
    user?.first_name || user?.First_name || user?.First_Name,
    user?.middle_name || user?.Middle_name || user?.Middle_Name,
    user?.last_name || user?.Last_name || user?.Last_Name,
  ]);
  const employeeName = composePersonName([
    user?.employee_first_name,
    user?.employee_middle_name,
    user?.employee_last_name,
  ]);

  return normalizeReportValue(
    firstNonEmptyString(profileName, employeeName, user?.username, user?.email, user?.Email),
    `User #${user?.id ?? user?.user_id ?? user?.User_ID ?? "?"}`
  );
}

export function resolveEmployeeUsername(user) {
  return normalizeReportValue(firstNonEmptyString(user?.username, user?.Username));
}

export function resolveEmployeeEmail(user) {
  return normalizeReportValue(firstNonEmptyString(user?.email, user?.Email, user?.user_email, user?.User_email));
}

export function resolveEmployeeRole(user) {
  const normalizedRole = normalizeRoleLabel(user);
  if (normalizedRole !== "Other") {
    return normalizedRole;
  }

  return normalizeReportValue(firstNonEmptyString(user?.role, user?.Role, user?.role_name, user?.Role_name), "Other");
}

// Mirrors `resolveUserStatus` in user management: the status name when the API
// sends one, otherwise the employment status id the `status` table keys on.
export function resolveEmployeeStatus(user) {
  const direct = String(user?.employee_status || user?.status || "").trim();
  if (direct) {
    const normalized = direct.toLowerCase();
    if (normalized === "active") return "Active";
    if (normalized === "inactive") return "Inactive";
    if (normalized === "resigned") return "Resigned";
    return direct;
  }

  const statusId = Number(user?.employee_status_id ?? user?.status_id ?? 0);
  if (statusId === 1 || statusId === 3) return "Active";
  if (statusId === 2 || statusId === 4) return "Inactive";
  if (statusId === 5) return "Resigned";

  return user?.id ? "Active" : "-";
}

// Staff accounts only carry the account creation timestamp, so that is the date
// the employee report windows on.
export function resolveEmployeeCreatedAt(user) {
  return firstNonEmptyString(
    user?.created_at,
    user?.Created_at,
    user?.createdAt,
    user?.date_created,
    user?.registered_at
  );
}

export function resolveUserId(user) {
  const id = Number(user?.id ?? user?.user_id ?? user?.User_ID ?? user?.User_id ?? 0);
  return Number.isFinite(id) && id > 0 ? String(id) : "";
}

export function resolveTaskAssigneeId(task) {
  const id = Number(task?.accountant_id ?? task?.User_ID ?? task?.user_id ?? 0);
  return Number.isFinite(id) && id > 0 ? String(id) : "";
}

export function resolveTaskAssigneeName(task, employeeNameById = new Map()) {
  const id = resolveTaskAssigneeId(task);
  const employeeName = id ? employeeNameById.get(id) : "";
  return normalizeReportValue(
    firstNonEmptyString(employeeName, task?.accountant_name, task?.assigned_to, task?.assignee_name),
    "Unassigned"
  );
}

export function resolveTaskEmployeeFilterValue(task) {
  const id = resolveTaskAssigneeId(task);
  if (id) return `id:${id}`;

  const name = resolveTaskAssigneeName(task);
  if (name === "Unassigned") return "unassigned";
  return `name:${name.toLowerCase()}`;
}

export function resolveTaskServiceName(task) {
  return normalizeReportValue(
    firstNonEmptyString(task?.service_name, task?.service, task?.service_label, task?.raw_service_name),
    "Unspecified"
  );
}

// The task list keys services by id, but older records only carry the name, so
// the filter value falls back to it the way the employee filter does.
export function resolveTaskServiceFilterValue(task) {
  const id = Number(task?.service_id ?? task?.Services_type_Id ?? 0);
  if (Number.isFinite(id) && id > 0) return `id:${id}`;

  const name = resolveTaskServiceName(task);
  if (name === "Unspecified") return "unspecified";
  return `name:${name.toLowerCase()}`;
}

export function buildTaskReportRows(taskList, employeeNameById = new Map(), statusLabelByTask = null) {
  return taskList.map((task, idx) => ({
    id: String(task?.id ?? task?.task_id ?? `task-${idx}`),
    task: task?.title || task?.name || "-",
    client: task?.client_name || "-",
    service: task?.service_name || task?.service || "-",
    status: typeof statusLabelByTask === "function" ? statusLabelByTask(task) : normalizeTaskStatus(task?.status),
    due: formatDate(task?.due_date || task?.deadline),
    assignee: resolveTaskAssigneeName(task, employeeNameById),
  }));
}

export function resolvePaymentStatus(appointment) {
  const payment = appointment?.payment && typeof appointment.payment === "object" ? appointment.payment : {};
  return normalizePaymentStatus(
    firstNonEmptyString(
      appointment?.payment_status_name,
      appointment?.payment_status,
      payment?.status_name,
      payment?.status
    )
  );
}

export function resolvePaymentDate(appointment) {
  const payment = appointment?.payment && typeof appointment.payment === "object" ? appointment.payment : {};
  return firstNonEmptyString(
    appointment?.payment_date,
    payment?.date,
    appointment?.date,
    appointment?.Date,
    appointment?.created_at,
    appointment?.createdAt
  );
}

export function buildPaymentReportRows(appointmentsForReport) {
  return appointmentsForReport.map((appointment, idx) => {
    const payment = appointment?.payment && typeof appointment.payment === "object" ? appointment.payment : {};
    const appointmentId = appointment?.Appointment_ID ?? appointment?.appointment_id ?? appointment?.id ?? idx;

    return {
      id: String(payment?.id ?? `payment-${appointmentId}-${idx}`),
      client: appointment?.client_name || appointment?.Client_name || "-",
      service: appointment?.service_name || appointment?.service || appointment?.Name || "Appointment",
      appointmentDate: formatDate(appointment?.date || appointment?.Date),
      paymentDate: formatDate(resolvePaymentDate(appointment)),
      method: normalizeReportValue(
        firstNonEmptyString(appointment?.payment_method_name, payment?.payment_method_name),
        "-"
      ),
      reference: normalizeReportValue(
        firstNonEmptyString(appointment?.payment_reference_number, payment?.reference_number),
        "-"
      ),
      status: resolvePaymentStatus(appointment),
    };
  });
}

// Staff directory used by the employee and workload reports: everyone except
// clients and admins, matching what the admin report showed.
export function selectTeamMembers(users) {
  return (Array.isArray(users) ? users : []).filter((user) => {
    const roleLabel = normalizeRoleLabel(user);
    return roleLabel !== "Client" && roleLabel !== "Admin";
  });
}

export function buildEmployeeNameById(teamMembers) {
  const names = new Map();
  (Array.isArray(teamMembers) ? teamMembers : []).forEach((user) => {
    const id = resolveUserId(user);
    if (id) {
      names.set(id, resolveEmployeeDisplayName(user));
    }
  });
  return names;
}

// Turns a `{ label: count }` tally into the `{ name, value }` shape the charts
// expect, dropping empty buckets so the legend stays meaningful.
export function toChartSeries(counts) {
  return Object.entries(counts)
    .filter(([, value]) => value > 0)
    .map(([name, value]) => ({ name, value }));
}
