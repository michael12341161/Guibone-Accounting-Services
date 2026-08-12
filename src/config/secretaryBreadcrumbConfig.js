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
  UserCog,
  UserPlus,
  Users,
} from "lucide-react";
import { buildReportBreadcrumbEntries } from "../Pages/reports/report_registry";

export const secretaryBreadcrumbConfig = {
  basePath: "/secretary",
  hiddenPaths: ["/secretary"],
  exactPaths: {
    "/secretary": { label: "Dashboard", icon: LayoutDashboard },
    "/secretary/appointments": { label: "Appointments", icon: CalendarCheck },
    "/secretary/business-status": {
      label: "Business Status",
      icon: Building2,
      parentPath: "/secretary/client-management",
    },
    "/secretary/calendar": { label: "Calendar", icon: CalendarDays },
    "/secretary/client-management": { label: "Client Management", icon: Users },
    "/secretary/certificate": { label: "Certificate", icon: FilePenLine },
    "/secretary/certificate/edit": {
      label: "Edit Certificate",
      icon: PencilLine,
      parentPath: "/secretary/certificate",
    },
    "/secretary/documents": {
      label: "Documents",
      icon: FileText,
      parentPath: "/secretary/client-management",
    },
    "/secretary/client-reports": { label: "Client Reports", icon: FileUp },
    "/secretary/messaging": { label: "Messaging", icon: MessageCircleMore },
    "/secretary/new-client-management": {
      label: "New Client",
      icon: UserPlus,
      parentPath: "/secretary/client-management",
    },
    "/secretary/payment": { label: "Client Payments", icon: ReceiptText },
    "/secretary/payment/methods": {
      label: "Payment Methods",
      icon: PlusSquare,
      parentPath: "/secretary/payment",
    },
    "/secretary/reports": { label: "Reports", icon: BarChart3, accessKey: "reports" },
    ...buildReportBreadcrumbEntries({ basePath: "/secretary", roleKey: "secretary", accessKey: "reports" }),
    "/secretary/scheduling": { label: "Consultation", icon: CalendarClock },
    "/secretary/tasks": { label: "Task Management", icon: ClipboardList },
    "/secretary/tasks/client-appointments": {
      label: "Client Appointments",
      icon: CalendarCheck,
      parentPath: "/secretary/tasks",
    },
    "/secretary/users": { label: "User Management", icon: UserCog },
    "/secretary/work-update": { label: "My Tasks", icon: ListTodo },
    "/secretary/work-update/history": {
      label: "History",
      icon: Clock3,
      parentPath: "/secretary/work-update",
    },
  },
  segmentLabels: {
    secretary: { label: "Dashboard", icon: LayoutDashboard },
    create: "Create",
    details: "Details",
    edit: "Edit",
    view: "View",
  },
  dynamicRoutes: [],
};

export default secretaryBreadcrumbConfig;
