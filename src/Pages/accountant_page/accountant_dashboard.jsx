import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { AUTO_REFRESH_INTERVAL_MS, startAutoRefresh } from "../../components/auto/autoRefreshConfig";
import { api } from "../../services/api";
import AccountantLayout, { accountantNavItems } from "../../layouts/AccountantLayout";
import { ModuleAccessGate } from "../../components/layout/module_access_gate";
import { resolveNavKey } from "../../components/layout/layout_utils";
import DashboardHero from "../../components/layout/dashboard_hero";
import { useModulePermissions } from "../../context/ModulePermissionsContext";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/UI/card";
import PieChart from "../../components/charts/PieChart";
import Barchart from "../../components/charts/Barchart";
import { hasModuleAccess } from "../../utils/module_permissions";
import { isOpenTaskRecord } from "../../utils/dashboard_counts";

const fetchDashboardTasks = () =>
  api.get("task_list.php", {
    monitoringChangeResources: ["tasks"],
    params: { view: "dashboard" },
  });

const STATUS_COLORS = {
  Completed: "#10b981",
  Incomplete: "#f97316",
  "In Progress": "#0ea5e9",
  Declined: "#f43f5e",
  Pending: "#f59e0b",
  Other: "#94a3b8",
};

const PRIORITY_COLORS = {
  High: "#f43f5e",
  Medium: "#f59e0b",
  Low: "#10b981",
  Other: "#94a3b8",
};

const priorityMeta = (priorityRaw) => {
  const p = String(priorityRaw || "").trim().toLowerCase();
  if (p === "high" || p === "urgent") return { label: "High", cls: "bg-rose-50 text-rose-700 border-rose-200" };
  if (p === "medium" || p === "normal") return { label: "Medium", cls: "bg-amber-50 text-amber-800 border-amber-200" };
  if (p === "low") return { label: "Low", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" };
  return { label: priorityRaw ? String(priorityRaw) : "-", cls: "bg-slate-50 text-slate-700 border-slate-200" };
};

const extractMetaFromDescription = (descRaw) => {
  const desc = String(descRaw || "");
  const get = (key) => {
    const re = new RegExp(`^\\s*\\[${key}\\]\\s*(.+?)\\s*$`, "im");
    const m = desc.match(re);
    return m?.[1]?.trim() || "";
  };
  return { priority: get("Priority"), deadline: get("Deadline"), progress: get("Progress") };
};

export default function AccountantDashboard({ user, onLogout }) {
  const { permissions } = useModulePermissions();
  const [tasks, setTasks] = useState([]);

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
  const isVisibleToCurrentAccountant = useCallback((task) => {
    if (!userId) return true;
    const assigneeId = Number(task?.accountant_id || task?.user_id || task?.User_ID || 0);
    const partnerId = Number(task?.partner_id || 0);
    return assigneeId === Number(userId) || partnerId === Number(userId);
  }, [userId]);
  const location = useLocation();
  const currentKey = useMemo(
    () => resolveNavKey(location.pathname, accountantNavItems, "/accountant"),
    [location.pathname]
  );
  const isUserManagementPage = currentKey === "users" || currentKey === "permissions";
  const canViewDashboard = hasModuleAccess(user, "dashboard", permissions);

  useEffect(() => {
    if (!canViewDashboard) {
      return undefined;
    }

    let stop = false;
    (async () => {
      try {
        const res = await fetchDashboardTasks();
        if (!stop) {
          const list = Array.isArray(res.data?.tasks) ? res.data.tasks : [];
          const mine = userId ? list.filter(isVisibleToCurrentAccountant) : list;
          setTasks(mine);
        }
      } catch (e) {
        if (!stop) {
          // Swallow errors for now; dashboard cards will show zeroed data.
        }
      }
    })();

    const intv = startAutoRefresh(async () => {
      try {
        const res = await fetchDashboardTasks();
        const list = Array.isArray(res.data?.tasks) ? res.data.tasks : [];
        const mine = userId ? list.filter(isVisibleToCurrentAccountant) : list;
        // The initial load above already guards on `stop`; this one did not, so
        // a response landing after unmount still wrote to state.
        if (!stop) {
          setTasks(mine);
        }
      } catch {}
    }, AUTO_REFRESH_INTERVAL_MS);

    return () => {
      stop = true;
      window.clearInterval(intv);
    };
  }, [canViewDashboard, isVisibleToCurrentAccountant, userId]);

  const openTasks = useMemo(() => tasks.filter(isOpenTaskRecord), [tasks]);
  const totalWorks = openTasks.length;
  const totalNotDoneWorks = openTasks.length;
  const completedWorks = tasks.filter((task) => {
    const status = String(task?.status || "pending").toLowerCase();
    return ["completed", "done"].includes(status);
  }).length;
  const completionRate = tasks.length > 0 ? Math.round((completedWorks / tasks.length) * 100) : 0;

  const statusBreakdown = useMemo(() => {
    const counts = { Pending: 0, "In Progress": 0, Incomplete: 0, Completed: 0, Declined: 0 };
    tasks.forEach((task) => {
      const s = String(task?.status || "pending").toLowerCase();
      if (s === "completed" || s === "done") counts.Completed += 1;
      else if (s === "incomplete") counts.Incomplete += 1;
      else if (s.includes("progress") || s.includes("ongo")) counts["In Progress"] += 1;
      else if (s.includes("declined") || s.includes("cancelled") || s.includes("canceled") || s.includes("at risk")) {
        counts.Declined += 1;
      } else {
        counts.Pending += 1;
      }
    });
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [tasks]);

  const priorityBreakdown = useMemo(() => {
    const counts = { High: 0, Medium: 0, Low: 0, Other: 0 };
    openTasks.forEach((task) => {
      const meta = extractMetaFromDescription(task?.description);
      const raw = task?.priority || task?.task_priority || task?.level || meta.priority;
      const label = priorityMeta(raw).label;
      if (label === "High") counts.High += 1;
      else if (label === "Medium") counts.Medium += 1;
      else if (label === "Low") counts.Low += 1;
      else counts.Other += 1;
    });
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [openTasks]);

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

      {(location.pathname === "/accountant" || location.pathname === "/accountant/") && (
        <ModuleAccessGate moduleKey="dashboard">
          <>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Card compact className="h-full">
                <div className="flex items-start gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-indigo-50 text-indigo-600">
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 7h18M3 12h18M3 17h18" />
                    </svg>
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                      Total Works
                    </div>
                    <p className="mt-1 text-3xl font-bold leading-none tabular-nums text-slate-900">{totalWorks}</p>
                    <p className="mt-1.5 text-xs text-slate-500">Open assigned works</p>
                  </div>
                </div>
              </Card>

              <Card compact className="h-full">
                <div className="flex items-start gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-rose-50 text-rose-600">
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                      Total Not Done Works
                    </div>
                    <p className="mt-1 text-3xl font-bold leading-none tabular-nums text-slate-900">{totalNotDoneWorks}</p>
                    <p className="mt-1.5 text-xs text-slate-500">Not completed or closed yet</p>
                  </div>
                </div>
              </Card>

              <Card compact className="h-full">
                <div className="flex items-start gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-600">
                    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14M12 5l7 7-7 7" />
                    </svg>
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                      Completion Rate
                    </div>
                    <p className="mt-1 text-3xl font-bold leading-none tabular-nums text-slate-900">{completionRate}%</p>
                    <p className="mt-1.5 text-xs text-slate-500">Based on completed tasks</p>
                  </div>
                </div>
              </Card>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
              <Card compact className="h-full">
                <CardHeader>
                  <CardTitle>Total Works</CardTitle>
                  <CardDescription>Distribution of your assigned tasks</CardDescription>
                </CardHeader>
                <CardContent>
                  <PieChart
                    data={statusBreakdown}
                    colors={STATUS_COLORS}
                    emptyLabel="No task data yet."
                  />
                </CardContent>
              </Card>

              <Card compact className="h-full">
                <CardHeader>
                  <CardTitle>Priority Mix</CardTitle>
                  <CardDescription>High vs medium vs low priorities</CardDescription>
                </CardHeader>
                <CardContent>
                  <Barchart
                    data={priorityBreakdown}
                    colors={PRIORITY_COLORS}
                    barSize={36}
                    emptyLabel="No priority data yet."
                  />
                </CardContent>
              </Card>
            </div>

          </>
        </ModuleAccessGate>
      )}
    </AccountantLayout>
  );
}
