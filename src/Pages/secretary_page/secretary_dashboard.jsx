import React, { useMemo } from "react";
import { Outlet, useLocation } from "react-router-dom";
import SecretaryLayout, { secretaryNavItems } from "../../layouts/SecretaryLayout";
import { ModuleAccessGate } from "../../components/layout/module_access_gate";
import { resolveNavKey } from "../../components/layout/layout_utils";
import DashboardHero from "../../components/layout/dashboard_hero";
import ModuleDashboard from "../../components/dashboard/module_dashboard";
import { useModulePermissions } from "../../context/ModulePermissionsContext";
import { hasModuleAccess } from "../../utils/module_permissions";

export default function SecretaryDashboard({ user, onLogout }) {
  const { permissions } = useModulePermissions();
  const location = useLocation();

  const currentKey = useMemo(
    () => resolveNavKey(location.pathname, secretaryNavItems, "/secretary"),
    [location.pathname]
  );
  const canViewDashboard = hasModuleAccess(user, "dashboard", permissions);
  const isDashboardPath = location.pathname === "/secretary" || location.pathname === "/secretary/";

  return (
    <SecretaryLayout user={user} onLogout={onLogout}>
      {currentKey !== "client-management" &&
        currentKey !== "new-client-management" &&
        currentKey !== "documents" &&
        currentKey !== "certificate-menu" &&
        currentKey !== "certificate-view" &&
        currentKey !== "edit-certificate" &&
        currentKey !== "business-status" &&
        currentKey !== "tasks" &&
        currentKey !== "appointments" &&
        currentKey !== "user-management" &&
        currentKey !== "reports" &&
        currentKey !== "work-update" &&
        (currentKey !== "dashboard" || canViewDashboard) && (
        currentKey === "dashboard" ? (
          <DashboardHero user={user} />
        ) : (
          <div className="mb-6">
            <h1 className="text-2xl font-semibold text-slate-800">
              {currentKey === "scheduling"
                ? "Consultation"
                : currentKey.charAt(0).toUpperCase() + currentKey.slice(1)}
            </h1>
          </div>
        )
      )}

      <Outlet />

      {isDashboardPath && (
        <ModuleAccessGate moduleKey="dashboard">
          <ModuleDashboard user={user} active={isDashboardPath && canViewDashboard} scope="secretary" />
        </ModuleAccessGate>
      )}
    </SecretaryLayout>
  );
}
