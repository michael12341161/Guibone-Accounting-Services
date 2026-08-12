import React, { useEffect, useMemo, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { fetchRoles } from "../../services/api";
import AdminLayout, { adminNavItems } from "../../layouts/AdminLayout";
import { resolveNavKey } from "../../components/layout/layout_utils";
import DashboardHero from "../../components/layout/dashboard_hero";
import ModuleDashboard from "../../components/dashboard/module_dashboard";

export default function AdminDashboard({ user, onLogout }) {
  const location = useLocation();
  const [roles, setRoles] = useState([]);

  const isDashboardPath = location.pathname === "/admin" || location.pathname === "/admin/";

  // Only the role catalogue is fetched here; every card and chart is loaded by
  // ModuleDashboard from the same endpoints every other board uses. The
  // catalogue lets the User Roles chart show a brand new role at zero before
  // anyone is assigned to it, which the counts alone cannot do.
  useEffect(() => {
    if (!isDashboardPath) return undefined;

    let mounted = true;
    fetchRoles()
      .then((res) => {
        if (mounted && Array.isArray(res?.data?.roles)) setRoles(res.data.roles);
      })
      .catch(() => {});

    return () => {
      mounted = false;
    };
  }, [isDashboardPath]);

  const currentKey = useMemo(
    () => resolveNavKey(location.pathname, adminNavItems, "/admin"),
    [location.pathname]
  );
  const isUserManagementPage = currentKey === "users" || currentKey === "permissions";

  return (
    <AdminLayout user={user} onLogout={onLogout}>
      {!isUserManagementPage && !location.pathname.startsWith("/admin/settings") && (
        currentKey === "dashboard" ? (
          <DashboardHero user={user} />
        ) : (
          <div className="mb-6">
            <h1 className="text-2xl font-semibold text-slate-800">
              {(() => {
                if (currentKey === "client-management") return "";
                if (currentKey === "documents") return "";
                if (currentKey === "certificate") return "";
                if (currentKey === "certificate-menu") return "";
                if (currentKey === "certificate-view") return "";
                if (currentKey === "edit-certificate") return "";
                if (currentKey === "business-status") return "";
                if (currentKey === "client-list") return "";
                if (currentKey === "new-client-management") return "";
                if (currentKey === "payment-review") return "";
                if (currentKey === "payment-methods") return "";
                if (currentKey === "appointments") return "";
                if (currentKey === "scheduling") return "";
                if (currentKey === "tasks") return "";
                if (currentKey === "work-update") return "";
                if (currentKey === "new-services") return "";
                if (currentKey === "reports") return "";
                return currentKey.charAt(0).toUpperCase() + currentKey.slice(1);
              })()}
            </h1>
          </div>
        )
      )}

      <Outlet />

      {isDashboardPath && (
        <ModuleDashboard user={user} active={isDashboardPath} extraRoles={roles} scope="admin" />
      )}
    </AdminLayout>
  );
}
