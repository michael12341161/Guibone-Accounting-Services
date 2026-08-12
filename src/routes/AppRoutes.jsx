import React, { lazy } from "react";
import { Navigate, Outlet, createBrowserRouter, useLocation, useNavigate } from "react-router-dom";
import { getHomePathForRole } from "../context/AuthContext";
import { useAuth } from "../hooks/useAuth";
import { ModuleAccessGate } from "../components/layout/module_access_gate";
import { buildReportRoutes, getDefaultReportSegment } from "../Pages/reports/report_registry";
import { RouteLoadingPanel } from "../components/layout/route_loading_panel";
import { ROLE_IDS } from "../utils/helpers";
import handleAccountantLogout from "../logout/accountant_logout";
import handleAdminLogout from "../logout/admin_logout";
import handleClientLogout from "../logout/client_logout";
import handleSecretaryLogout from "../logout/secretary_logout";
import handleWorkspaceLogout from "../logout/workspace_logout";

const LandingPage = lazy(() => import("../Pages/landing_page/landing_page"));
const LoginPage = lazy(() => import("../Pages/auth/login"));
const SignUpPage = lazy(() => import("../Pages/auth/sign_up"));
const AdminDashboard = lazy(() => import("../Pages/admin_page/admin_dashboard"));
const UserManagement = lazy(() => import("../Pages/admin_page/user_management"));
const InactiveEmployee = lazy(() => import("../Pages/admin_page/inactive_employee"));
const Permissions = lazy(() => import("../Pages/admin_page/permission"));
const ClientManagement = lazy(() => import("../Pages/admin_page/client_management"));
const InactiveClients = lazy(() => import("../Pages/admin_page/inactive_clients"));
const NewClientManagement = lazy(() => import("../Pages/admin_page/new_client_management"));
const DocumentAdminPage = lazy(() => import("../Pages/admin_page/document_admin"));
const ClientBusinessStatusPage = lazy(() => import("../Pages/admin_page/client_business_status"));
const SecretaryDashboard = lazy(() => import("../Pages/secretary_page/secretary_dashboard"));
const AccountantDashboard = lazy(() => import("../Pages/accountant_page/accountant_dashboard"));
const ClientDashboard = lazy(() => import("../Pages/client_page/client_dashboard"));
const BusinessPage = lazy(() => import("../Pages/client_page/business"));
const WorkProgress = lazy(() => import("../Pages/client_page/work_progress"));
const ClientAppointment = lazy(() => import("../Pages/client_page/client_appointment"));
const ClientDocumentsPage = lazy(() => import("../Pages/client_page/document"));
const PaymentPage = lazy(() => import("../Pages/client_page/payment"));
const PaymentHistoryPage = lazy(() => import("../Pages/client_page/payment_history"));
const AdminClientPaymentPage = lazy(() => import("../Pages/admin_page/client_payment"));
const ClientCertificatePage = lazy(() => import("../Pages/client_page/client_certificate"));
const ClientReportsPage = lazy(() => import("../Pages/client_page/client_reports"));
// Staff-side board for uploading audit and tax reports; shared by admin and secretary.
const ClientReportPage = lazy(() => import("../Pages/shared/client_report_page"));
// One implementation for both roles; the differences are a `scope` prop.
const AppointmentManagementPage = lazy(() => import("../Pages/shared/appointment_management_page"));
const SchedulingManagementSecretary = lazy(() => import("../Pages/secretary_page/scheduling_management_secretary"));
const WorkUpdatePage = lazy(() => import("../Pages/shared/work_update_page"));
const TaskManagementPage = lazy(() => import("../Pages/shared/task_management_page"));
const NewServices = lazy(() => import("../Pages/admin_page/new_services"));
const NewPaymentMethod = lazy(() => import("../Pages/admin_page/new_payment_method"));
const NewRole = lazy(() => import("../Pages/admin_page/new_role"));
const NewSpecialization = lazy(() => import("../Pages/admin_page/new_specialization"));
const ClientHistory = lazy(() => import("../Pages/history/client_history"));
const TasksUpdateHistory = lazy(() => import("../Pages/history/tasks_update_history"));
const MessagingPage = lazy(() => import("../Pages/messaging_page/messaging_page"));
const Calendar = lazy(() => import("../calendar/calendary"));
const AdminSettings = lazy(() => import("../settings/System_Configuration"));
const SchedulingManagementAdmin = lazy(() => import("../Pages/admin_page/scheduling_management_admin"));
const CertificatePage = lazy(() => import("../Pages/certificate/certificate"));
const EditCertificate = lazy(() => import("../Pages/certificate/Edit_certificate"));
const WorkspaceDashboard = lazy(() => import("../Pages/workspace_page/workspace_dashboard"));
const TaskClientAppointmentsPage = lazy(() => import("../Pages/shared/task_client_appointments"));

const BUILTIN_ROLE_IDS = new Set(Object.values(ROLE_IDS));
const ROLE_LOGOUT_HANDLERS = {
  [ROLE_IDS.ADMIN]: handleAdminLogout,
  [ROLE_IDS.SECRETARY]: handleSecretaryLogout,
  [ROLE_IDS.ACCOUNTANT]: handleAccountantLogout,
  [ROLE_IDS.CLIENT]: handleClientLogout,
};

function normalizeRoutePath(pathname) {
  const raw = String(pathname || "").trim();
  if (!raw || raw === "/") {
    return "/";
  }

  return raw.replace(/\/+$/, "");
}

function getTopLevelRoutePath(pathname) {
  const parts = normalizeRoutePath(pathname).split("/").filter(Boolean);
  return parts.length > 0 ? `/${parts[0]}` : "/";
}

function replaceTopLevelRoutePath(pathname, nextBasePath) {
  const normalizedBasePath = normalizeRoutePath(nextBasePath);
  const parts = normalizeRoutePath(pathname).split("/").filter(Boolean);
  if (parts.length <= 1) {
    return normalizedBasePath;
  }

  return `${normalizedBasePath}/${parts.slice(1).join("/")}`;
}

function RoleProtectedRoute({ allowedRoleId, allowRole, LayoutComponent }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, role, logout, isAuthReady } = useAuth();
  const hasResolvedUser = Boolean(user?.id || user?.username);

  if (!isAuthReady && !hasResolvedUser) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        <RouteLoadingPanel />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const canAccessRoute =
    typeof allowRole === "function" ? allowRole(role, user) : role === allowedRoleId;

  if (!canAccessRoute) {
    return <Navigate to={getHomePathForRole(user)} replace />;
  }

  const expectedHomePath = getHomePathForRole(user);
  const currentBasePath = getTopLevelRoutePath(location.pathname);
  const isCustomRoleUser = Number.isInteger(role) && role > 0 && !BUILTIN_ROLE_IDS.has(role);
  const roleLogoutHandler = isCustomRoleUser
    ? handleWorkspaceLogout
    : ROLE_LOGOUT_HANDLERS[role] || ROLE_LOGOUT_HANDLERS[allowedRoleId] || handleWorkspaceLogout;
  const onLogout = () => roleLogoutHandler({ logout, navigate });

  if (
    isCustomRoleUser &&
    normalizeRoutePath(currentBasePath) !== normalizeRoutePath(expectedHomePath)
  ) {
    const nextPathname = replaceTopLevelRoutePath(location.pathname, expectedHomePath);
    return <Navigate to={`${nextPathname}${location.search}${location.hash}`} replace />;
  }

  return <LayoutComponent user={user} onLogout={onLogout} />;
}

function NotFoundPage() {
  return (
    <div style={{ padding: 20 }}>
      <h1>404 - Not Found</h1>
      <p>Route does not exist.</p>
    </div>
  );
}

function withModuleAccess(moduleKey, element, actionKey = null) {
  return (
    <ModuleAccessGate moduleKey={moduleKey} actionKey={actionKey}>
      {element}
    </ModuleAccessGate>
  );
}

// Reports section for a role: a nested route holding one child per report, plus
// an index redirect so the bare `reports` path lands on that role's first
// available report. Nesting keeps the redirect relative, so it resolves
// correctly under /admin, /secretary, /accountant and the custom workspaces.
function createReportsRoute(roleKey) {
  return {
    path: "reports",
    element: <Outlet />,
    children: [
      { index: true, element: <Navigate to={getDefaultReportSegment(roleKey)} replace /> },
      ...buildReportRoutes({
        roleKey,
        wrap: (element) => withModuleAccess("reports", element),
      }),
    ],
  };
}

function createCustomWorkspaceChildren() {
  return [
    { path: "appointments", element: withModuleAccess("appointments", <AppointmentManagementPage scope="admin" />) },
    { path: "work-update/history", element: withModuleAccess("work-update", <TasksUpdateHistory />, "history") },
    { path: "work-update", element: withModuleAccess("work-update", <WorkUpdatePage scope="admin" />) },
    { path: "calendar", element: withModuleAccess("calendar", <Calendar />) },
    { path: "settings", element: withModuleAccess("settings", <AdminSettings />) },
    { path: "users", element: withModuleAccess("user-management", <UserManagement />) },
    { path: "users/inactive-users", element: withModuleAccess("user-management", <InactiveEmployee />) },
    { path: "permissions", element: withModuleAccess("permissions", <Permissions />) },
    { path: "new-specialization", element: withModuleAccess("user-management", <NewSpecialization />) },
    { path: "new-role", element: withModuleAccess("user-management", <NewRole />) },
    { path: "client-management", element: withModuleAccess("client-management", <ClientManagement />) },
    { path: "client-management/inactive-users", element: withModuleAccess("client-management", <InactiveClients />) },
    { path: "documents", element: withModuleAccess("documents", <DocumentAdminPage />) },
    { path: "client-reports", element: withModuleAccess("client-reports", <ClientReportPage scope="admin" />) },
    { path: "certificate", element: withModuleAccess("certificate", <CertificatePage />) },
    { path: "certificate/edit", element: withModuleAccess("edit-certificate", <EditCertificate />) },
    { path: "business-status", element: withModuleAccess("business-status", <ClientBusinessStatusPage />) },
    { path: "new-client-management", element: withModuleAccess("new-client-management", <NewClientManagement />) },
    { path: "scheduling", element: withModuleAccess("scheduling", <SchedulingManagementAdmin />) },
    { path: "payment", element: withModuleAccess("payment", <AdminClientPaymentPage />) },
    { path: "payment/methods", element: withModuleAccess("payment-methods", <NewPaymentMethod />) },
    { path: "tasks", element: withModuleAccess("tasks", <TaskManagementPage scope="admin" />) },
    { path: "tasks/client-appointments", element: withModuleAccess("tasks", <TaskClientAppointmentsPage />, "client-appointments") },
    { path: "new-services", element: withModuleAccess("tasks", <NewServices />) },
    createReportsRoute("admin"),
    { path: "messaging", element: withModuleAccess("messaging", <MessagingPage />) },
  ];
}

const publicRoutes = [
  { path: "/", element: <LandingPage /> },
  { path: "/login", element: <LoginPage /> },
  { path: "/sign-up", element: <SignUpPage /> },
];

const privateRouteGroups = [
  {
    path: "/admin",
    roleId: 1,
    component: AdminDashboard,
    children: [
      { path: "appointments", element: withModuleAccess("appointments", <AppointmentManagementPage scope="admin" />) },
      { path: "work-update/history", element: withModuleAccess("work-update", <TasksUpdateHistory />, "history") },
      { path: "work-update", element: withModuleAccess("work-update", <WorkUpdatePage scope="admin" />) },
      { path: "calendar", element: withModuleAccess("calendar", <Calendar />) },
      { path: "settings", element: withModuleAccess("settings", <AdminSettings />) },
      { path: "users", element: withModuleAccess("user-management", <UserManagement />) },
      { path: "users/inactive-users", element: withModuleAccess("user-management", <InactiveEmployee />) },
      { path: "permissions", element: withModuleAccess("permissions", <Permissions />) },
      { path: "new-specialization", element: withModuleAccess("user-management", <NewSpecialization />) },
      { path: "new-role", element: withModuleAccess("user-management", <NewRole />) },
      { path: "client-management", element: withModuleAccess("client-management", <ClientManagement />) },
      { path: "client-management/inactive-users", element: withModuleAccess("client-management", <InactiveClients />) },
      { path: "documents", element: withModuleAccess("documents", <DocumentAdminPage />) },
      { path: "client-reports", element: withModuleAccess("client-reports", <ClientReportPage scope="admin" />) },
      { path: "certificate", element: withModuleAccess("certificate", <CertificatePage />) },
      { path: "certificate/edit", element: withModuleAccess("edit-certificate", <EditCertificate />) },
      { path: "business-status", element: withModuleAccess("business-status", <ClientBusinessStatusPage />) },
      { path: "new-client-management", element: withModuleAccess("new-client-management", <NewClientManagement />) },
      { path: "scheduling", element: withModuleAccess("scheduling", <SchedulingManagementAdmin />) },
      { path: "payment", element: withModuleAccess("payment", <AdminClientPaymentPage />) },
      { path: "payment/methods", element: withModuleAccess("payment-methods", <NewPaymentMethod />) },
      { path: "tasks", element: withModuleAccess("tasks", <TaskManagementPage scope="admin" />) },
      { path: "tasks/client-appointments", element: withModuleAccess("tasks", <TaskClientAppointmentsPage />, "client-appointments") },
      { path: "new-services", element: withModuleAccess("tasks", <NewServices />) },
      createReportsRoute("admin"),
      { path: "messaging", element: withModuleAccess("messaging", <MessagingPage />) },
    ],
  },
  {
    path: "/secretary",
    roleId: 2,
    component: SecretaryDashboard,
    children: [
      { path: "appointments", element: withModuleAccess("appointments", <AppointmentManagementPage scope="secretary" />) },
      { path: "work-update/history", element: withModuleAccess("work-update", <TasksUpdateHistory />, "history") },
      { path: "scheduling", element: withModuleAccess("scheduling", <SchedulingManagementSecretary />) },
      { path: "clients", element: <Navigate to="/secretary" replace /> },
      {
        path: "client-management",
        element: withModuleAccess(
          "client-management",
          // Same component as the admin board. An empty status filter is what
          // the secretary page did by never filtering at all, so its contents
          // are unchanged; it owns no Inactive Users route, so that link is off.
          <ClientManagement
            clientStatusFilter=""
            pageTitle="Client Management"
            pageDescription="Manage client records from the secretary dashboard."
            emptyMessage="No clients found."
            showClientStatusNav={false}
          />
        ),
      },
      { path: "new-client-management", element: withModuleAccess("new-client-management", <NewClientManagement />) },
      { path: "documents", element: withModuleAccess("documents", <DocumentAdminPage />) },
      { path: "client-reports", element: withModuleAccess("client-reports", <ClientReportPage scope="secretary" />) },
      { path: "certificate", element: withModuleAccess("certificate", <CertificatePage />) },
      { path: "certificate/edit", element: withModuleAccess("edit-certificate", <EditCertificate />) },
      { path: "business-status", element: withModuleAccess("business-status", <ClientBusinessStatusPage />) },
      { path: "users", element: withModuleAccess("user-management", <UserManagement />) },
      { path: "payment", element: withModuleAccess("payment", <AdminClientPaymentPage />) },
      { path: "payment/methods", element: withModuleAccess("payment-methods", <NewPaymentMethod />) },
      { path: "tasks", element: withModuleAccess("tasks", <TaskManagementPage scope="secretary" />) },
      { path: "tasks/client-appointments", element: withModuleAccess("tasks", <TaskClientAppointmentsPage />, "client-appointments") },
      { path: "calendar", element: withModuleAccess("calendar", <Calendar />) },
      createReportsRoute("secretary"),
      { path: "work-update", element: withModuleAccess("work-update", <WorkUpdatePage scope="secretary" />) },
      { path: "messaging", element: withModuleAccess("messaging", <MessagingPage />) },
    ],
  },
  {
    path: "/accountant",
    roleId: 3,
    component: AccountantDashboard,
    children: [
      { path: "appointments", element: withModuleAccess("appointments", <AppointmentManagementPage scope="secretary" />) },
      { path: "scheduling", element: withModuleAccess("scheduling", <SchedulingManagementSecretary />) },
      {
        path: "client-management",
        element: withModuleAccess(
          "client-management",
          // Same component as the admin board. An empty status filter is what
          // the secretary page did by never filtering at all, so its contents
          // are unchanged; it owns no Inactive Users route, so that link is off.
          <ClientManagement
            clientStatusFilter=""
            pageTitle="Client Management"
            pageDescription="Manage client records from the secretary dashboard."
            emptyMessage="No clients found."
            showClientStatusNav={false}
          />
        ),
      },
      { path: "new-client-management", element: withModuleAccess("new-client-management", <NewClientManagement />) },
      { path: "documents", element: withModuleAccess("documents", <DocumentAdminPage />) },
      { path: "certificate/edit", element: withModuleAccess("edit-certificate", <EditCertificate />) },
      { path: "certificate", element: withModuleAccess("certificate", <CertificatePage />) },
      { path: "business-status", element: withModuleAccess("business-status", <ClientBusinessStatusPage />) },
      { path: "users", element: withModuleAccess("user-management", <UserManagement />) },
      { path: "permissions", element: withModuleAccess("permissions", <Permissions />) },
      { path: "payment", element: withModuleAccess("payment", <AdminClientPaymentPage />) },
      { path: "payment/methods", element: withModuleAccess("payment-methods", <NewPaymentMethod />) },
      { path: "tasks/client-appointments", element: withModuleAccess("tasks", <TaskClientAppointmentsPage />, "client-appointments") },
      { path: "tasks", element: withModuleAccess("tasks", <TaskManagementPage scope="secretary" />) },
      { path: "work-update/history", element: withModuleAccess("work-update", <TasksUpdateHistory />, "history") },
      { path: "work-update", element: withModuleAccess("work-update", <WorkUpdatePage scope="accountant" />) },
      { path: "calendar", element: withModuleAccess("calendar", <Calendar />) },
      createReportsRoute("accountant"),
      { path: "messaging", element: withModuleAccess("messaging", <MessagingPage />) },
      {
        path: "my-tasks/history",
        element: withModuleAccess("work-update", <Navigate to="/accountant/work-update/history" replace />, "history"),
      },
      { path: "my-tasks", element: withModuleAccess("work-update", <Navigate to="/accountant/work-update" replace />) },
      { path: "settings", element: withModuleAccess("settings", <AdminSettings />) },
    ],
  },
  {
    path: "/client",
    roleId: 4,
    component: ClientDashboard,
    children: [
      { path: "businesses", element: <BusinessPage /> },
      { path: "appointment", element: <ClientAppointment /> },
      { path: "payment", element: <PaymentPage /> },
      { path: "payment/history", element: <PaymentHistoryPage /> },
      { path: "work-progress", element: <WorkProgress /> },
      { path: "work-progress/history", element: <ClientHistory /> },
      { path: "certificate", element: <ClientCertificatePage /> },
      { path: "documents", element: <ClientDocumentsPage /> },
      { path: "reports", element: <ClientReportsPage /> },
      { path: "calendar", element: withModuleAccess("calendar", <Calendar />) },
      { path: "messaging", element: withModuleAccess("messaging", <MessagingPage />) },
    ],
  },
  {
    path: "/workspace",
    allowRole: (roleId) => Number.isInteger(roleId) && roleId > 0 && !BUILTIN_ROLE_IDS.has(roleId),
    component: WorkspaceDashboard,
    children: createCustomWorkspaceChildren(),
  },
  {
    path: "/:workspaceSlug",
    allowRole: (roleId) => Number.isInteger(roleId) && roleId > 0 && !BUILTIN_ROLE_IDS.has(roleId),
    component: WorkspaceDashboard,
    children: createCustomWorkspaceChildren(),
  },
];

function createPrivateRoute({ path, roleId, allowRole, component: LayoutComponent, children }) {
  return {
    path,
    element: <RoleProtectedRoute allowedRoleId={roleId} allowRole={allowRole} LayoutComponent={LayoutComponent} />,
    children,
  };
}

export function createAppRouter() {
  return createBrowserRouter([
    ...publicRoutes,
    ...privateRouteGroups.map(createPrivateRoute),
    { path: "*", element: <NotFoundPage /> },
  ]);
}

const router = createAppRouter();

export default router;
