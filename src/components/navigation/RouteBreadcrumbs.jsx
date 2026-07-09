import React, { useMemo } from "react";
import { ChevronRight } from "lucide-react";
import { Link, matchPath, useLocation } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import { useModulePermissions } from "../../context/ModulePermissionsContext";
import { hasFeatureActionAccess, hasModuleAccess } from "../../utils/module_permissions";
import { useRouteLoading } from "../layout/route_loading_context";
import { normalizePath } from "../layout/layout_utils";

function classNames(...values) {
  return values.filter(Boolean).join(" ");
}

function humanizeSegment(segment) {
  const decoded = decodeURIComponent(String(segment || "").trim());

  return decoded
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function isPathWithinBase(pathname, basePath) {
  if (basePath === "/") return true;
  return pathname === basePath || pathname.startsWith(`${basePath}/`);
}

function getLastSegment(pathname) {
  const segments = normalizePath(pathname).split("/").filter(Boolean);
  return segments[segments.length - 1] || "";
}

function normalizeBreadcrumbEntry(entry, context) {
  if (!entry) return null;

  if (typeof entry === "string") {
    return { label: entry };
  }

  const label =
    typeof entry.getLabel === "function"
      ? entry.getLabel(context)
      : entry.label;
  const parentPath =
    typeof entry.getParentPath === "function"
      ? entry.getParentPath(context)
      : entry.parentPath;

  if (!label) return null;

  return {
    label,
    icon: entry.icon || null,
    accessKey: entry.accessKey || null,
    actionKey: entry.actionKey || null,
    hideCurrent: Boolean(entry.hideCurrent),
    parentPath: parentPath ? normalizePath(parentPath) : null,
  };
}

function resolveDynamicRouteMeta(pathname, config) {
  for (const route of config?.dynamicRoutes || []) {
    const match = matchPath({ path: normalizePath(route.pattern), end: true }, pathname);
    if (!match) continue;

    return normalizeBreadcrumbEntry(route, {
      pathname,
      params: match.params || {},
    });
  }

  return null;
}

function resolveBreadcrumbMeta(pathname, segment, config) {
  const context = {
    pathname,
    segment,
    decodedSegment: decodeURIComponent(String(segment || "")),
  };

  return (
    normalizeBreadcrumbEntry(config?.exactPaths?.[pathname], context) ||
    resolveDynamicRouteMeta(pathname, config) ||
    normalizeBreadcrumbEntry(config?.segmentLabels?.[segment], context) || {
      label: humanizeSegment(segment),
    }
  );
}

function buildSegmentBreadcrumbItems(normalizedPath, config, canAccessTrailItem) {
  const basePath = normalizePath(config.basePath || "/");
  const currentPathMeta = config?.exactPaths?.[normalizedPath];
  const skipParentSegments = Array.isArray(currentPathMeta?.skipParentSegments)
    ? currentPathMeta.skipParentSegments.map((path) => normalizePath(path))
    : [];

  const segments = normalizedPath.split("/").filter(Boolean);
  const items = [];
  const collectedSegments = [];

  segments.forEach((segment, index) => {
    collectedSegments.push(segment);

    const itemPath = normalizePath(`/${collectedSegments.join("/")}`);
    if (!isPathWithinBase(itemPath, basePath)) {
      return;
    }

    if (skipParentSegments.includes(itemPath)) {
      return;
    }

    const meta = resolveBreadcrumbMeta(itemPath, segment, config);

    if (meta?.accessKey && !canAccessTrailItem(meta)) {
      return;
    }

    if (index === segments.length - 1 && meta?.hideCurrent) {
      return;
    }

    items.push({
      path: itemPath,
      label: meta?.label || humanizeSegment(segment),
      icon: meta?.icon || null,
      isCurrent: index === segments.length - 1,
    });
  });

  return items;
}

function buildBreadcrumbItemsInternal(pathname, config, canAccessTrailItem, options = {}) {
  const normalizedPath = normalizePath(pathname || "/");
  const basePath = normalizePath(config.basePath || "/");
  const hiddenPaths = Array.isArray(config.hiddenPaths)
    ? config.hiddenPaths.map((path) => normalizePath(path))
    : [];

  if (!isPathWithinBase(normalizedPath, basePath)) {
    return [];
  }

  if (!options.includeHiddenCurrent && hiddenPaths.includes(normalizedPath)) {
    return [];
  }

  const currentMeta = resolveBreadcrumbMeta(normalizedPath, getLastSegment(normalizedPath), config);
  const parentPath = currentMeta?.parentPath;
  const visitedPaths = options.visitedPaths || new Set();

  if (
    parentPath &&
    parentPath !== normalizedPath &&
    isPathWithinBase(parentPath, basePath) &&
    !visitedPaths.has(parentPath)
  ) {
    const nextVisitedPaths = new Set(visitedPaths);
    nextVisitedPaths.add(normalizedPath);

    const parentItems = buildBreadcrumbItemsInternal(parentPath, config, canAccessTrailItem, {
      includeHiddenCurrent: true,
      visitedPaths: nextVisitedPaths,
    }).map((item) => ({ ...item, isCurrent: false }));

    if ((currentMeta?.accessKey && !canAccessTrailItem(currentMeta)) || currentMeta?.hideCurrent) {
      return parentItems;
    }

    return [
      ...parentItems,
      {
        path: normalizedPath,
        label: currentMeta?.label || humanizeSegment(getLastSegment(normalizedPath)),
        icon: currentMeta?.icon || null,
        isCurrent: true,
      },
    ];
  }

  return buildSegmentBreadcrumbItems(normalizedPath, config, canAccessTrailItem);
}

export function buildBreadcrumbItems(pathname, config = {}, canAccessTrailItem = () => true) {
  return buildBreadcrumbItemsInternal(pathname, config, canAccessTrailItem);
}

export default function RouteBreadcrumbs({ config, className }) {
  const location = useLocation();
  const { user } = useAuth();
  const { permissions } = useModulePermissions();
  const { routeLoading, startRouteLoading } = useRouteLoading();
  const items = useMemo(
    () =>
      buildBreadcrumbItems(location.pathname, config, (trailItem) => {
        if (!trailItem?.accessKey || !user) {
          return true;
        }

        if (trailItem.actionKey) {
          return hasFeatureActionAccess(user, trailItem.accessKey, trailItem.actionKey, permissions);
        }

        return hasModuleAccess(user, trailItem.accessKey, permissions);
      }),
    [config, location.pathname, permissions, user]
  );

  if (items.length === 0) {
    return null;
  }

  return (
    <nav
      aria-label="Breadcrumb"
      className={classNames("mb-5 w-full overflow-x-auto", className)}
    >
      <ol className="inline-flex min-w-max items-center gap-1 text-sm">
        {items.map((item, index) => {
          const Icon = item.icon;

          const content = (
            <span
              className={classNames(
                "inline-flex max-w-[13rem] items-center gap-1.5 rounded-md px-1.5 py-1 font-medium transition sm:max-w-[18rem]",
                item.isCurrent
                  ? "text-slate-900"
                  : "text-slate-500 hover:bg-slate-50 hover:text-indigo-700"
              )}
            >
              {Icon ? (
                <Icon className="h-4 w-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
              ) : null}
              <span className="truncate">{item.label}</span>
            </span>
          );

          return (
            <li key={item.path} className="flex min-w-0 shrink-0 items-center gap-1">
              {index > 0 ? (
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-300" strokeWidth={1.8} aria-hidden="true" />
              ) : null}

              {item.isCurrent ? (
                <span aria-current="page" className="inline-flex">
                  {content}
                </span>
              ) : (
                <Link
                  to={item.path}
                  onClick={(event) => {
                    const currentPath = normalizePath(location.pathname);
                    const nextPath = normalizePath(item.path);

                    if (routeLoading || currentPath === nextPath) {
                      event.preventDefault();
                      return;
                    }

                    startRouteLoading();
                  }}
                  className={classNames(
                    "inline-flex rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2",
                    routeLoading && "pointer-events-none opacity-60"
                  )}
                  aria-disabled={routeLoading}
                  tabIndex={routeLoading ? -1 : 0}
                >
                  {content}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
