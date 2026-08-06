import { adminBreadcrumbConfig } from "./adminBreadcrumbConfig";

function remapAdminPath(value, basePath = "/workspace") {
  if (typeof value === "string") {
    return value.startsWith("/admin") ? value.replace(/^\/admin/, basePath) : value;
  }

  if (Array.isArray(value)) {
    return value.map((entry) => remapAdminPath(entry, basePath));
  }

  // Icons are React components, and lucide builds them with forwardRef, which makes
  // them objects rather than functions. Rebuilding one through Object.entries drops
  // its displayName and only survives at all because React's internals happen to be
  // own-enumerable, so pass any React type straight through.
  if (value && typeof value === "object" && value.$$typeof) {
    return value;
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, entryValue]) => [
        typeof key === "string" && key.startsWith("/admin") ? key.replace(/^\/admin/, basePath) : key,
        remapAdminPath(entryValue, basePath),
      ])
    );
  }

  return value;
}

export function createWorkspaceBreadcrumbConfig(basePath = "/workspace") {
  return remapAdminPath(adminBreadcrumbConfig, basePath);
}

export const workspaceBreadcrumbConfig = createWorkspaceBreadcrumbConfig();

export default workspaceBreadcrumbConfig;
