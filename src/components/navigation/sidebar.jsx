import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Menu, X } from "lucide-react";
import { NavLink, useLocation } from "react-router-dom";
import { findMatchingNavItem, isNavPathActive } from "../layout/layout_utils";
import { cn } from "../../lib/utils";

function getMatchingGroupKeys(items, pathname) {
  const matchedGroups = new Set();

  (items || []).forEach((item) => {
    if (!item?.children?.length || !item.key) {
      return;
    }

    if (findMatchingNavItem(pathname, [item])) {
      matchedGroups.add(item.key);
    }
  });

  return matchedGroups;
}

function getExpandableGroupKeys(items) {
  const groupKeys = new Set();

  (items || []).forEach((item) => {
    if (item?.key && Array.isArray(item?.children) && item.children.length > 0) {
      groupKeys.add(item.key);
    }
  });

  return groupKeys;
}

// `sectionLabel` marks where a new section starts; every item after it belongs
// to that section until the next label. Grouping them here lets the heading and
// its items render as one block instead of floating between equal gaps.
function groupItemsIntoSections(items) {
  const sections = [];

  (items || []).forEach((item) => {
    if (!item) {
      return;
    }

    const sectionLabel = String(item?.sectionLabel || "").trim();

    if (sectionLabel || sections.length === 0) {
      sections.push({
        key: `${sectionLabel || "primary"}-${sections.length}`,
        label: sectionLabel,
        items: [item],
      });
      return;
    }

    sections[sections.length - 1].items.push(item);
  });

  return sections;
}

function normalizeBadgeCount(value) {
  const count = Number(value);
  if (!Number.isFinite(count) || count <= 0) {
    return 0;
  }

  return Math.max(0, Math.trunc(count));
}

function formatBadgeCount(value) {
  const count = normalizeBadgeCount(value);
  if (!count) {
    return "";
  }

  return count > 99 ? "99+" : String(count);
}

function getSidebarItemLabel(item) {
  const label = String(item?.label || "").trim();
  const helperText = String(item?.helperText || "").trim();
  const badgeLabel = String(item?.badgeLabel || "").trim();
  const detailParts = [helperText, badgeLabel].filter(Boolean);
  return detailParts.length > 0 ? `${label}. ${detailParts.join(". ")}` : label;
}

function SidebarBadge({ count, compact = false }) {
  const badgeText = formatBadgeCount(count);
  if (!badgeText) {
    return null;
  }

  return (
    <span
      className={cn(
        "relative inline-flex shrink-0",
        compact ? "absolute -right-1 -top-1" : ""
      )}
      aria-hidden="true"
    >
      <span className="absolute inset-0 rounded-full bg-rose-400/70 animate-ping" />
      <span
        className={cn(
          "relative inline-flex items-center justify-center rounded-full bg-rose-600 font-semibold leading-none text-white shadow-sm ring-2 ring-white",
          compact ? "min-w-[1.1rem] px-1 py-0.5 text-[9px]" : "min-w-[1.35rem] px-1.5 py-0.5 text-[10px]"
        )}
      >
        {badgeText}
      </span>
    </span>
  );
}

function SidebarTextBadge({ label }) {
  const text = String(label || "").trim();
  if (!text) {
    return null;
  }

  return (
    <span className="inline-flex shrink-0 items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-700">
      {text}
    </span>
  );
}

const activeNavItemClasses =
  "border-indigo-500 bg-indigo-50 text-indigo-700 ring-indigo-100 shadow-sm dark:border-transparent dark:bg-white dark:text-slate-950 dark:ring-white/80";

const inactiveNavItemClasses =
  "border-transparent text-slate-600 hover:bg-white hover:text-slate-900 hover:ring-slate-200 hover:shadow-sm dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white dark:hover:ring-slate-700";

const expandedGroupNavItemClasses =
  "border-transparent bg-white text-slate-900 ring-slate-200 shadow-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:ring-slate-700";

// Shared sidebar chrome. The header control is borderless on purpose: a bordered button next to
// a bordered title box reads as two cards competing rather than a heading and its control.
const SIDEBAR_ICON_BUTTON_CLASS = cn(
  "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors",
  "hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-white",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
);
const SIDEBAR_BRAND_TILE_CLASS = cn(
  "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-sm",
  "dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
);
// Eyebrow above a block, matching the nav section labels so the sidebar has one label style.
const SIDEBAR_EYEBROW_CLASS =
  "px-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400 dark:text-slate-500";
const SIDEBAR_PANEL_CLASS = cn(
  "rounded-xl border border-slate-200 bg-white px-2.5 py-2 shadow-sm",
  "dark:border-slate-700 dark:bg-slate-800"
);

export function Sidebar({
  items,
  headerTitle = "Menu",
  // Empty by default: the header now always shows the title, and "Menu / Navigation" would just
  // repeat itself. Callers wanting a two-line header pass something meaningful.
  headerSubtitle = "",
  headerVariant = "default",
  icon,
  headerAction,
  profileLabel = "Signed in as",
  profileName,
  profileTitle,
  profileMeta,
  profileAvatarSrc,
  profileAvatarAlt,
  showProfileAvatar = true,
  profilePlacement = "top",
  footerLabel,
  footerValue,
  routeLoading = false,
  onItemClick,
  collapsed = false,
  onExpandFromCollapsed,
  onRequestClose,
  activePath,
}) {
  const location = useLocation();
  // React Router commits a navigation inside `startTransition`, and every page
  // is `React.lazy`, so React keeps the old tree on screen - old location and
  // all - until the destination's chunk resolves. `activePath` is the shell's
  // record of where the reader clicked, which lets the highlight move at click
  // time instead of a chunk-download later. It falls back to the committed
  // location for anything the shell did not initiate, such as browser Back.
  const currentPath = activePath || location.pathname;
  const expandableGroupKeys = useMemo(() => getExpandableGroupKeys(items), [items]);
  const sections = useMemo(() => groupItemsIntoSections(items), [items]);
  const [expandedGroupKey, setExpandedGroupKey] = useState(() => {
    const matchingGroup = Array.from(getMatchingGroupKeys(items, currentPath))[0];
    return matchingGroup || null;
  });
  const lastPathnameRef = useRef(currentPath);

  useEffect(() => {
    const nextOpenGroupKey = Array.from(getMatchingGroupKeys(items, currentPath))[0] || null;
    // `items` changes identity whenever the attention badges poll, so only an
    // actual navigation may collapse a group the reader opened by hand.
    const navigated = lastPathnameRef.current !== currentPath;
    lastPathnameRef.current = currentPath;

    setExpandedGroupKey((current) => {
      if (nextOpenGroupKey) {
        if (current === nextOpenGroupKey) {
          return current;
        }

        return nextOpenGroupKey;
      }

      // Landing outside every group closes whatever was left hanging open.
      if (navigated) {
        return null;
      }

      if (current && expandableGroupKeys.has(current)) {
        return current;
      }

      return null;
    });
  }, [currentPath, expandableGroupKeys, items]);

  const profileInitials = useMemo(() => {
    const seed = [profileName, profileMeta, headerTitle].find((value) => String(value || "").trim()) || "User";

    return (
      String(seed)
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map((part) => part[0])
        .join("")
        .slice(0, 2)
        .toUpperCase() || "U"
    );
  }, [headerTitle, profileMeta, profileName]);
  const hasProfileSummary = Boolean(profileName || profileTitle || profileMeta || profileAvatarSrc);
  const shouldShowProfileAvatar = showProfileAvatar && Boolean(profileAvatarSrc || profileInitials);
  const showProfileName = Boolean(profileName);
  const showProfileMeta = Boolean(profileMeta && profileMeta !== profileName);

  // Whichever of name/role is available carries the block; the other becomes a chip beside it.
  // Without this the role sat on its own row as a pill under a loud eyebrow, costing a line and
  // leaving nothing as the primary label.
  const profilePrimaryText = showProfileName ? profileName : profileTitle;
  const profileChipText = showProfileName && profileTitle ? profileTitle : "";

  const renderProfileSummary = (position = "top") => (
    <div
      className={cn(
        "shrink-0 space-y-1.5 px-3 py-3",
        position === "bottom" ? "border-t" : "border-b",
        "border-slate-200 dark:border-slate-700"
      )}
    >
      {profileLabel ? <div className={SIDEBAR_EYEBROW_CLASS}>{profileLabel}</div> : null}

      <div className={cn(SIDEBAR_PANEL_CLASS, "flex items-center gap-2.5")}>
        {shouldShowProfileAvatar ? (
          <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-indigo-600 text-xs font-semibold text-white">
            {profileAvatarSrc ? (
              <img
                src={profileAvatarSrc}
                alt={profileAvatarAlt || profileName || profileTitle || profileMeta || "Profile"}
                className="h-full w-full object-cover"
              />
            ) : (
              profileInitials
            )}
          </span>
        ) : null}

        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            {profilePrimaryText ? (
              <span
                className="truncate text-sm font-semibold text-slate-900 dark:text-white"
                title={profilePrimaryText}
              >
                {profilePrimaryText}
              </span>
            ) : null}

            {profileChipText ? (
              <span className="shrink-0 rounded-full bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                {profileChipText}
              </span>
            ) : null}
          </div>

          {showProfileMeta ? (
            <div className="truncate text-[11px] text-slate-500 dark:text-slate-400" title={profileMeta}>
              {profileMeta}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );

  const toggleGroup = (groupKey) => {
    if (!groupKey) {
      return;
    }

    setExpandedGroupKey((current) => (current === groupKey ? null : groupKey));
  };
  const ensureGroupExpanded = (groupKey) => {
    if (!groupKey) {
      return;
    }

    setExpandedGroupKey((current) => {
      if (current === groupKey) {
        return current;
      }

      return groupKey;
    });
  };

  const isRoleCardHeader = headerVariant === "card";
  const roleHeaderStyle = isRoleCardHeader
    ? {
        borderColor: "var(--theme-border)",
        backgroundColor: "var(--theme-surface)",
      }
    : undefined;
  const roleCardStyle = isRoleCardHeader
    ? {
        borderColor: "var(--theme-border-strong)",
        backgroundColor: "var(--theme-surface)",
        color: "var(--theme-text-primary)",
        boxShadow: "0 1px 2px rgba(15, 23, 42, 0.08)",
      }
    : undefined;

  // The mobile drawer passes `onRequestClose`, which takes over the header
  // button so the panel always has an unambiguous way out.
  const headerControl = onRequestClose
    ? {
        onClick: onRequestClose,
        label: "Close menu",
        icon: <X className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />,
      }
    : headerAction;

  const renderNavItem = (item) => {
    const hasChildren = Array.isArray(item?.children) && item.children.length > 0;
    const isExpandedGroup = expandedGroupKey === item.key;
    const hasActiveChild = hasChildren ? Boolean(findMatchingNavItem(currentPath, item.children)) : false;
    const isGroupMatch = hasChildren ? Boolean(findMatchingNavItem(currentPath, [item])) : false;
    const isItemActive = isNavPathActive(currentPath, item?.to, {
      end: Boolean(item?.end || item?.exact || item?.key === "dashboard"),
    });

    return (
      <li key={item.key || item.to}>
        {collapsed ? (
          hasChildren ? (
            <button
              type="button"
              onClick={() => {
                ensureGroupExpanded(item.key);

                if (typeof onExpandFromCollapsed === "function") {
                  onExpandFromCollapsed();
                  return;
                }

                toggleGroup(item.key);
              }}
              className={cn(
                "flex h-11 w-full items-center justify-center rounded-xl border-l-4 px-3 transition-all duration-150 ring-1 ring-transparent",
                isGroupMatch ? activeNavItemClasses : inactiveNavItemClasses,
                routeLoading && "pointer-events-none opacity-60"
              )}
              disabled={routeLoading}
              aria-label={getSidebarItemLabel(item)}
              title={getSidebarItemLabel(item)}
            >
              <span className="relative inline-flex h-5 w-5 shrink-0 items-center justify-center text-current">
                {item.icon || <span className="h-0 w-0" />}
                {normalizeBadgeCount(item?.badgeCount) > 0 ? (
                  <SidebarBadge count={item.badgeCount} compact />
                ) : null}
              </span>
              <span className="sr-only">{item.label}</span>
            </button>
          ) : (
            <NavLink
              to={item.to}
              end={Boolean(item?.end || item?.exact || item?.key === "dashboard")}
              onClick={(event) => {
                if (typeof onItemClick === "function") {
                  onItemClick(item, event, {
                    currentPath,
                  });
                }
              }}
              className={cn(
                "group relative flex h-11 w-full items-center justify-center rounded-xl border-l-4 px-3 transition-all duration-150 ring-1 ring-transparent",
                isItemActive ? activeNavItemClasses : inactiveNavItemClasses,
                routeLoading && "pointer-events-none opacity-60"
              )}
              aria-disabled={routeLoading}
              tabIndex={routeLoading ? -1 : 0}
              aria-label={getSidebarItemLabel(item)}
              title={getSidebarItemLabel(item)}
            >
              <span className="relative inline-flex h-5 w-5 shrink-0 items-center justify-center text-current">
                {item.icon || <span className="h-0 w-0" />}
                {normalizeBadgeCount(item?.badgeCount) > 0 ? (
                  <SidebarBadge count={item.badgeCount} compact />
                ) : null}
              </span>

              <span className="sr-only">{item.label}</span>
            </NavLink>
          )
        ) : hasChildren ? (
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => toggleGroup(item.key)}
              aria-expanded={isExpandedGroup}
              aria-controls={`sidebar-group-${item.key}`}
              className={cn(
                "flex min-h-11 w-full justify-between rounded-xl border-l-4 px-3 text-sm font-medium transition-all duration-150 ring-1 ring-transparent",
                item?.helperText ? "items-start py-2.5" : "items-center",
                isExpandedGroup || hasActiveChild ? expandedGroupNavItemClasses : inactiveNavItemClasses,
                routeLoading && "pointer-events-none opacity-60"
              )}
              disabled={routeLoading}
            >
              <span className={cn("flex min-w-0 gap-3", item?.helperText ? "items-start" : "items-center")}>
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center text-current">
                  {item.icon || <span className="h-0 w-0" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate">{item.label}</span>
                    <SidebarTextBadge label={item?.badgeLabel} />
                    {normalizeBadgeCount(item?.badgeCount) > 0 ? (
                      <SidebarBadge count={item.badgeCount} />
                    ) : null}
                  </span>
                  {item?.helperText ? (
                    <span className="mt-0.5 block text-left text-[11px] font-normal leading-4 text-slate-500">
                      {item.helperText}
                    </span>
                  ) : null}
                </span>
              </span>

              <ChevronDown
                className={cn(
                  "h-4 w-4 shrink-0 transition-transform duration-200",
                  item?.helperText ? "mt-0.5" : "",
                  isExpandedGroup ? "rotate-180 text-current" : "text-slate-400"
                )}
                strokeWidth={1.5}
                aria-hidden="true"
              />
            </button>

            {isExpandedGroup ? (
              <div
                id={`sidebar-group-${item.key}`}
                className="ml-5 space-y-0.5 border-l border-slate-200 pl-3"
              >
                {item.children.map((child) => (
                  <NavLink
                    key={child.key || child.to}
                    to={child.to}
                    end={Boolean(child?.end || child?.exact)}
                    onClick={(event) => {
                      if (typeof onItemClick === "function") {
                        onItemClick(child, event, {
                          currentPath,
                        });
                      }
                    }}
                    className={cn(
                      "group flex w-full gap-2 rounded-lg border-l-4 px-3 text-sm font-medium transition-all duration-150 ring-1 ring-transparent",
                      child?.helperText ? "min-h-12 items-start py-2" : "h-10 items-center",
                      isNavPathActive(currentPath, child?.to, { end: Boolean(child?.end || child?.exact) })
                        ? activeNavItemClasses
                        : inactiveNavItemClasses,
                      routeLoading && "pointer-events-none opacity-60"
                    )}
                    aria-disabled={routeLoading}
                    tabIndex={routeLoading ? -1 : 0}
                    aria-label={getSidebarItemLabel(child)}
                    title={getSidebarItemLabel(child)}
                  >
                    <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center text-current">
                      {child.icon || <span className="h-0 w-0" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="truncate">{child.label}</span>
                        <SidebarTextBadge label={child?.badgeLabel} />
                        {normalizeBadgeCount(child?.badgeCount) > 0 ? (
                          <SidebarBadge count={child.badgeCount} />
                        ) : null}
                      </span>
                      {child?.helperText ? (
                        <span className="mt-0.5 block text-left text-[11px] font-normal leading-4 text-slate-500">
                          {child.helperText}
                        </span>
                      ) : null}
                    </span>
                  </NavLink>
                ))}
              </div>
            ) : null}
          </div>
        ) : (
          <NavLink
            to={item.to}
            end={Boolean(item?.end || item?.exact || item?.key === "dashboard")}
            onClick={(event) => {
              if (typeof onItemClick === "function") {
                onItemClick(item, event, {
                  currentPath,
                });
              }
            }}
            className={cn(
              "group relative flex min-h-11 w-full gap-3 rounded-xl border-l-4 px-3 text-sm font-medium transition-all duration-150 ring-1 ring-transparent",
              item?.helperText ? "items-start py-2.5" : "items-center",
              isItemActive ? activeNavItemClasses : inactiveNavItemClasses,
              routeLoading && "pointer-events-none opacity-60"
            )}
            aria-disabled={routeLoading}
            tabIndex={routeLoading ? -1 : 0}
          >
            <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center text-current">
              {item.icon || <span className="h-0 w-0" />}
            </span>

            <span className="min-w-0 flex-1">
              <span className="flex min-w-0 items-center gap-2">
                <span className="truncate">{item.label}</span>
                <SidebarTextBadge label={item?.badgeLabel} />
                {normalizeBadgeCount(item?.badgeCount) > 0 ? (
                  <SidebarBadge count={item.badgeCount} />
                ) : null}
              </span>
              {item?.helperText ? (
                <span className="mt-0.5 block text-[11px] font-normal leading-4 text-slate-500">
                  {item.helperText}
                </span>
              ) : null}
            </span>
          </NavLink>
        )}
      </li>
    );
  };

  return (
    <aside
      className={cn(
        "flex h-full shrink-0 flex-col overflow-hidden border-r border-slate-200 bg-slate-50/95 text-slate-700 transition-[width] duration-200",
        // The nav item styles below already ship `dark:` variants; without a dark shell they
        // would render light text on a light panel.
        "dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300",
        collapsed ? "w-20" : "w-64"
      )}
    >
      <div
        className={cn(
          "flex h-16 shrink-0 items-center border-b px-4",
          isRoleCardHeader ? "" : "border-slate-200 dark:border-slate-700"
        )}
        style={roleHeaderStyle}
      >
        {collapsed ? (
          <div className="flex w-full items-center justify-center">
            {headerControl ? (
              <button
                type="button"
                onClick={headerControl.onClick}
                className={SIDEBAR_ICON_BUTTON_CLASS}
                aria-label={headerControl.label || "Toggle sidebar"}
                title={headerControl.label || "Toggle sidebar"}
              >
                {headerControl.icon || <Menu className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />}
              </button>
            ) : (
              <span className={SIDEBAR_BRAND_TILE_CLASS} style={roleCardStyle}>
                {icon || <Menu className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />}
              </span>
            )}
          </div>
        ) : (
          // Just the title and one quiet control. No leading tile: it only ever held the same
          // hamburger as the control beside it.
          <div className="flex w-full items-center justify-between gap-2">
            <div className="min-w-0 leading-tight">
              {headerTitle ? (
                <div
                  className="truncate text-sm font-semibold text-slate-900 dark:text-white"
                  style={isRoleCardHeader ? { color: "var(--theme-text-primary)" } : undefined}
                  title={headerTitle}
                >
                  {headerTitle}
                </div>
              ) : null}
              {headerSubtitle ? (
                <div
                  className="truncate text-[11px] text-slate-500 dark:text-slate-400"
                  style={isRoleCardHeader ? { color: "var(--theme-text-muted)" } : undefined}
                >
                  {headerSubtitle}
                </div>
              ) : null}
            </div>

            {headerControl ? (
              <button
                type="button"
                onClick={headerControl.onClick}
                className={SIDEBAR_ICON_BUTTON_CLASS}
                aria-label={headerControl.label || "Toggle sidebar"}
                title={headerControl.label || "Toggle sidebar"}
              >
                {headerControl.icon || <Menu className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />}
              </button>
            ) : null}
          </div>
        )}
      </div>

      {hasProfileSummary && !collapsed && profilePlacement !== "bottom" ? renderProfileSummary("top") : null}

      <nav
        className={cn(
          "flex-1 min-h-0 overflow-y-auto py-4",
          collapsed ? "px-2" : "px-3"
        )}
        aria-label={`${headerTitle} navigation`}
      >
        {sections.map((section, sectionIndex) => (
          <div
            key={section.key}
            className={cn(
              sectionIndex > 0 &&
                (collapsed
                  ? "mt-3 border-t border-slate-200 pt-3 dark:border-slate-700"
                  : "mt-5 border-t border-slate-200 pt-5 dark:border-slate-700")
            )}
          >
            {section.label && !collapsed ? (
              <div className={cn(SIDEBAR_EYEBROW_CLASS, "px-3 pb-1.5")}>{section.label}</div>
            ) : null}

            <ul className={collapsed ? "space-y-1.5" : "space-y-1"}>
              {section.items.map(renderNavItem)}
            </ul>
          </div>
        ))}
      </nav>

      {hasProfileSummary && !collapsed && profilePlacement === "bottom" ? renderProfileSummary("bottom") : null}

      {!collapsed && (footerLabel || footerValue) ? (
        <div className="shrink-0 space-y-1.5 border-t border-slate-200 px-3 py-3 dark:border-slate-700">
          {footerLabel ? <div className={SIDEBAR_EYEBROW_CLASS}>{footerLabel}</div> : null}

          {footerValue ? (
            <div className={SIDEBAR_PANEL_CLASS}>
              <div
                className="truncate text-sm font-medium text-slate-800 dark:text-slate-100"
                title={typeof footerValue === "string" ? footerValue : undefined}
              >
                {footerValue}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </aside>
  );
}
