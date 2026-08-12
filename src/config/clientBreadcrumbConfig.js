import {
  Award,
  Building2,
  CalendarCheck,
  CalendarDays,
  Clock3,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  ListChecks,
  MessageCircleMore,
  ReceiptText,
} from "lucide-react";

export const clientBreadcrumbConfig = {
  basePath: "/client",
  hiddenPaths: ["/client"],
  exactPaths: {
    "/client": { label: "Dashboard", icon: LayoutDashboard },
    "/client/appointment": { label: "Appointment", icon: CalendarCheck },
    "/client/businesses": { label: "Business", icon: Building2 },
    "/client/documents": {
      label: "Documents",
      icon: FileText,
      parentPath: "/client/businesses",
    },
    "/client/payment": { label: "Payment", icon: ReceiptText },
    "/client/payment/history": {
      label: "Payment History",
      icon: Clock3,
      parentPath: "/client/payment",
    },
    "/client/certificate": { label: "My Certificate", icon: Award },
    "/client/reports": { label: "My Reports", icon: FileSpreadsheet },
    "/client/calendar": { label: "Calendar", icon: CalendarDays },
    "/client/messaging": { label: "Messaging", icon: MessageCircleMore },
    "/client/work-progress": { label: "Work Progress", icon: ListChecks },
    "/client/work-progress/history": {
      label: "History",
      icon: Clock3,
      parentPath: "/client/work-progress",
    },
  },
  segmentLabels: {
    client: { label: "Dashboard", icon: LayoutDashboard },
    create: "Create",
    details: "Details",
    edit: "Edit",
    view: "View",
  },
  dynamicRoutes: [],
};

export default clientBreadcrumbConfig;
