import React, { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { Navbar } from "../navigation/navbar";
import { Sidebar } from "../navigation/sidebar";
import { LayoutFooter } from "./layout_footer";
import { RouteLoadingPanel } from "./route_loading_panel";
import { RouteLoadingContext } from "./route_loading_context";
import { normalizePath } from "./layout_utils";
import { useAuth } from "../../hooks/useAuth";
import { readSharedLoginSessionKey } from "../../context/AuthContext";
import { showAlertDialog } from "../../utils/feedback";
import { cn } from "../../lib/utils";

const PASSWORD_EXPIRY_DASHBOARD_WARNING_STORAGE_KEY = "monitoring:password-expiry-dashboard-warning";

function getManilaDateKey() {
  try {
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Manila",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    const parts = formatter.formatToParts(new Date());
    const year = parts.find((part) => part.type === "year")?.value || "0000";
    const month = parts.find((part) => part.type === "month")?.value || "00";
    const day = parts.find((part) => part.type === "day")?.value || "00";
    return `${year}-${month}-${day}`;
  } catch (_) {
    return new Date().toISOString().slice(0, 10);
  }
}

function buildPasswordExpiryWarningMessage(remainingDays) {
  const normalizedDays = Math.max(1, Math.trunc(remainingDays));
  return `\u26A0\uFE0F Your password will expire in ${normalizedDays} day${
    normalizedDays === 1 ? "" : "s"
  }. Please update it to maintain access to your account.`;
}

export function DashboardShell({
  navItems,
  navbarProps,
  sidebarProps,
  footerProps,
  children,
  rootClassName = "min-h-screen bg-slate-50",
  // `max-lg:overflow-x-clip` keeps a stray wide child from scrolling the whole
  // page sideways on a phone; clip (not hidden) leaves vertical overflow
  // visible, so sticky headers inside still work.
  mainClassName = "flex min-h-[calc(100vh-4rem)] min-w-0 flex-col pt-16 max-lg:overflow-x-clip",
  // The `p-6` gutter is intentional: the density layer resolves it per device
  // tier, so phones get a tight gutter and desktops the roomy one. Past 1536px
  // the column widens rather than stranding the content in a narrow strip.
  contentClassName = "flex-grow mx-auto w-full min-w-0 max-w-7xl p-6 2xl:max-w-[96rem]",
  showFooter = true,
  desktopSidebarCollapsible = false,
  desktopSidebarDefaultOpen = true,
  desktopSidebarCollapseMode = "hidden",
}) {
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(
    desktopSidebarCollapsible ? desktopSidebarDefaultOpen : true
  );
  const [routeLoading, setRouteLoading] = useState(false);
  // Where the reader last clicked in the sidebar, held only until React commits
  // the navigation. See the effect below for why the highlight cannot wait.
  const [pendingNav, setPendingNav] = useState(null);
  const [manilaDateKey, setManilaDateKey] = useState(() => getManilaDateKey());
  const loadingToRef = useRef(null);
  const location = useLocation();
  const { user } = useAuth();
  const homePath = useMemo(() => normalizePath(navItems?.[0]?.to || "/"), [navItems]);
  const showCollapsedDesktopSidebar = desktopSidebarCollapsible && !desktopSidebarOpen && desktopSidebarCollapseMode === "icons";
  const desktopSidebarVisible = !desktopSidebarCollapsible || desktopSidebarOpen || showCollapsedDesktopSidebar;

  useEffect(() => {
    if (typeof document === "undefined") {
      return undefined;
    }

    document.body.classList.add("monitoring-dashboard-density");
    return () => document.body.classList.remove("monitoring-dashboard-density");
  }, []);

  const toggleSidebar = () => {
    if (desktopSidebarCollapsible && typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches) {
      setDesktopSidebarOpen((open) => !open);
      return;
    }

    setMobileSidebarOpen((open) => !open);
  };

  const startRouteLoading = () => {
    setRouteLoading(true);

    window.clearTimeout(loadingToRef.current);
    loadingToRef.current = window.setTimeout(() => {
      setRouteLoading(false);
    }, 8000);
  };

  useEffect(() => {
    if (!routeLoading) return undefined;

    const raf = window.requestAnimationFrame(() => {
      window.clearTimeout(loadingToRef.current);
      loadingToRef.current = window.setTimeout(() => {
        setRouteLoading(false);
      }, 180);
    });

    return () => window.cancelAnimationFrame(raf);
  }, [location.key, routeLoading]);

  useEffect(() => () => window.clearTimeout(loadingToRef.current), []);

  // React Router commits a navigation inside `startTransition`, and every route
  // is `React.lazy`. A page whose chunk has not been downloaded yet suspends,
  // and React answers a suspended transition by holding the entire previous
  // tree on screen rather than tearing it down - so `useLocation()` keeps
  // returning the page the reader just left until the chunk lands. The sidebar
  // used to read the highlight straight off that stale location and sat there
  // pointing at the previous page for the length of the download.
  //
  // `pendingNav` carries the destination from the click itself, which is the
  // only place it is known before the commit. It is deliberately short-lived:
  // any committed change of location hands authority straight back to the
  // router, including a redirect that lands somewhere other than the target.
  useEffect(() => {
    if (!pendingNav) {
      return undefined;
    }

    if (normalizePath(location.pathname) !== pendingNav.fromPath) {
      setPendingNav(null);
      return undefined;
    }

    // A navigation that never lands must not strand the highlight on a page
    // nobody is looking at. Matches the guard on `startRouteLoading`.
    const timeoutId = window.setTimeout(() => setPendingNav(null), 8000);
    return () => window.clearTimeout(timeoutId);
  }, [location.pathname, pendingNav]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return undefined;
    }

    const updateDateKey = () => {
      setManilaDateKey((previousValue) => {
        const nextValue = getManilaDateKey();
        return previousValue === nextValue ? previousValue : nextValue;
      });
    };

    updateDateKey();
    const intervalId = window.setInterval(updateDateKey, 60 * 1000);
    window.addEventListener("focus", updateDateKey);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", updateDateKey);
    };
  }, []);

  useEffect(() => {
    const currentPath = normalizePath(location.pathname);
    if (currentPath !== homePath) {
      return;
    }

    const remainingDays = Number(user?.password_days_until_expiry);
    const normalizedRemainingDays = Math.trunc(remainingDays);
    if (
      !Number.isFinite(remainingDays) ||
      normalizedRemainingDays <= 0 ||
      normalizedRemainingDays > 15
    ) {
      return;
    }

    try {
      const userId = String(user?.id ?? user?.user_id ?? user?.User_ID ?? "").trim();
      const passwordChangedAt = String(user?.password_changed_at || "").trim();
      const loginSessionKey = readSharedLoginSessionKey() || "restored";
      if (!userId) {
        return;
      }

      const shownKey = `${userId}:${passwordChangedAt}:${manilaDateKey}:${loginSessionKey}`;
      const previousShownKey = String(
        localStorage.getItem(PASSWORD_EXPIRY_DASHBOARD_WARNING_STORAGE_KEY) || ""
      ).trim();
      if (previousShownKey === shownKey) {
        return;
      }

      localStorage.setItem(PASSWORD_EXPIRY_DASHBOARD_WARNING_STORAGE_KEY, shownKey);
      void showAlertDialog({
        icon: "warning",
        title: "Password Expiry Notice",
        html: `<div style="padding:8px 0;line-height:1.65;color:inherit;">${buildPasswordExpiryWarningMessage(
          normalizedRemainingDays
        )}</div>`,
        confirmButtonText: "OK",
      });
    } catch (_) {}
  }, [homePath, location.pathname, manilaDateKey, user]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return undefined;
    }

    const mediaQuery = window.matchMedia("(min-width: 1024px)");
    const syncSidebarState = (event) => {
      if (event.matches) {
        setMobileSidebarOpen(false);
      }
    };

    syncSidebarState(mediaQuery);

    if (typeof mediaQuery.addEventListener === "function") {
      mediaQuery.addEventListener("change", syncSidebarState);
      return () => mediaQuery.removeEventListener("change", syncSidebarState);
    }

    mediaQuery.addListener(syncSidebarState);
    return () => mediaQuery.removeListener(syncSidebarState);
  }, []);

  // While the mobile drawer covers the page, Escape dismisses it and the page
  // behind it stays put instead of scrolling under the overlay.
  useEffect(() => {
    if (!mobileSidebarOpen || typeof document === "undefined") {
      return undefined;
    }

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setMobileSidebarOpen(false);
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [mobileSidebarOpen]);

  const onSidebarItemClick = (item, event, { currentPath }) => {
    // On mobile the drawer sits over the page, so picking any destination
    // dismisses it — including a re-tap of the page already on screen, since
    // leaving the panel open hides the content the reader just asked for.
    // The desktop sidebar is never collapsed here: it only opens and closes
    // through the toggle button the reader presses themselves.
    setMobileSidebarOpen(false);

    const targetPath = normalizePath(item?.to);
    const nextPath = normalizePath(currentPath);
    const isSameRoute = nextPath === targetPath || (targetPath === homePath && nextPath === homePath);

    if (isSameRoute) return;

    if (routeLoading) {
      event.preventDefault();
      return;
    }

    // `fromPath` is the router's committed location, not the sidebar's
    // effective one: it records what has to change before the pending highlight
    // is released, and a second click during a slow chunk must not record a
    // location the router never actually reached.
    setPendingNav({ toPath: targetPath, fromPath: normalizePath(location.pathname) });
    startRouteLoading();
  };

  // The click-time destination wins while it lasts; everything the shell did
  // not initiate - browser Back, an in-page link - falls through to the router.
  const activeNavPath = pendingNav?.toPath || normalizePath(location.pathname);

  const resolvedNavbarProps = {
    ...navbarProps,
    onToggleSidebar: toggleSidebar,
    showSidebarToggle: navbarProps?.showSidebarToggle ?? true,
    showSidebarToggleOnDesktop:
      navbarProps?.showSidebarToggleOnDesktop ??
      (desktopSidebarCollapsible && !desktopSidebarOpen && !showCollapsedDesktopSidebar),
  };

  const resolvedSidebarProps = desktopSidebarCollapsible
    ? {
        ...sidebarProps,
        headerAction: {
          ...(sidebarProps?.headerAction || {}),
          onClick: toggleSidebar,
          label: sidebarProps?.headerAction?.label || "Toggle sidebar",
        },
      }
    : sidebarProps;
  const desktopSidebarProps = desktopSidebarCollapsible
    ? {
        ...resolvedSidebarProps,
        collapsed: showCollapsedDesktopSidebar,
        onExpandFromCollapsed: showCollapsedDesktopSidebar ? () => setDesktopSidebarOpen(true) : undefined,
      }
    : resolvedSidebarProps;

  return (
    <RouteLoadingContext.Provider value={{ routeLoading, startRouteLoading }}>
      <div className={cn("monitoring-compact-ui", rootClassName)}>
        <Navbar {...resolvedNavbarProps} />

        {desktopSidebarVisible ? (
          <aside
            className={cn(
              "z-20 hidden lg:fixed lg:inset-y-0 lg:flex lg:pt-16",
              showCollapsedDesktopSidebar ? "lg:w-20" : "lg:w-64"
            )}
          >
            <Sidebar
              items={navItems}
              routeLoading={routeLoading}
              onItemClick={onSidebarItemClick}
              activePath={activeNavPath}
              {...desktopSidebarProps}
            />
          </aside>
        ) : null}

        {mobileSidebarOpen && (
          <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
            <div
              className="absolute inset-0 bg-slate-900/40 backdrop-blur-[1px]"
              onClick={() => setMobileSidebarOpen(false)}
            />
            <div className="absolute inset-y-0 left-0 w-64 max-w-[85vw] pt-16 shadow-2xl pl-[env(safe-area-inset-left)]">
              <Sidebar
                items={navItems}
                routeLoading={routeLoading}
                onItemClick={onSidebarItemClick}
                activePath={activeNavPath}
                {...resolvedSidebarProps}
                collapsed={false}
                onRequestClose={() => setMobileSidebarOpen(false)}
              />
            </div>
          </div>
        )}

        <main
          className={cn(
            mainClassName,
            desktopSidebarVisible ? (showCollapsedDesktopSidebar ? "lg:ml-20" : "lg:ml-64") : "lg:ml-0"
          )}
        >
          <div className={contentClassName}>
            {routeLoading ? <RouteLoadingPanel /> : null}

            <div
              className={
                routeLoading
                  ? "pointer-events-none h-0 overflow-hidden opacity-0"
                  : "opacity-100 transition-opacity duration-150"
              }
            >
              {children}
            </div>
          </div>

          {showFooter ? <LayoutFooter {...footerProps} /> : null}
        </main>
      </div>
    </RouteLoadingContext.Provider>
  );
}
