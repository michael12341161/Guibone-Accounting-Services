import React, { useCallback, useMemo } from "react";
import { Outlet, useLocation } from "react-router-dom";
import AccountantLayout, { accountantNavItems } from "../../layouts/AccountantLayout";
import { ModuleAccessGate } from "../../components/layout/module_access_gate";
import { resolveNavKey } from "../../components/layout/layout_utils";
import DashboardHero from "../../components/layout/dashboard_hero";
import ModuleDashboard from "../../components/dashboard/module_dashboard";
import { useModulePermissions } from "../../context/ModulePermissionsContext";
import { hasModuleAccess } from "../../utils/module_permissions";

export default function AccountantDashboard({ user, onLogout }) {
  const { permissions } = useModulePermissions();
  const location = useLocation();

  const persistedUser = (() => {
    try {
      const raw = sessionStorage.getItem("session:user");
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  })();
  const effectiveUser = user ?? persistedUser;
  const userId = effectiveUser?.id;

  // Keeps the accountant's numbers personal rather than system-wide: the shared
  // catalogue counts whatever the task endpoint returns, and this board has
  // always shown only the work assigned to the signed-in accountant.
  const taskFilter = useCallback(
    (task) => {
      if (!userId) return true;
      const assigneeId = Number(task?.accountant_id || task?.user_id || task?.User_ID || 0);
      const partnerId = Number(task?.partner_id || 0);
      return assigneeId === Number(userId) || partnerId === Number(userId);
    },
    [userId]
  );

  const currentKey = useMemo(
    () => resolveNavKey(location.pathname, accountantNavItems, "/accountant"),
    [location.pathname]
  );
  const isUserManagementPage = currentKey === "users" || currentKey === "permissions";
  const canViewDashboard = hasModuleAccess(user, "dashboard", permissions);
  const isDashboardPath = location.pathname === "/accountant" || location.pathname === "/accountant/";

  return (
    <AccountantLayout user={user} onLogout={onLogout}>
      {!isUserManagementPage && !location.pathname.startsWith("/accountant/settings") && (
        currentKey === "dashboard" && canViewDashboard ? (
          <DashboardHero user={effectiveUser} />
        ) : currentKey !== "dashboard" ? (
          <div className="mb-6">
            <h1 className="text-2xl font-semibold text-slate-800">
              {(() => {
                const hideTitle = [
                  "client-management",
                  "documents",
                  "certificate",
                  "certificate-menu",
                  "certificate-view",
                  "edit-certificate",
                  "business-status",
                  "client-list",
                  "new-client-management",
                  "appointments",
                  "scheduling",
                  "tasks",
                  "work-update",
                  "reports",
                  "task-management",
                  "messaging",
                  "calendar",
                  "settings",
                ];
                if (hideTitle.includes(currentKey)) {
                  return "";
                }
                return currentKey.charAt(0).toUpperCase() + currentKey.slice(1);
              })()}
            </h1>
          </div>
        ) : null
      )}

      <Outlet />

      {isDashboardPath && (
        <ModuleAccessGate moduleKey="dashboard">
          <ModuleDashboard
            user={user}
            active={isDashboardPath && canViewDashboard}
            taskFilter={taskFilter}
            scope="accountant"
          />
        </ModuleAccessGate>
      )}
    </AccountantLayout>
  );
}
