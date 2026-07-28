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
  LayoutDashboard,
  ListTodo,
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

export const accountantBreadcrumbConfig = {
  basePath: "/accountant",
  hiddenPaths: ["/accountant"],
  exactPaths: {
    "/accountant": { label: "Dashboard", icon: LayoutDashboard },
    "/accountant/appointments": { label: "Appointments", icon: CalendarCheck },
    "/accountant/calendar": { label: "Calendar", icon: CalendarDays },
    "/accountant/client-management": { label: "Client Management", icon: Users },
    "/accountant/certificate": { label: "Certificate", icon: FilePenLine },
    "/accountant/certificate/edit": {
      label: "Edit Certificate",
      icon: PencilLine,
      parentPath: "/accountant/certificate",
    },
    "/accountant/documents": {
      label: "Documents",
      icon: FileText,
      parentPath: "/accountant/client-management",
    },
    "/accountant/business-status": {
      label: "Business Status",
      icon: Building2,
      parentPath: "/accountant/client-management",
    },
    "/accountant/messaging": { label: "Messaging", icon: MessageCircleMore },
    "/accountant/new-client-management": {
      label: "New Client",
      icon: UserPlus,
      parentPath: "/accountant/client-management",
    },
    "/accountant/payment": { label: "Client Payments", icon: ReceiptText },
    "/accountant/payment/methods": {
      label: "Payment Methods",
      icon: PlusSquare,
      parentPath: "/accountant/payment",
    },
    "/accountant/permissions": {
      label: "Permissions",
      icon: ShieldCheck,
      parentPath: "/accountant/users",
    },
    "/accountant/reports": { label: "Reports", icon: BarChart3 },
    ...buildReportBreadcrumbEntries({ basePath: "/accountant", roleKey: "accountant" }),
    "/accountant/scheduling": { label: "Consultation", icon: CalendarClock },
    "/accountant/settings": { label: "Settings", icon: Settings },
    "/accountant/tasks": { label: "Task Management", icon: ClipboardList },
    "/accountant/tasks/client-appointments": {
      label: "Client Appointments",
      icon: CalendarCheck,
      parentPath: "/accountant/tasks",
    },
    "/accountant/users": { label: "User Management", icon: UserCog },
    "/accountant/work-update": { label: "My Tasks", icon: ListTodo },
    "/accountant/work-update/history": {
      label: "History",
      icon: Clock3,
      parentPath: "/accountant/work-update",
    },
  },
  segmentLabels: {
    accountant: { label: "Dashboard", icon: LayoutDashboard },
    create: "Create",
    details: "Details",
    edit: { label: "Edit User", icon: PencilLine },
    users: { label: "Users", icon: Users },
    view: "View",
  },
  // Entries must correspond to routes registered in AppRoutes.jsx; see the note in
  // adminBreadcrumbConfig.js.
  dynamicRoutes: [],
};

export default accountantBreadcrumbConfig;
