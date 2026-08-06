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
  KeyRound,
  LayoutDashboard,
  ListTodo,
  LogOut,
  MessageCircleMore,
  PlusSquare,
  ReceiptText,
  Settings,
  ShieldCheck,
  UserCog,
  UserPlus,
  UserRound,
  Users,
} from "lucide-react";
import { appLogo } from "../assets/branding";
import { DashboardShell } from "../components/layout/dashboard_shell";
import { LayoutHeaderActions } from "../components/layout/layout_header_actions";
import { getProfileMenuExpiryLabel, getUserDisplayName } from "../components/layout/layout_utils";
import RouteBreadcrumbs from "../components/navigation/RouteBreadcrumbs";
import { accountantBreadcrumbConfig } from "../config/accountantBreadcrumbConfig";
import { useModulePermissions } from "../context/ModulePermissionsContext";
import { useAuth } from "../hooks/useAuth";
import { useTaskManagementAttentionCounts } from "../hooks/useTaskManagementAttentionCounts";
import ForgotPasswordModal from "../Pages/auth/forgot_password";
import AccountantProfile from "../Pages/profile/AccountantProfile";
import { resolveBackendAssetUrl } from "../services/api";
import { filterNavItemsByAccess } from "../utils/module_permissions";
import { buildReportNavChildren } from "../Pages/reports/report_registry";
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

export const accountantNavItems = [
  {
    key: "dashboard",
    label: "Dashboard",
    to: "/accountant",
    icon: <LayoutDashboard {...sidebarIconProps} />,
    accessKey: "dashboard",
  },
  {
    key: "client-management",
    label: "Client List",
    icon: <Users {...sidebarIconProps} />,
    sectionLabel: "Client Management",
    accessKey: "client-management",
    children: [
      {
        key: "client-list",
        label: "Clients",
        to: "/accountant/client-management",
        icon: <Users {...sidebarIconProps} />,
        accessKey: "client-management",
      },
      {
        key: "new-client-management",
        label: "New Client",
        to: "/accountant/new-client-management",
        icon: <UserPlus {...sidebarIconProps} />,
        accessKey: "new-client-management",
      },
      {
        key: "documents",
        label: "Documents",
        to: "/accountant/documents",
        icon: <FileText {...sidebarIconProps} />,
        accessKey: "documents",
      },
      {
        key: "business-status",
        label: "Business Status",
        to: "/accountant/business-status",
        icon: <Building2 {...sidebarIconProps} />,
        accessKey: "business-status",
      },
    ],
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
        to: "/accountant/certificate",
        end: true,
        icon: <FileText {...sidebarIconProps} />,
        accessKey: "certificate",
      },
      {
        key: "edit-certificate",
        label: "Edit Certificate",
        to: "/accountant/certificate/edit",
        icon: <FilePenLine {...sidebarIconProps} />,
        accessKey: "edit-certificate",
      },
    ],
  },
  {
    key: "appointments",
    label: "Appointments",
    to: "/accountant/appointments",
    icon: <CalendarCheck {...sidebarIconProps} />,
    sectionLabel: "Concerns & Services",
    accessKey: "appointments",
  },
  {
    key: "scheduling",
    label: "Consultation",
    to: "/accountant/scheduling",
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
        to: "/accountant/payment",
        end: true,
        icon: <ReceiptText {...sidebarIconProps} />,
        accessKey: "payment",
      },
      {
        key: "payment-methods",
        label: "Payment Methods",
        to: "/accountant/payment/methods",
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
        to: "/accountant/tasks",
        icon: <ClipboardList {...sidebarIconProps} />,
        accessKey: "tasks",
      },
      {
        key: "work-update",
        label: "My Tasks",
        to: "/accountant/work-update",
        icon: <ListTodo {...sidebarIconProps} />,
        accessKey: "work-update",
      },
    ],
  },
  {
    key: "messaging",
    label: "Messaging",
    to: "/accountant/messaging",
    icon: <MessageCircleMore {...sidebarIconProps} />,
    sectionLabel: "Communication",
    accessKey: "messaging",
  },
  {
    key: "calendar",
    label: "Calendar",
    to: "/accountant/calendar",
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
      basePath: "/accountant",
      roleKey: "accountant",
      iconProps: sidebarIconProps,
    }),
  },
  {
    key: "user-management",
    label: "User Management",
    icon: <UserCog {...sidebarIconProps} />,
    sectionLabel: "System Users",
    accessKey: "user-management",
    children: [
      {
        key: "users",
        label: "Users",
        to: "/accountant/users",
        icon: <Users {...sidebarIconProps} />,
        accessKey: "user-management",
      },
      {
        key: "permissions",
        label: "Permissions",
        to: "/accountant/permissions",
        icon: <ShieldCheck {...sidebarIconProps} />,
        accessKey: "permissions",
      },
    ],
  },
  {
    key: "settings",
    label: "Settings",
    to: "/accountant/settings",
    icon: <Settings {...sidebarIconProps} />,
    accessKey: "settings",
  },
];

export default function AccountantLayout({ user, onLogout, children }) {
  const { login } = useAuth();
  const [profileOpen, setProfileOpen] = useState(false);
  const [changePasswordOpen, setChangePasswordOpen] = useState(false);
  const { permissions } = useModulePermissions();
  const { taskPendingCount, clientAppointmentPendingCount, myTaskPendingCount } = useTaskManagementAttentionCounts();
  const displayName = useMemo(() => getUserDisplayName(user), [user]);
  const passwordExpiryLabel = useMemo(() => getProfileMenuExpiryLabel(user), [user]);
  const avatarSrc = useMemo(() => resolveBackendAssetUrl(user?.profile_image), [user]);
  const navItems = useMemo(() => {
    const filteredItems = filterNavItemsByAccess(user, accountantNavItems, permissions);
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
  }, [clientAppointmentPendingCount, myTaskPendingCount, permissions, taskPendingCount, user]);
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
      username: nextProfile.username ?? user?.username ?? null,
      email: nextProfile.email ?? user?.email ?? null,
      first_name:
        nextProfile.first_name ?? nextProfile.employee_first_name ?? user?.first_name ?? user?.employee_first_name ?? null,
      middle_name:
        nextProfile.middle_name ??
        nextProfile.employee_middle_name ??
        user?.middle_name ??
        user?.employee_middle_name ??
        null,
      last_name: nextProfile.last_name ?? nextProfile.employee_last_name ?? user?.last_name ?? user?.employee_last_name ?? null,
      profile_image: nextProfile.profile_image ?? user?.profile_image ?? null,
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
        profileRole: "Accountant",
        profileMeta: user?.email || user?.username || "",
        avatarSrc,
        rightContent: <LayoutHeaderActions />,
        onLogout,
        profileItems,
      }}
      sidebarProps={{
        headerVariant: "card",
        profileName: "",
        profileTitle: "Accountant",
        profileMeta: user?.email || user?.username || "",
        profileAvatarSrc: avatarSrc,
        showProfileAvatar: false,
        profilePlacement: "bottom",
      }}
      footerProps={{ subtitle: "Accountant workspace" }}
      desktopSidebarCollapsible
      desktopSidebarCollapseMode="icons"
    >
      <>
        <RouteBreadcrumbs config={accountantBreadcrumbConfig} />
        {children}
      </>
      <AccountantProfile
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
