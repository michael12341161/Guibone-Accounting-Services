import {
  BarChart3,
  Building2,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  ClipboardList,
  Clock3,
  FilePenLine,
  FileText,
  FileUp,
  ListTodo,
  LayoutDashboard,
  MessageCircleMore,
  PencilLine,
  PlusSquare,
  ReceiptText,
  Settings,
  ShieldCheck,
  UserCog,
  UserPlus,
  Users,
} from "lucide-react";
import { buildReportBreadcrumbEntries } from "../Pages/reports/report_registry";

export const adminBreadcrumbConfig = {
  basePath: "/admin",
  hiddenPaths: ["/admin"],
  exactPaths: {
    "/admin": { label: "Dashboard", icon: LayoutDashboard },
    "/admin/appointments": { label: "Appointments", icon: CalendarCheck },
    "/admin/calendar": { label: "Calendar", icon: CalendarDays },
    "/admin/client-management": { label: "Client Management", icon: Users },
    "/admin/client-management/inactive-users": {
      label: "Inactive User",
      icon: Users,
      parentPath: "/admin/client-management",
    },
    "/admin/certificate": { label: "Certificate", icon: FilePenLine },
    "/admin/certificate/edit": {
      label: "Edit Certificate",
      icon: PencilLine,
      parentPath: "/admin/certificate",
    },
    "/admin/documents": {
      label: "Documents",
      icon: FileText,
      parentPath: "/admin/client-management",
    },
    "/admin/client-reports": { label: "Client Reports", icon: FileUp },
    "/admin/business-status": {
      label: "Business Status",
      icon: Building2,
      parentPath: "/admin/client-management",
    },
    "/admin/messaging": { label: "Messaging", icon: MessageCircleMore },
    "/admin/new-client-management": {
      label: "New Client",
      icon: UserPlus,
      parentPath: "/admin/client-management",
    },
    "/admin/payment": { label: "Client Payments", icon: ReceiptText },
    "/admin/payment/methods": {
      label: "Payment Methods",
      icon: PlusSquare,
      parentPath: "/admin/payment",
    },
    "/admin/new-role": {
      label: "New Role",
      icon: PlusSquare,
      parentPath: "/admin/users",
    },
    "/admin/permissions": {
      label: "Permissions",
      icon: ShieldCheck,
      parentPath: "/admin/users",
    },
    "/admin/reports": { label: "Reports", icon: BarChart3 },
    ...buildReportBreadcrumbEntries({ basePath: "/admin", roleKey: "admin" }),
    "/admin/scheduling": { label: "Consultation", icon: CalendarClock },
    "/admin/settings": { label: "Settings", icon: Settings },
    "/admin/new-specialization": {
      label: "New Specialization",
      icon: PlusSquare,
      parentPath: "/admin/users",
    },
    "/admin/tasks": { label: "Task Management", icon: ClipboardList },
    "/admin/tasks/client-appointments": {
      label: "Client Appointments",
      icon: CalendarCheck,
      parentPath: "/admin/tasks",
    },
    "/admin/new-services": {
      label: "New Services",
      icon: PlusSquare,
      parentPath: "/admin/tasks",
    },
    "/admin/users": { label: "User Management", icon: UserCog },
    "/admin/users/inactive-users": {
      label: "Inactive User",
      icon: Users,
      parentPath: "/admin/users",
    },
    "/admin/work-update": { label: "My Tasks", icon: ListTodo },
    "/admin/work-update/history": {
      label: "History",
      icon: Clock3,
      parentPath: "/admin/work-update",
    },
  },
  segmentLabels: {
    admin: { label: "Dashboard", icon: LayoutDashboard },
    create: "Create",
    details: "Details",
    edit: { label: "Edit User", icon: PencilLine },
    users: { label: "Users", icon: Users },
    view: "View",
  },
  // Add future parameterized routes here to keep labels in one place. Entries must
  // correspond to routes that exist in AppRoutes.jsx - a label for a route that was
  // never registered can never render, because unmatched URLs fall through to the
  // top-level NotFoundPage, which is outside this layout.
  dynamicRoutes: [],
};

export default adminBreadcrumbConfig;
