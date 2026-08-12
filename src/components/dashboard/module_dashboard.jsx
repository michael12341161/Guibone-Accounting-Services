import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlarmClock,
  CalendarCheck,
  CalendarClock,
  ClipboardCheck,
  FileWarning,
  Gauge,
  ListChecks,
  TrendingUp,
  UserPlus,
  Users,
  UsersRound,
} from "lucide-react";
import { AUTO_REFRESH_INTERVAL_MS, startAutoRefresh } from "../auto/autoRefreshConfig";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../UI/card";
import Barchart from "../charts/Barchart";
import PieChart from "../charts/PieChart";
import { useModulePermissions } from "../../context/ModulePermissionsContext";
import { api } from "../../services/api";
import { hasModuleAccess } from "../../utils/module_permissions";
import {
  isActiveClientRecord,
  isActiveEmployeeRecord,
  isOpenTaskRecord,
  normalizeDashboardStatus,
} from "../../utils/dashboard_counts";
import {
  APPOINTMENT_STATUS_COLORS,
  APPROVAL_COLORS,
  BUSINESS_PERMIT_COLORS,
  CLIENT_MONTH_BAR_COLORS,
  CLIENT_MONTHS_TO_SHOW,
  DEADLINE_OUTLOOK_COLORS,
  PRIORITY_COLORS,
  TASK_STATUS_COLORS,
  TASK_WINDOW_COLORS,
  WORK_PROGRESS_COLORS,
  buildAppointmentStatusBreakdown,
  buildAverageProgress,
  buildBusinessPermitBreakdown,
  buildClientApprovalBreakdown,
  buildClientMonthlyBreakdown,
  buildClientsPerService,
  buildDeadlineOutlook,
  buildPaletteColors,
  buildPriorityMix,
  buildRoleBreakdown,
  buildRoleColors,
  buildServiceUsageBreakdown,
  buildTaskStatusBreakdown,
  buildTasksByWindow,
  buildTodaysAppointmentStats,
  buildWorkProgressBreakdown,
  buildWorkloadByClient,
  readTaskProgress,
} from "../../utils/dashboard_charts";
import { getTaskDeadlineState } from "../../utils/task_deadline";
import {
  countApprovedAppointmentsReadyForTasks,
  summarizeTasksRequiringAttention,
} from "../../utils/task_attention";
import { hasUploadedBusinessPermit } from "../../Pages/shared/business_permit_helpers";

const statIconProps = { className: "h-4 w-4", strokeWidth: 1.6 };

// One request per source, shared by every card and chart that reads from it -
// granting Client Management must not fetch the client list five times.
const SOURCES = {
  clients: () => api.get("client_list.php"),
  signups: () => api.get("client_list.php", { params: { registration_source: "self_signup" } }),
  users: () => api.get("user_list.php"),
  tasks: () =>
    api.get("task_list.php", {
      monitoringChangeResources: ["tasks"],
      params: { view: "dashboard" },
    }),
  appointments: () => api.get("appointment_list.php"),
};

/**
 * The single catalogue every dashboard renders.
 *
 * `module` is the permission key an admin toggles on the Permissions page: grant
 * "client-management" and its cards and charts appear, on whichever board the
 * user lands on. Admin, Secretary, Accountant and custom-role workspaces all
 * render this same list filtered by `hasModuleAccess`, so a panel means the same
 * thing everywhere and there is one place to add the next one.
 */
const STAT_CARDS = [
  {
    key: "clients",
    module: "client-management",
    source: "clients",
    label: "Clients",
    sub: "Active registered clients",
    iconBg: "bg-indigo-50 text-indigo-600",
    icon: <Users {...statIconProps} />,
  },
  {
    key: "noBusinessPermit",
    module: "client-management",
    source: "clients",
    label: "No Business Permit",
    sub: "Active clients missing a permit",
    iconBg: "bg-rose-50 text-rose-600",
    icon: <FileWarning {...statIconProps} />,
  },
  {
    key: "newRegistrations",
    module: "new-client-management",
    source: "signups",
    label: "New Registrations",
    sub: "Sign-ups awaiting approval",
    iconBg: "bg-violet-50 text-violet-600",
    icon: <UserPlus {...statIconProps} />,
  },
  {
    key: "secretaries",
    module: "user-management",
    source: "users",
    label: "Secretaries / Accountants",
    sub: "Active Accountant/Secretary users",
    iconBg: "bg-sky-50 text-sky-600",
    icon: <UsersRound {...statIconProps} />,
  },
  {
    key: "tasks",
    module: "tasks",
    source: "tasks",
    label: "Tasks",
    sub: "Open tasks in the system",
    iconBg: "bg-amber-50 text-amber-600",
    icon: <ListChecks {...statIconProps} />,
  },
  {
    key: "completionRate",
    module: "tasks",
    source: "tasks",
    label: "Completion Rate",
    sub: "Based on completed tasks",
    suffix: "%",
    iconBg: "bg-teal-50 text-teal-600",
    icon: <Gauge {...statIconProps} />,
  },
  {
    key: "appointments",
    module: "appointments",
    // Three endpoints, because the number is "approved appointments that still
    // need a task": the appointments, the tasks that would cancel them out, and
    // the clients, since only active ones count. See CROSS_SOURCE_COUNTS.
    source: ["appointments", "tasks", "clients"],
    label: "Appointments",
    sub: "Approved and awaiting task creation",
    iconBg: "bg-emerald-50 text-emerald-600",
    icon: <CalendarClock {...statIconProps} />,
  },
  {
    key: "todaysAppointments",
    module: "appointments",
    source: "appointments",
    label: "Today's Appointments",
    badgesKey: "todaysAppointmentBadges",
    iconBg: "bg-indigo-50 text-indigo-600",
    icon: <CalendarCheck {...statIconProps} />,
  },
  // Accountant work panels. These answer "what do I have to touch first", which
  // only makes sense against a personal queue - on a board showing system-wide
  // totals they would read as everyone's overdue work, which is nobody's to-do
  // list. The module gate lists both keys that authorize the task endpoint, so
  // an accountant granted only Work Update still gets their own work board.
  {
    key: "overdueWorks",
    module: ["tasks", "work-update"],
    source: "tasks",
    label: "Overdue Works",
    sub: "Past deadline and still open",
    iconBg: "bg-rose-50 text-rose-600",
    icon: <AlarmClock {...statIconProps} />,
  },
  {
    key: "dueTodayWorks",
    module: ["tasks", "work-update"],
    source: "tasks",
    label: "Due Today",
    sub: "Deadline lands today",
    iconBg: "bg-amber-50 text-amber-600",
    icon: <CalendarClock {...statIconProps} />,
  },
  {
    key: "awaitingReview",
    module: ["tasks", "work-update"],
    source: "tasks",
    label: "Awaiting Review",
    sub: "Finished but not yet closed",
    iconBg: "bg-violet-50 text-violet-600",
    icon: <ClipboardCheck {...statIconProps} />,
  },
  {
    key: "averageProgress",
    module: ["tasks", "work-update"],
    source: "tasks",
    label: "Average Progress",
    sub: "Across your open works",
    suffix: "%",
    iconBg: "bg-sky-50 text-sky-600",
    icon: <TrendingUp {...statIconProps} />,
  },
];

const CHART_CARDS = [
  {
    key: "clientApproval",
    module: "client-management",
    source: "clients",
    type: "pie",
    title: "Client Approval Status",
    description: "Approved vs pending vs rejected",
    colors: APPROVAL_COLORS,
    emptyLabel: "No client data yet.",
  },
  {
    key: "businessPermit",
    module: "client-management",
    source: "clients",
    type: "pie",
    title: "Business Permit Status",
    description: "Permit compliance across active clients",
    colors: BUSINESS_PERMIT_COLORS,
    emptyLabel: "No client data yet.",
  },
  {
    key: "registrationStatus",
    module: "new-client-management",
    source: "signups",
    type: "pie",
    title: "Registration Status",
    description: "Sign-ups awaiting a decision vs rejected",
    colors: APPROVAL_COLORS,
    emptyLabel: "No registration data yet.",
  },
  {
    key: "userRoles",
    module: "user-management",
    source: "users",
    type: "bar",
    title: "User Roles",
    description: "Account distribution by role",
    dynamicColors: "roles",
    barSize: 34,
    emptyLabel: "No user data yet.",
  },
  {
    key: "taskStatus",
    module: "tasks",
    source: "tasks",
    type: "bar",
    title: "Task Status",
    description: "Where every task currently stands",
    colors: TASK_STATUS_COLORS,
    barSize: 30,
    emptyLabel: "No task data yet.",
  },
  {
    key: "serviceUsage",
    module: "tasks",
    source: "tasks",
    type: "pie",
    title: "Services Usage",
    description: "Most requested services from tasks",
    dynamicColors: "palette",
    emptyLabel: "No service usage data yet.",
  },
  {
    key: "clientsPerService",
    module: "tasks",
    source: "tasks",
    type: "pie",
    title: "Clients Per Service Type",
    description: "Unique clients per service",
    dynamicColors: "palette",
    emptyLabel: "No service usage data yet.",
  },
  {
    key: "tasksByWindow",
    module: "tasks",
    source: "tasks",
    type: "bar",
    title: "Tasks Due Today / This Week",
    description: "Based on task due dates",
    colors: TASK_WINDOW_COLORS,
    barSize: 46,
    emptyLabel: "No tasks with due dates yet.",
  },
  {
    key: "priorityMix",
    module: "tasks",
    source: "tasks",
    type: "bar",
    title: "Priority Mix",
    description: "High vs medium vs low priorities",
    colors: PRIORITY_COLORS,
    barSize: 36,
    emptyLabel: "No priority data yet.",
  },
  {
    key: "appointmentStatus",
    module: "appointments",
    source: "appointments",
    type: "pie",
    title: "Appointment Status",
    description: "Pending vs approved vs rejected vs reschedule",
    colors: APPOINTMENT_STATUS_COLORS,
    emptyLabel: "No appointment data yet.",
  },
  {
    key: "deadlineOutlook",
    module: ["tasks", "work-update"],
    source: "tasks",
    type: "bar",
    title: "Deadline Outlook",
    description: "Open works by how soon they are due",
    colors: DEADLINE_OUTLOOK_COLORS,
    barSize: 34,
    emptyLabel: "No open works yet.",
  },
  {
    key: "workProgress",
    module: ["tasks", "work-update"],
    source: "tasks",
    type: "pie",
    title: "Work Progress",
    description: "Not started vs in progress vs awaiting review",
    colors: WORK_PROGRESS_COLORS,
    emptyLabel: "No open works yet.",
  },
  {
    key: "workloadByClient",
    module: ["tasks", "work-update"],
    source: "tasks",
    type: "bar",
    title: "Workload by Client",
    description: "Open works per client",
    dynamicColors: "palette",
    barSize: 28,
    fullWidth: true,
    emptyLabel: "No open works yet.",
  },
  {
    // 12 monthly bars are unreadable squeezed into half the grid.
    key: "clientsPerMonth",
    module: "client-management",
    source: "clients",
    type: "bar",
    title: "Clients Per Month",
    description: `Last ${CLIENT_MONTHS_TO_SHOW} months`,
    colors: CLIENT_MONTH_BAR_COLORS,
    barSize: 24,
    fullWidth: true,
    emptyLabel: "No client registration data yet.",
  },
];

/**
 * What each board actually shows, in order.
 *
 * The catalogue above is the full set of panels the system can draw; rendering
 * all of it produced a wall nobody reads. A layout is the editorial pass: the
 * few panels that role opens the dashboard to check, and nothing else. Panels
 * are still permission-gated on top of this - a layout can only ever narrow.
 *
 * A scope with no layout (the custom-role workspace) falls back to the whole
 * catalogue, because "show me what my modules give me" is the point of that
 * board.
 */
const LAYOUTS = {
  admin: {
    cards: [
      "clients",
      "newRegistrations",
      "noBusinessPermit",
      "tasks",
      "appointments",
      "secretaries",
    ],
    charts: [
      "clientApproval",
      "businessPermit",
      "appointmentStatus",
      "taskStatus",
      "clientsPerMonth",
    ],
  },
  secretary: {
    cards: ["todaysAppointments", "newRegistrations", "tasks"],
    charts: ["appointmentStatus", "tasksByWindow", "taskStatus", "clientsPerService"],
  },
  accountant: {
    cards: [
      { key: "tasks", label: "My Open Works", sub: "Assigned to you and still open" },
      "overdueWorks",
      "dueTodayWorks",
      "awaitingReview",
      "averageProgress",
      "completionRate",
    ],
    charts: ["deadlineOutlook", "workProgress", "priorityMix", "workloadByClient"],
  },
};

// A layout entry is either a panel key or that key plus copy overrides, so one
// card can read "Tasks" on an overview board and "My Open Works" on a personal
// one without a second definition drifting out of sync.
function applyLayout(catalogue, layoutKeys) {
  if (!Array.isArray(layoutKeys)) {
    return catalogue;
  }

  return layoutKeys
    .map((entry) => {
      const isOverride = entry && typeof entry === "object";
      const key = isOverride ? entry.key : entry;
      const card = catalogue.find((item) => item.key === key);
      if (!card) return null;
      return isOverride ? { ...card, ...entry } : card;
    })
    .filter(Boolean);
}

const readArray = (payload, key) => (Array.isArray(payload?.data?.[key]) ? payload.data[key] : []);

// appointment_list.php has answered under more than one key over its life, so
// both readers go through here rather than one of them quietly returning [].
const readAppointmentRows = (payload) =>
  Array.isArray(payload?.data?.appointments) ? payload.data.appointments : readArray(payload, "data");

// A panel's sources, however the catalogue spelled them.
const cardSources = (card) => (Array.isArray(card.source) ? card.source : [card.source]);

const badgeClass = (tone) =>
  `inline-flex items-center rounded-full border px-2 py-0.5 ${tone}`;

// Each source contributes the values it can answer for. A source that was not
// requested - or that came back 403 because the endpoint's module gate is wider
// than the panel's - contributes nothing, so those cards render "-" rather than
// a zero nobody should trust, and their charts fall back to the empty state.
const DERIVERS = {
  clients: (payload) => {
    const clients = readArray(payload, "clients");
    const active = clients.filter(isActiveClientRecord);

    return {
      counts: {
        clients: active.length,
        noBusinessPermit: active.filter((client) => !hasUploadedBusinessPermit(client)).length,
      },
      charts: {
        clientApproval: buildClientApprovalBreakdown(clients),
        businessPermit: buildBusinessPermitBreakdown(active, hasUploadedBusinessPermit),
        clientsPerMonth: buildClientMonthlyBreakdown(clients),
      },
    };
  },
  signups: (payload) => {
    const signups = readArray(payload, "clients");

    return {
      counts: {
        newRegistrations: signups.filter(
          (client) => normalizeDashboardStatus(client?.approval_status) === "pending"
        ).length,
      },
      charts: { registrationStatus: buildClientApprovalBreakdown(signups) },
    };
  },
  users: (payload) => {
    const active = readArray(payload, "users").filter(isActiveEmployeeRecord);
    const secretaries = active.filter((user) => {
      const role = String(user?.role || "").toLowerCase();
      return role === "accountant" || role === "secretary";
    });

    return {
      counts: { secretaries: secretaries.length },
      charts: { userRoles: buildRoleBreakdown(active) },
    };
  },
  tasks: (payload, { taskFilter } = {}) => {
    const allTasks = readArray(payload, "tasks");
    const tasks = taskFilter ? allTasks.filter(taskFilter) : allTasks;
    const openTasks = tasks.filter(isOpenTaskRecord);
    const completed = tasks.filter((task) =>
      ["completed", "done"].includes(normalizeDashboardStatus(task?.status))
    ).length;

    const attention = summarizeTasksRequiringAttention(tasks);

    return {
      counts: {
        tasks: openTasks.length,
        completionRate: tasks.length > 0 ? Math.round((completed / tasks.length) * 100) : 0,
        overdueWorks: attention.overdue,
        dueTodayWorks: attention.today,
        averageProgress: buildAverageProgress(openTasks),
        // Work the accountant has finished but that is still sitting open - the
        // handover point where it stops being theirs and starts being a wait.
        awaitingReview: openTasks.filter((task) => readTaskProgress(task) >= 100).length,
      },
      charts: {
        // Every task, not just the open ones - a completion rate needs the
        // completed ones in the denominator.
        taskStatus: buildTaskStatusBreakdown(tasks),
        serviceUsage: buildServiceUsageBreakdown(openTasks),
        clientsPerService: buildClientsPerService(openTasks),
        tasksByWindow: buildTasksByWindow(openTasks),
        priorityMix: buildPriorityMix(openTasks),
        deadlineOutlook: buildDeadlineOutlook(openTasks, getTaskDeadlineState),
        workProgress: buildWorkProgressBreakdown(openTasks),
        workloadByClient: buildWorkloadByClient(openTasks),
      },
    };
  },
  appointments: (payload) => {
    const appointments = readAppointmentRows(payload);
    const todays = buildTodaysAppointmentStats(appointments);

    return {
      counts: {
        // The `appointments` count is not here: it needs the task and client
        // lists too, so CROSS_SOURCE_COUNTS owns it.
        todaysAppointments: todays.total,
        todaysAppointmentBadges: [
          { label: "Pending", value: todays.pending, tone: "border-amber-200 bg-amber-50 text-amber-700" },
          { label: "Approved", value: todays.approved, tone: "border-emerald-200 bg-emerald-50 text-emerald-700" },
          { label: "Declined", value: todays.declined, tone: "border-rose-200 bg-rose-50 text-rose-700" },
          // Sky matches the Reschedule badge used on the appointment pages, so
          // the same status reads the same everywhere.
          { label: "Reschedule", value: todays.reschedule, tone: "border-sky-200 bg-sky-50 text-sky-700" },
        ],
      },
      charts: { appointmentStatus: buildAppointmentStatusBreakdown(appointments) },
    };
  },
};

/**
 * Counts no single endpoint can answer.
 *
 * The derivers above each see one response, which is the right shape for almost
 * everything. "Appointments" is the exception: it is the Client Appointments
 * queue - approved appointments for active clients - minus the ones a task has
 * already been created for, so it has to read three lists at once and cannot be
 * assembled from three independent passes.
 *
 * A count is only written when every list it needs actually arrived. If one came
 * back 403 or failed, the key is left absent and the card renders "-", because
 * the alternative is a number that looks like the same measure and silently is
 * not.
 */
const CROSS_SOURCE_COUNTS = [
  {
    key: "appointments",
    requires: ["appointments", "tasks", "clients"],
    derive: (payloads) =>
      countApprovedAppointmentsReadyForTasks({
        appointments: readAppointmentRows(payloads.appointments),
        // Deliberately every task in the system, never the personal slice the
        // Accountant board narrows to: "has a task been created for this
        // appointment" is not a question about who owns it, and answering it
        // from one person's queue would count other people's work as missing.
        tasks: readArray(payloads.tasks, "tasks"),
        clients: readArray(payloads.clients, "clients"),
      }),
  },
];

/**
 * @param {object} props
 * @param {object} props.user            the signed-in user, for the permission check
 * @param {boolean} props.active         false pauses fetching (page is not the dashboard)
 * @param {(task: object) => boolean} [props.taskFilter]
 *   narrows the task list before anything is counted. The Accountant board passes
 *   one so its numbers stay personal rather than system-wide.
 * @param {object[]} [props.extraRoles]  role catalogue, so a role nobody is
 *   assigned to yet still gets a zero bar on the User Roles chart.
 * @param {string} [props.scope]
 *   opts this board into the scope-specific panels. Entries with no `scope`
 *   render everywhere; an entry tagged "accountant" needs scope="accountant",
 *   because a personal queue is meaningless on a system-wide board.
 */
export default function ModuleDashboard({
  user,
  active = true,
  taskFilter = null,
  extraRoles = null,
  scope = null,
}) {
  const { permissions } = useModulePermissions();
  const [counts, setCounts] = useState({});
  const [charts, setCharts] = useState({});
  const [loading, setLoading] = useState(false);

  // `module` may list several keys - the panel shows if any one of them is
  // granted, which matches endpoints whose own gate accepts more than one.
  const isPermitted = useCallback(
    (card) =>
      (Array.isArray(card.module) ? card.module : [card.module]).some((moduleKey) =>
        hasModuleAccess(user, moduleKey, permissions)
      ),
    [permissions, user]
  );

  const layout = LAYOUTS[scope] || null;

  const statCards = useMemo(
    () => applyLayout(STAT_CARDS, layout?.cards).filter(isPermitted),
    [isPermitted, layout]
  );
  const chartCards = useMemo(
    () => applyLayout(CHART_CARDS, layout?.charts).filter(isPermitted),
    [isPermitted, layout]
  );
  const hasAnyModule = statCards.length > 0 || chartCards.length > 0;

  // Joined into a string so the dependency is the set of requests to make, not
  // an array identity - re-rendering must not refetch.
  const requiredSources = useMemo(
    () =>
      Array.from(new Set([...statCards, ...chartCards].flatMap(cardSources)))
        .sort()
        .join(","),
    [chartCards, statCards]
  );

  const loadData = useCallback(
    async ({ silent } = { silent: false }) => {
      const sources = requiredSources ? requiredSources.split(",") : [];
      if (sources.length === 0) {
        setCounts({});
        setCharts({});
        return;
      }

      try {
        if (!silent) setLoading(true);

        const responses = await Promise.all(sources.map((source) => SOURCES[source]().catch(() => null)));

        const payloadsBySource = {};
        sources.forEach((source, index) => {
          payloadsBySource[source] = responses[index];
        });

        const nextCounts = {};
        const nextCharts = {};
        responses.forEach((payload, index) => {
          if (!payload) return;
          const derived = DERIVERS[sources[index]](payload, { taskFilter });
          Object.assign(nextCounts, derived.counts);
          Object.assign(nextCharts, derived.charts);
        });

        CROSS_SOURCE_COUNTS.forEach((entry) => {
          if (!entry.requires.every((source) => payloadsBySource[source])) return;
          nextCounts[entry.key] = entry.derive(payloadsBySource);
        });

        setCounts(nextCounts);
        setCharts(nextCharts);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [requiredSources, taskFilter]
  );

  useEffect(() => {
    let mounted = true;

    if (active) {
      loadData({ silent: false });
    }

    const intv = startAutoRefresh(() => {
      if (!mounted || !active) return;
      loadData({ silent: true });
    }, AUTO_REFRESH_INTERVAL_MS);

    return () => {
      mounted = false;
      window.clearInterval(intv);
    };
  }, [active, loadData]);

  // Role and service names are not known ahead of time, so these palettes are
  // built from the data rather than declared on the chart definition.
  const roleColors = useMemo(
    () => buildRoleColors(buildRoleBreakdownWithCatalogue(charts.userRoles, extraRoles)),
    [charts.userRoles, extraRoles]
  );
  const roleData = useMemo(
    () => buildRoleBreakdownWithCatalogue(charts.userRoles, extraRoles),
    [charts.userRoles, extraRoles]
  );

  const resolveChartColors = (card) => {
    if (card.dynamicColors === "roles") return roleColors;
    if (card.dynamicColors === "palette") return buildPaletteColors(charts[card.key]);
    return card.colors;
  };

  if (!hasAnyModule) {
    return (
      <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-6 text-center text-sm text-slate-600">
        No modules enabled.
      </div>
    );
  }

  return (
    <>
      {statCards.length > 0 ? (
        <div>
          <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
            Overview
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {statCards.map((card) => {
            const value = counts[card.key];
            const badges = card.badgesKey ? counts[card.badgesKey] : null;

            return (
              <Card key={card.key} compact className="h-full">
                <div className="flex items-start gap-3">
                  <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${card.iconBg}`}>
                    {card.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                      {card.label}
                    </div>
                    <p className="mt-1 text-3xl font-bold leading-none tabular-nums text-slate-900">
                      {loading ? "..." : value === undefined ? "-" : `${value}${card.suffix || ""}`}
                    </p>
                    {badges ? (
                      <div className="mt-2 flex flex-wrap gap-1 text-[11px]">
                        {badges.map((badge) => (
                          <span key={badge.label} className={badgeClass(badge.tone)}>
                            {badge.label} {badge.value}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="mt-1.5 text-xs text-slate-500">{card.sub}</p>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
          </div>
        </div>
      ) : null}

      {chartCards.length > 0 ? (
        <div className={statCards.length > 0 ? "mt-8" : ""}>
          <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
            Insights
          </h2>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {chartCards.map((card) => (
            <Card key={card.key} compact className={`h-full ${card.fullWidth ? "lg:col-span-2" : ""}`}>
              <CardHeader>
                <CardTitle>{card.title}</CardTitle>
                <CardDescription>{card.description}</CardDescription>
              </CardHeader>
              <CardContent>
                {card.type === "bar" ? (
                  <Barchart
                    data={(card.key === "userRoles" ? roleData : charts[card.key]) || []}
                    colors={resolveChartColors(card)}
                    barSize={card.barSize}
                    emptyLabel={card.emptyLabel}
                  />
                ) : (
                  <PieChart
                    data={charts[card.key] || []}
                    colors={resolveChartColors(card)}
                    emptyLabel={card.emptyLabel}
                  />
                )}
              </CardContent>
            </Card>
          ))}
          </div>
        </div>
      ) : null}
    </>
  );
}

/**
 * Re-runs the role rollup with the catalogue merged in, so a role with nobody
 * assigned to it still shows a zero bar. Boards that cannot read the catalogue
 * pass nothing and get the counts as-is.
 */
function buildRoleBreakdownWithCatalogue(roleBreakdown, roles) {
  if (!Array.isArray(roles) || roles.length === 0) {
    return roleBreakdown || [];
  }

  const counts = new Map();
  roles.forEach((role) => {
    if (role?.disabled) return;
    const label = String(role?.name || "").trim();
    if (label) counts.set(label, 0);
  });
  (roleBreakdown || []).forEach((item) => {
    counts.set(item.name, item.value);
  });

  return Array.from(counts.entries())
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
}
