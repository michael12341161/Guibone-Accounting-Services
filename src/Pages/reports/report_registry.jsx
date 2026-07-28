import React, { lazy } from "react";
import {
  BarChart3,
  CalendarCheck,
  CalendarClock,
  ClipboardList,
  ReceiptText,
  UserCog,
  UserPlus,
  Users,
} from "lucide-react";

const TasksReport = lazy(() => import("./TasksReport"));
const PaymentsReport = lazy(() => import("./PaymentsReport"));
const AppointmentsReport = lazy(() => import("./AppointmentsReport"));
const ConsultationsReport = lazy(() => import("./ConsultationsReport"));
const WorkloadReport = lazy(() => import("./WorkloadReport"));
const ClientsReport = lazy(() => import("./ClientsReport"));
const EmployeesReport = lazy(() => import("./EmployeesReport"));
const RegistrationsReport = lazy(() => import("./RegistrationsReport"));

export const REPORTS_ICON = BarChart3;

// Single source of truth for the Reports menu: the sidebar dropdown and the
// router are both generated from this list.
//
// `roles` preserves the access each role already had. Admin previously saw all
// thirteen report views; secretary and accountant shared a page limited to
// tasks, appointments, consultations and workload — so the client, employee,
// registration and payment reports stay admin-only.
export const REPORT_DEFINITIONS = [
  {
    key: "tasks",
    segment: "tasks",
    label: "Total Tasks",
    Icon: ClipboardList,
    roles: ["admin", "secretary", "accountant"],
    // Only admin loaded the user directory, which the per-employee filter needs.
    render: (roleKey) => <TasksReport withEmployeeFilter={roleKey === "admin"} />,
  },
  {
    key: "payments",
    segment: "payments",
    label: "Payment Report",
    Icon: ReceiptText,
    roles: ["admin"],
    render: () => <PaymentsReport />,
  },
  {
    key: "appointments",
    segment: "appointments",
    label: "Total Appointments",
    Icon: CalendarCheck,
    roles: ["admin", "secretary", "accountant"],
    render: () => <AppointmentsReport />,
  },
  {
    key: "consultations",
    segment: "consultations",
    label: "Total Consultations",
    Icon: CalendarClock,
    roles: ["admin", "secretary", "accountant"],
    render: () => <ConsultationsReport />,
  },
  {
    key: "workload",
    segment: "workload",
    label: "Accountant Workload",
    Icon: Users,
    roles: ["admin", "secretary", "accountant"],
    render: () => <WorkloadReport />,
  },
  {
    key: "clients",
    segment: "clients",
    label: "Total Clients",
    Icon: Users,
    roles: ["admin"],
    render: () => <ClientsReport />,
  },
  {
    key: "employees",
    segment: "employees",
    label: "Total Employees",
    Icon: UserCog,
    roles: ["admin"],
    render: () => <EmployeesReport />,
  },
  {
    key: "registrations",
    segment: "registrations",
    label: "Total Registrations",
    Icon: UserPlus,
    roles: ["admin"],
    render: () => <RegistrationsReport />,
  },
];

export function getReportsForRole(roleKey) {
  return REPORT_DEFINITIONS.filter((report) => report.roles.includes(roleKey));
}

// Default landing report when someone opens the Reports section directly.
export function getDefaultReportSegment(roleKey) {
  return getReportsForRole(roleKey)[0]?.segment ?? "tasks";
}

// Sidebar children for the Reports dropdown.
export function buildReportNavChildren({ basePath, roleKey, iconProps = {} }) {
  return getReportsForRole(roleKey).map((report) => ({
    key: `report-${report.key}`,
    label: report.label,
    to: `${basePath}/reports/${report.segment}`,
    icon: <report.Icon {...iconProps} />,
    accessKey: "reports",
  }));
}

// Breadcrumb entries for the report pages, each nested under the Reports path.
export function buildReportBreadcrumbEntries({ basePath, roleKey, accessKey = null }) {
  return Object.fromEntries(
    getReportsForRole(roleKey).map((report) => [
      `${basePath}/reports/${report.segment}`,
      {
        label: report.label,
        icon: report.Icon,
        parentPath: `${basePath}/reports`,
        ...(accessKey ? { accessKey } : {}),
      },
    ])
  );
}

// Router children nested under the `reports` route, so each path is just the
// report segment. `wrap` applies the caller's module access gate so permission
// handling stays identical to the rest of the app.
export function buildReportRoutes({ roleKey, wrap }) {
  return getReportsForRole(roleKey).map((report) => ({
    path: report.segment,
    element: wrap(report.render(roleKey)),
  }));
}
