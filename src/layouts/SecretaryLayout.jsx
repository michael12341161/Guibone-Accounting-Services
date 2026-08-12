import React, { useMemo, useState } from "react";
import {
  BarChart3,
  Building2,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  ClipboardList,
  FilePenLine,
  FileText,
  FileUp,
  ListTodo,
  KeyRound,
  LayoutDashboard,
  LogOut,
  MessageCircleMore,
  PlusSquare,
  ReceiptText,
  UserCog,
  UserPlus,
  UserRound,
  Users,
} from "lucide-react";
import { appLogo } from "../assets/branding";
import { DashboardShell } from "../components/layout/dashboard_shell";
import { LayoutHeaderActions } from "../components/layout/layout_header_actions";
import RouteBreadcrumbs from "../components/navigation/RouteBreadcrumbs";
import { secretaryBreadcrumbConfig } from "../config/secretaryBreadcrumbConfig";
import { getProfileMenuExpiryLabel, getUserDisplayName } from "../components/layout/layout_utils";
import { useModulePermissions } from "../context/ModulePermissionsContext";
import { useAuth } from "../hooks/useAuth";
import { useClientManagementAttentionCounts } from "../hooks/useClientManagementAttentionCounts";
import { usePendingAppointmentRequestCount } from "../hooks/usePendingAppointmentRequestCount";
import { usePendingConsultationRequestCount } from "../hooks/usePendingConsultationRequestCount";
import { useTaskManagementAttentionCounts } from "../hooks/useTaskManagementAttentionCounts";
import ForgotPasswordModal from "../Pages/auth/forgot_password";
import SecretaryProfile from "../Pages/profile/SecretaryProfile";
import { resolveBackendAssetUrl } from "../services/api";
import {
  buildPendingClientProfileMessage,
  buildPendingNewClientRegistrationMessage,
} from "../utils/client_attention";
import { filterNavItemsByAccess } from "../utils/module_permissions";
import { buildReportNavChildren } from "../Pages/reports/report_registry";
import {
  buildPendingAppointmentRequestMessage,
  buildPendingConsultationRequestMessage,
} from "../utils/request_attention";
import {
  buildPendingClientAppointmentTaskMessage,
  buildPendingMyTaskStepMessage,
  buildPendingTaskListMessage,
} from "../utils/task_attention";

const sidebarIconProps = {
  className: "h-5 w-5",
  strokeWidth: 1.5,
};

const menuIconProps = {
  className: "h-4 w-4",
  strokeWidth: 1.5,
};

export const secretaryNavItems = [
  {
    key: "dashboard",
    label: "Dashboard",
    to: "/secretary",
    icon: <LayoutDashboard {...sidebarIconProps} />,
    accessKey: "dashboard",
  },
  {
    key: "client-management",
    label: "Client Management",
    icon: <Users {...sidebarIconProps} />,
    sectionLabel: "Client Management",
    accessKey: "client-management",
    children: [
      {
        key: "client-list",
        label: "Clients",
        to: "/secretary/client-management",
        icon: <Users {...sidebarIconProps} />,
        accessKey: "client-management",
      },
      {
        key: "new-client-management",
        label: "New Client",
        to: "/secretary/new-client-management",
        icon: <UserPlus {...sidebarIconProps} />,
        accessKey: "new-client-management",
      },
      {
        key: "documents",
        label: "Documents",
        to: "/secretary/documents",
        icon: <FileText {...sidebarIconProps} />,
        accessKey: "documents",
      },
      {
        key: "business-status",
        label: "Business Status",
        to: "/secretary/business-status",
        icon: <Building2 {...sidebarIconProps} />,
        accessKey: "business-status",
      },
    ],
  },
  {
    key: "client-reports",
    label: "Client Reports",
    to: "/secretary/client-reports",
    icon: <FileUp {...sidebarIconProps} />,
    sectionLabel: "Client Reports",
    accessKey: "client-reports",
  },
  {
    key: "certificate-menu",
    label: "Certificate Template",
    icon: <FilePenLine {...sidebarIconProps} />,
    sectionLabel: "Certificate",
    accessKey: "certificate",
    children: [
      {
        key: "certificate-view",
        label: "Certificate",
        to: "/secretary/certificate",
        end: true,
        icon: <FileText {...sidebarIconProps} />,
        accessKey: "certificate",
      },
      {
        key: "edit-certificate",
        label: "Edit Certificate",
        to: "/secretary/certificate/edit",
        icon: <FilePenLine {...sidebarIconProps} />,
        accessKey: "edit-certificate",
      },
    ],
  },
  {
    key: "appointments",
    label: "Appointments",
    to: "/secretary/appointments",
    icon: <CalendarCheck {...sidebarIconProps} />,
    sectionLabel: "Concerns & Services",
    accessKey: "appointments",
  },
  {
    key: "scheduling",
    label: "Consultation",
    to: "/secretary/scheduling",
    icon: <CalendarClock {...sidebarIconProps} />,
    accessKey: "scheduling",
  },
  {
    key: "payment-management",
    label: "Payment",
    icon: <ReceiptText {...sidebarIconProps} />,
    sectionLabel: "Billing",
    accessKey: "payment",
    badgeLabel: "Receipts",
    children: [
      {
        key: "payment-review",
        label: "Client Payments",
        to: "/secretary/payment",
        end: true,
        icon: <ReceiptText {...sidebarIconProps} />,
        accessKey: "payment",
      },
      {
        key: "payment-methods",
        label: "Payment Methods",
        to: "/secretary/payment/methods",
        icon: <PlusSquare {...sidebarIconProps} />,
        accessKey: "payment-methods",
      },
    ],
  },
  {
    key: "task-management",
    label: "Task Management",
    icon: <ClipboardList {...sidebarIconProps} />,
    sectionLabel: "Workspace",
    accessKey: "tasks",
    children: [
      {
        key: "tasks",
        label: "Tasks",
        to: "/secretary/tasks",
        end: true,
        icon: <ClipboardList {...sidebarIconProps} />,
        accessKey: "tasks",
      },
      {
        key: "client-appointments",
        label: "Client Appointments",
        to: "/secretary/tasks/client-appointments",
        icon: <CalendarCheck {...sidebarIconProps} />,
        accessKey: "tasks",
        actionKey: "client-appointments",
      },
      {
        key: "work-update",
        label: "My Tasks",
        to: "/secretary/work-update",
        icon: <ListTodo {...sidebarIconProps} />,
        accessKey: "work-update",
      },
    ],
  },
  {
    key: "messaging",
    label: "Messaging",
    to: "/secretary/messaging",
    icon: <MessageCircleMore {...sidebarIconProps} />,
    sectionLabel: "Communication",
    accessKey: "messaging",
  },
  {
    key: "calendar",
    label: "Calendar",
    to: "/secretary/calendar",
    icon: <CalendarDays {...sidebarIconProps} />,
    sectionLabel: "Event Calendar",
    accessKey: "calendar",
  },
  {
    key: "reports",
    label: "Reports",
    icon: <BarChart3 {...sidebarIconProps} />,
    sectionLabel: "Insights",
    accessKey: "reports",
    children: buildReportNavChildren({
      basePath: "/secretary",
      roleKey: "secretary",
      iconProps: sidebarIconProps,
    }),
  },
  {
    key: "user-management",
    label: "User Management",
    to: "/secretary/users",
    icon: <UserCog {...sidebarIconProps} />,
    sectionLabel: "System Users",
    accessKey: "user-management",
  },
];

export default function SecretaryLayout({ user, onLogout, children }) {
  const { login } = useAuth();
  const [profileOpen, setProfileOpen] = useState(false);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const { permissions } = useModulePermissions();
  const { clientPendingCount, newClientPendingCount } = useClientManagementAttentionCounts();
  const pendingAppointmentRequestCount = usePendingAppointmentRequestCount();
  const pendingConsultationRequestCount = usePendingConsultationRequestCount();
  const { taskPendingCount, clientAppointmentPendingCount, myTaskPendingCount } = useTaskManagementAttentionCounts();
  const displayName = useMemo(() => getUserDisplayName(user), [user]);
  const passwordExpiryLabel = useMemo(() => getProfileMenuExpiryLabel(user), [user]);
  const avatarSrc = useMemo(() => resolveBackendAssetUrl(user?.profile_image), [user]);
  const navItems = useMemo(() => {
    const filteredItems = filterNavItemsByAccess(user, secretaryNavItems, permissions);

    const clientProfileHelperText =
      clientPendingCount > 0
        ? buildPendingClientProfileMessage(clientPendingCount)
        : "";
    const newClientHelperText =
      newClientPendingCount > 0
        ? buildPendingNewClientRegistrationMessage(newClientPendingCount)
        : "";
    const appointmentHelperText =
      pendingAppointmentRequestCount > 0
        ? buildPendingAppointmentRequestMessage(pendingAppointmentRequestCount)
        : "";
    const consultationHelperText =
      pendingConsultationRequestCount > 0
        ? buildPendingConsultationRequestMessage(pendingConsultationRequestCount)
        : "";
    const taskListHelperText =
      taskPendingCount > 0
        ? buildPendingTaskListMessage(taskPendingCount)
        : "";
    const clientAppointmentTaskHelperText =
      clientAppointmentPendingCount > 0
        ? buildPendingClientAppointmentTaskMessage(clientAppointmentPendingCount)
        : "";
    const myTaskHelperText =
      myTaskPendingCount > 0
        ? buildPendingMyTaskStepMessage(myTaskPendingCount)
        : "";

    return filteredItems.map((item) => {
      if (item?.key === "client-management") {
        const children = (Array.isArray(item.children) ? item.children : []).map((child) => {
          if (child?.key === "client-list" && clientPendingCount > 0) {
            return {
              ...child,
              badgeCount: clientPendingCount,
              helperText: clientProfileHelperText,
            };
          }

          if (child?.key === "new-client-management" && newClientPendingCount > 0) {
            return {
              ...child,
              badgeCount: newClientPendingCount,
              helperText: newClientHelperText,
            };
          }

          return child;
        });
        const visibleClientManagementCount = children.reduce((total, child) => {
          const badgeCount = Math.max(0, Math.trunc(Number(child?.badgeCount) || 0));
          return total + (badgeCount > 0 ? 1 : 0);
        }, 0);

        return visibleClientManagementCount > 0
          ? {
              ...item,
              children,
              badgeCount: visibleClientManagementCount,
            }
          : {
              ...item,
              children,
            };
      }

      if (item?.key === "appointments" && pendingAppointmentRequestCount > 0) {
        return {
          ...item,
          badgeCount: pendingAppointmentRequestCount,
          helperText: appointmentHelperText,
        };
      }

      if (item?.key === "scheduling" && pendingConsultationRequestCount > 0) {
        return {
          ...item,
          badgeCount: pendingConsultationRequestCount,
          helperText: consultationHelperText,
        };
      }

      if (item?.key === "task-management") {
        const children = (Array.isArray(item.children) ? item.children : []).map((child) => {
          if (child?.key === "tasks" && taskPendingCount > 0) {
            return {
              ...child,
              badgeCount: taskPendingCount,
              helperText: taskListHelperText,
            };
          }

          if (child?.key === "client-appointments" && clientAppointmentPendingCount > 0) {
            return {
              ...child,
              badgeCount: clientAppointmentPendingCount,
              helperText: clientAppointmentTaskHelperText,
            };
          }

          if (child?.key === "work-update" && myTaskPendingCount > 0) {
            return {
              ...child,
              badgeCount: myTaskPendingCount,
              helperText: myTaskHelperText,
            };
          }

          return child;
        });
        const visibleTaskManagementCount = children.reduce((total, child) => {
          const badgeCount = Math.max(0, Math.trunc(Number(child?.badgeCount) || 0));
          return total + (badgeCount > 0 ? 1 : 0);
        }, 0);

        return visibleTaskManagementCount > 0
          ? {
              ...item,
              children,
              badgeCount: visibleTaskManagementCount,
            }
          : {
              ...item,
              children,
            };
      }

      return item;
    });
  }, [
    clientPendingCount,
    newClientPendingCount,
    pendingAppointmentRequestCount,
    pendingConsultationRequestCount,
    taskPendingCount,
    clientAppointmentPendingCount,
    myTaskPendingCount,
    permissions,
    user,
  ]);
  const profileItems = useMemo(() => {
    const items = [
      {
        key: "change-password",
        label: "Change Password",
        onClick: () => setChangePasswordOpen(true),
        icon: <KeyRound {...menuIconProps} />,
        badgeLabel: passwordExpiryLabel || undefined,
      },
      {
        key: "profile",
        label: "Profile",
        onClick: () => setProfileOpen(true),
        icon: <UserRound {...menuIconProps} />,
      },
    ];

    if (onLogout) {
      items.push({
        key: "logout",
        label: "Log Out",
        tone: "danger",
        onClick: onLogout,
        icon: <LogOut {...menuIconProps} />,
        separatorBefore: true,
      });
    }

    return items;
  }, [onLogout, passwordExpiryLabel]);

  const handleProfileUpdated = (nextProfile) => {
    if (!nextProfile || typeof nextProfile !== "object") return;

    login({
      ...user,
      ...nextProfile,
      username: nextProfile.username ?? nextProfile.email ?? user?.username ?? null,
      email: nextProfile.email ?? user?.email ?? null,
      first_name:
        nextProfile.first_name ?? nextProfile.employee_first_name ?? user?.first_name ?? user?.employee_first_name ?? null,
      middle_name:
        nextProfile.middle_name ??
        nextProfile.employee_middle_name ??
        user?.middle_name ??
        user?.employee_middle_name ??
        null,
      last_name:
        nextProfile.last_name ?? nextProfile.employee_last_name ?? user?.last_name ?? user?.employee_last_name ?? null,
      profile_image: nextProfile.profile_image ?? nextProfile.Profile_Image ?? user?.profile_image ?? null,
    });
  };

  return (
    <DashboardShell
      navItems={navItems}
      navbarProps={{
        logoSrc: appLogo,
        logoAlt: "Guibone Accounting Services",
        title: "Guibone Accounting Services",
        userName: displayName,
        profileDisplayName: displayName,
        profileRole: "Secretary",
        profileMeta: user?.email || user?.username || "",
        avatarSrc,
        rightContent: <LayoutHeaderActions />,
        onLogout,
        profileItems,
      }}
      sidebarProps={{
        headerVariant: "card",
        profileName: "",
        profileTitle: "Secretary",
        profileMeta: user?.email || user?.username || "",
        profileAvatarSrc: avatarSrc,
        showProfileAvatar: false,
        profilePlacement: "bottom",
      }}
      footerProps={{ title: null, subtitle: "Secretary workspace" }}
      desktopSidebarCollapsible
      desktopSidebarCollapseMode="icons"
    >
      <>
        <RouteBreadcrumbs config={secretaryBreadcrumbConfig} />
        {children}
      </>
      <SecretaryProfile
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        user={user}
        onProfileUpdated={handleProfileUpdated}
      />
      <ForgotPasswordModal
        open={changePasswordOpen}
        onClose={() => setChangePasswordOpen(false)}
        defaultEmail={user?.email || ""}
        passwordExpiryDaysOverride={user?.security_settings?.passwordExpiryDays ?? null}
        securitySettingsOverride={user?.security_settings ?? null}
      />
    </DashboardShell>
  );
}
