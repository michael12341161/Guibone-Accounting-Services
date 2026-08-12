// Chart palettes and bucketing shared by the admin dashboard and the custom-role
// workspace dashboard. Both boards answer the same questions from the same
// endpoints, so a status that is amber on one and rose on the other - or counted
// one way here and another way there - is a bug waiting to be reported as
// "the numbers do not match".

import {
  isActiveClientRecord,
  isOpenAppointmentRecord,
  isSameDashboardDate,
  normalizeDashboardStatus,
} from "./dashboard_counts";

// Keyed lowercase so a role stored as "admin" or "Admin" resolves the same.
export const ROLE_COLORS = {
  admin: "#6366f1",
  secretary: "#0ea5e9",
  accountant: "#10b981",
  worker: "#f59e0b",
  client: "#8b5cf6",
  other: "#94a3b8",
};

export const APPROVAL_COLORS = {
  Approved: "#10b981",
  Pending: "#f59e0b",
  Rejected: "#f43f5e",
  Other: "#94a3b8",
};

// Sky for Reschedule matches the badge on the appointment pages, so one status
// keeps one colour across the app.
export const APPOINTMENT_STATUS_COLORS = {
  Pending: "#f59e0b",
  Approved: "#10b981",
  Rejected: "#f43f5e",
  Reschedule: "#0ea5e9",
  Completed: "#6366f1",
};

// Missing is grey rather than red: a client with no permit yet is a to-do, while
// an expired one is a compliance problem that already happened.
export const BUSINESS_PERMIT_COLORS = {
  Registered: "#10b981",
  Expired: "#f43f5e",
  Missing: "#94a3b8",
};

// The six values `normalizeTaskStatus` in task_list.php can return, in workflow
// order rather than by count, so the bars do not jump around between refreshes.
export const TASK_STATUS_ORDER = [
  "Not Started",
  "In Progress",
  "Overdue",
  "Incomplete",
  "Completed",
  "Declined",
];

export const TASK_STATUS_COLORS = {
  "Not Started": "#94a3b8",
  "In Progress": "#0ea5e9",
  Overdue: "#f43f5e",
  Incomplete: "#f59e0b",
  Completed: "#10b981",
  Declined: "#64748b",
};

export const CLIENT_MONTH_BAR_COLORS = { Other: "#6366f1" };
export const CLIENT_MONTHS_TO_SHOW = 12;

export const TASK_WINDOW_COLORS = {
  Today: "#6366f1",
  "This Week": "#0ea5e9",
  Other: "#94a3b8",
};

export const PRIORITY_COLORS = {
  High: "#f43f5e",
  Medium: "#f59e0b",
  Low: "#10b981",
  Other: "#94a3b8",
};

export const SERVICE_USAGE_PALETTE = [
  "#6366f1",
  "#0ea5e9",
  "#10b981",
  "#f59e0b",
  "#f43f5e",
  "#8b5cf6",
  "#14b8a6",
  "#22c55e",
  "#eab308",
  "#ec4899",
  "#64748b",
  "#a855f7",
];

const toEntries = (counts) => Object.entries(counts).map(([name, value]) => ({ name, value }));

export function buildClientApprovalBreakdown(clients) {
  const counts = { Approved: 0, Pending: 0, Rejected: 0, Other: 0 };
  (clients || []).forEach((client) => {
    const raw = String(client?.approval_status || client?.status || "").toLowerCase();
    if (raw.includes("approved")) counts.Approved += 1;
    else if (raw.includes("rejected") || raw.includes("declined")) counts.Rejected += 1;
    else if (raw.includes("pending") || raw === "") counts.Pending += 1;
    else counts.Other += 1;
  });
  return toEntries(counts);
}

export function buildAppointmentStatusBreakdown(appointments) {
  const counts = { Pending: 0, Approved: 0, Rejected: 0, Reschedule: 0, Completed: 0 };
  (appointments || []).forEach((appointment) => {
    const status = normalizeDashboardStatus(
      appointment?.status ||
        appointment?.Status ||
        appointment?.appointment_status ||
        appointment?.Status_name
    );

    if (["approved", "active", "confirmed", "in progress", "started"].includes(status)) {
      counts.Approved += 1;
    } else if (["declined", "reject", "rejected", "cancelled", "canceled"].includes(status)) {
      counts.Rejected += 1;
    } else if (["reschedule", "rescheduled"].includes(status)) {
      counts.Reschedule += 1;
    } else if (["completed", "done"].includes(status)) {
      counts.Completed += 1;
    } else {
      counts.Pending += 1;
    }
  });
  return toEntries(counts);
}

/**
 * Expired wins over registered: a client whose permit lapsed has one on file,
 * but counting them as compliant is how a lapse goes unnoticed.
 *
 * @param {object[]} activeClients already filtered with isActiveClientRecord
 * @param {(client: object) => boolean} hasPermit permit predicate
 */
export function buildBusinessPermitBreakdown(activeClients, hasPermit) {
  const counts = { Registered: 0, Expired: 0, Missing: 0 };
  (activeClients || []).forEach((client) => {
    if (!hasPermit(client)) {
      counts.Missing += 1;
    } else if (client?.has_expired_business_permit) {
      counts.Expired += 1;
    } else {
      counts.Registered += 1;
    }
  });
  return toEntries(counts);
}

export function buildTaskStatusBreakdown(tasks) {
  const counts = new Map(TASK_STATUS_ORDER.map((name) => [name, 0]));
  (tasks || []).forEach((task) => {
    const raw = String(task?.status || task?.Status || task?.status_name || "").trim();
    const label = TASK_STATUS_ORDER.find(
      (name) => normalizeDashboardStatus(name) === normalizeDashboardStatus(raw)
    );
    const key = label || "Not Started";
    counts.set(key, (counts.get(key) || 0) + 1);
  });
  return TASK_STATUS_ORDER.map((name) => ({ name, value: counts.get(name) || 0 }));
}

export function buildClientMonthlyBreakdown(clients, monthsToShow = CLIENT_MONTHS_TO_SHOW) {
  const now = new Date();
  const monthList = [];
  for (let i = monthsToShow - 1; i >= 0; i -= 1) {
    monthList.push(new Date(now.getFullYear(), now.getMonth() - i, 1));
  }

  const monthKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
  const monthCounts = new Map(monthList.map((date) => [monthKey(date), 0]));

  (clients || []).filter(isActiveClientRecord).forEach((client) => {
    const raw = client?.registered_at || client?.registeredAt || client?.created_at || client?.createdAt;
    if (!raw) return;
    const date = new Date(String(raw));
    if (Number.isNaN(date.getTime())) return;
    const key = monthKey(date);
    if (monthCounts.has(key)) {
      monthCounts.set(key, (monthCounts.get(key) || 0) + 1);
    }
  });

  return monthList.map((date) => ({
    name: date.toLocaleDateString(undefined, { month: "short", year: "2-digit" }),
    value: monthCounts.get(monthKey(date)) || 0,
  }));
}

/**
 * The chart used to bucket into five hard-coded roles and drop whatever did not
 * match into an "Other" bucket that was then filtered out, so users on a custom
 * role were counted nowhere and the role never showed. Now every role name is
 * its own bar.
 *
 * @param {object[]} activeUsers already filtered with isActiveEmployeeRecord
 * @param {object[]} roles the role catalogue, so a role with nobody assigned to
 *   it still starts at zero and is visible. Pass nothing to chart only the roles
 *   found on users.
 */
export function buildRoleBreakdown(activeUsers, roles = []) {
  // Lowercased name -> the label to display, so "Admin" and "admin" on
  // different records collapse into one bar.
  const roleLabels = new Map();
  (roles || []).forEach((role) => {
    if (role?.disabled) return;
    const label = String(role?.name || "").trim();
    if (label) roleLabels.set(label.toLowerCase(), label);
  });

  const roleCounts = new Map();
  roleLabels.forEach((label) => roleCounts.set(label, 0));

  (activeUsers || []).forEach((user) => {
    const raw = String(
      user?.role || user?.Role || user?.role_name || user?.user_type || user?.position || ""
    ).trim();
    if (!raw) return;
    const key = raw.toLowerCase();
    // A role still assigned to someone but missing from the catalogue (renamed,
    // disabled, or the request failed) still gets a bar rather than being dropped.
    const label = roleLabels.get(key) || raw;
    if (!roleLabels.has(key)) roleLabels.set(key, label);
    roleCounts.set(label, (roleCounts.get(label) || 0) + 1);
  });

  return Array.from(roleCounts.entries())
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
}

export function buildRoleColors(roleBreakdown) {
  const colors = {};
  (roleBreakdown || []).forEach((item) => {
    const name = String(item?.name || "");
    const known = ROLE_COLORS[name.toLowerCase()];
    if (known) {
      colors[name] = known;
      return;
    }
    // Derived from the name, not the position, so a custom role keeps the same
    // colour when the bars re-sort as counts change.
    let hash = 0;
    for (let i = 0; i < name.length; i += 1) {
      hash = (hash * 31 + name.charCodeAt(i)) % 100003;
    }
    colors[name] = SERVICE_USAGE_PALETTE[hash % SERVICE_USAGE_PALETTE.length];
  });
  colors.Other = ROLE_COLORS.other;
  return colors;
}

const resolveServiceName = (task) =>
  String(task?.service_name || task?.service || task?.Service_name || task?.Name || "").trim() || "Other";

/** Task count per service - how much work each service is generating. */
export function buildServiceUsageBreakdown(openTasks) {
  const counts = new Map();
  (openTasks || []).forEach((task) => {
    const name = resolveServiceName(task);
    counts.set(name, (counts.get(name) || 0) + 1);
  });
  return Array.from(counts.entries())
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);
}

/**
 * Unique clients per service - deliberately not the same question as
 * buildServiceUsageBreakdown: one client with eight tasks is eight units of work
 * but a single client.
 */
export function buildClientsPerService(openTasks) {
  const serviceMap = new Map();
  (openTasks || []).forEach((task) => {
    const service = resolveServiceName(task);
    const clientKey = task?.client_id ?? task?.client_name ?? task?.client ?? "Unknown";
    if (!serviceMap.has(service)) {
      serviceMap.set(service, new Set());
    }
    if (clientKey !== null && clientKey !== undefined && String(clientKey).trim() !== "") {
      serviceMap.get(service).add(String(clientKey));
    }
  });
  return Array.from(serviceMap.entries())
    .map(([name, set]) => ({ name, value: set.size }))
    .sort((a, b) => b.value - a.value);
}

export function buildTasksByWindow(openTasks) {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const startOfWeek = new Date(startOfToday);
  startOfWeek.setDate(startOfToday.getDate() - startOfToday.getDay());
  const endOfWeek = new Date(startOfWeek);
  endOfWeek.setDate(startOfWeek.getDate() + 7);

  let todayCount = 0;
  let weekCount = 0;

  (openTasks || []).forEach((task) => {
    const raw = task?.due_date || task?.deadline || task?.Date || task?.date || "";
    if (!raw) return;
    const date = new Date(String(raw));
    if (Number.isNaN(date.getTime())) return;
    if (date >= startOfToday && date < endOfToday) {
      todayCount += 1;
    }
    if (date >= startOfWeek && date < endOfWeek) {
      weekCount += 1;
    }
  });

  return [
    { name: "Today", value: todayCount },
    { name: "This Week", value: weekCount },
  ];
}

const PRIORITY_LABELS = {
  high: "High",
  urgent: "High",
  medium: "Medium",
  normal: "Medium",
  low: "Low",
};

// Priority is not a column: the task pages keep it as a "[Priority] High" line
// inside the description, so it has to be read back out of the text.
function extractPriorityFromDescription(description) {
  const match = String(description || "").match(/^\s*\[Priority\]\s*(.+?)\s*$/im);
  return match?.[1]?.trim() || "";
}

export function buildPriorityMix(openTasks) {
  const counts = { High: 0, Medium: 0, Low: 0, Other: 0 };
  (openTasks || []).forEach((task) => {
    const raw =
      task?.priority || task?.task_priority || task?.level || extractPriorityFromDescription(task?.description);
    const label = PRIORITY_LABELS[String(raw || "").trim().toLowerCase()] || "Other";
    counts[label] += 1;
  });
  return toEntries(counts);
}

const appointmentDate = (appointment) =>
  appointment?.date || appointment?.Date || appointment?.appointment_date || appointment?.Appointment_date;

export function buildTodaysAppointmentStats(appointments) {
  const stats = { total: 0, pending: 0, approved: 0, declined: 0, reschedule: 0, completed: 0 };
  const todays = (appointments || []).filter((appointment) => isSameDashboardDate(appointmentDate(appointment)));

  todays.forEach((appointment) => {
    const status = normalizeDashboardStatus(
      appointment?.status ||
        appointment?.Status ||
        appointment?.appointment_status ||
        appointment?.Status_name
    );

    if (["approved", "active", "confirmed", "in progress", "started"].includes(status)) {
      stats.approved += 1;
    } else if (["declined", "reject", "rejected", "cancelled", "canceled"].includes(status)) {
      stats.declined += 1;
    } else if (["reschedule", "rescheduled"].includes(status)) {
      // Counted on its own rather than falling through to pending: a rescheduled
      // request carries a new date and still needs a decision.
      stats.reschedule += 1;
    } else if (["completed", "done"].includes(status)) {
      stats.completed += 1;
    } else {
      stats.pending += 1;
    }
  });

  stats.total = todays.filter(isOpenAppointmentRecord).length;
  return stats;
}

export const DEADLINE_OUTLOOK_ORDER = ["Overdue", "Due Today", "Due Soon", "Later", "No Deadline"];

export const DEADLINE_OUTLOOK_COLORS = {
  Overdue: "#f43f5e",
  "Due Today": "#f59e0b",
  "Due Soon": "#0ea5e9",
  Later: "#10b981",
  "No Deadline": "#94a3b8",
};

export const WORK_PROGRESS_ORDER = ["Not Started", "In Progress", "Awaiting Review"];

export const WORK_PROGRESS_COLORS = {
  "Not Started": "#94a3b8",
  "In Progress": "#0ea5e9",
  "Awaiting Review": "#f59e0b",
};

/**
 * Deadline pressure across open work, which is the accountant's real queue:
 * status says what a task *is*, this says what has to be touched first.
 *
 * "Due Soon" is anything inside a week - wider than getTaskDeadlineState's
 * one-day `isNearDeadline`, which is tuned for nagging badges rather than for a
 * chart that has to fill a bar.
 */
export function buildDeadlineOutlook(openTasks, deadlineState) {
  const counts = new Map(DEADLINE_OUTLOOK_ORDER.map((name) => [name, 0]));

  (openTasks || []).forEach((task) => {
    const state = deadlineState(task);
    if (!state?.dueDate) {
      counts.set("No Deadline", counts.get("No Deadline") + 1);
      return;
    }

    if (state.isOverdue) counts.set("Overdue", counts.get("Overdue") + 1);
    else if (state.isDueToday) counts.set("Due Today", counts.get("Due Today") + 1);
    else if (Number(state.diffDays) <= 7) counts.set("Due Soon", counts.get("Due Soon") + 1);
    else counts.set("Later", counts.get("Later") + 1);
  });

  return DEADLINE_OUTLOOK_ORDER.map((name) => ({ name, value: counts.get(name) || 0 }));
}

// Progress is kept as a "[Progress] 60" line in the task description, the same
// place the task pages read and write it.
export function readTaskProgress(task) {
  const match = String(task?.description || "").match(/^\s*\[Progress\]\s*(\d+(?:\.\d+)?)\s*$/im);
  const parsed = Number(match?.[1]);
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, Math.min(100, parsed));
}

export function buildAverageProgress(openTasks) {
  const tasks = openTasks || [];
  if (tasks.length === 0) return 0;
  const total = tasks.reduce((sum, task) => sum + readTaskProgress(task), 0);
  return Math.round(total / tasks.length);
}

/**
 * Progress buckets, which answer a different question from status: a task can
 * sit at "In Progress" for a week at 10% or at 100% waiting on a review, and the
 * status label reads the same either way.
 */
export function buildWorkProgressBreakdown(openTasks) {
  const counts = { "Not Started": 0, "In Progress": 0, "Awaiting Review": 0 };
  (openTasks || []).forEach((task) => {
    const progress = readTaskProgress(task);
    if (progress >= 100) counts["Awaiting Review"] += 1;
    else if (progress > 0) counts["In Progress"] += 1;
    else counts["Not Started"] += 1;
  });
  return WORK_PROGRESS_ORDER.map((name) => ({ name, value: counts[name] }));
}

/** Top clients by open work, so a lopsided load is visible at a glance. */
export function buildWorkloadByClient(openTasks, limit = 8) {
  const counts = new Map();
  (openTasks || []).forEach((task) => {
    const name = String(task?.client_name || task?.client || "").trim() || "Unassigned";
    counts.set(name, (counts.get(name) || 0) + 1);
  });

  return Array.from(counts.entries())
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name))
    .slice(0, limit);
}

export function buildPaletteColors(breakdown, palette = SERVICE_USAGE_PALETTE) {
  const colors = {};
  (breakdown || []).forEach((item, index) => {
    colors[item.name] = palette[index % palette.length];
  });
  if (!colors.Other) {
    colors.Other = "#94a3b8";
  }
  return colors;
}

