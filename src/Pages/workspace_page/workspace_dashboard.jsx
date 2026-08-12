import React, { useMemo } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { normalizePath, resolveNavKey } from "../../components/layout/layout_utils";
import DashboardHero from "../../components/layout/dashboard_hero";
import ModuleDashboard from "../../components/dashboard/module_dashboard";
import { getHomePathForRole } from "../../context/AuthContext";
import WorkspaceLayout, { buildWorkspaceNavItems } from "../../layouts/WorkspaceLayout";

export default function WorkspaceDashboard({ user, onLogout }) {
  const location = useLocation();
  const homePath = useMemo(() => getHomePathForRole(user), [user]);
  const workspaceNavItems = useMemo(() => buildWorkspaceNavItems(homePath), [homePath]);
  const currentKey = useMemo(
    () => resolveNavKey(location.pathname, workspaceNavItems, homePath),
    [homePath, location.pathname, workspaceNavItems]
  );
  const isHomePage = normalizePath(location.pathname) === normalizePath(homePath);

  return (
    <WorkspaceLayout user={user} onLogout={onLogout}>
      {currentKey === "dashboard" ? <DashboardHero user={user} /> : null}

      <Outlet />

      {isHomePage && <ModuleDashboard user={user} active={isHomePage} />}
    </WorkspaceLayout>
  );
}
