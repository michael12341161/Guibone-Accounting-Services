import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AUTO_REFRESH_INTERVAL_MS, startAutoRefresh } from "../components/auto/autoRefreshConfig";
import { fetchModulePermissions, saveModulePermissions } from "../services/api";
import {
  MODULE_PERMISSION_CHANGE_EVENT,
  MODULE_PERMISSION_CHANGE_STORAGE_KEY,
  mergePermissions,
} from "../utils/module_permissions";
import { useAuth } from "../hooks/useAuth";
import { useErrorToastState } from "../utils/feedback";

const ModulePermissionsContext = createContext(null);
const MODULE_PERMISSION_CACHE_PREFIX = "monitoring:permissions-cache";

function formatErrorMessage(error) {
  return error?.response?.data?.message || error?.message || "Unable to load module permissions.";
}

function getPermissionCacheKey(userId) {
  const normalizedUserId = String(userId ?? "").trim();
  return normalizedUserId ? `${MODULE_PERMISSION_CACHE_PREFIX}:${normalizedUserId}` : "";
}

function readCachedPermissions(userId) {
  if (typeof window === "undefined") {
    return null;
  }

  const cacheKey = getPermissionCacheKey(userId);
  if (!cacheKey) {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(cacheKey);
    return raw ? mergePermissions(JSON.parse(raw)) : null;
  } catch (_) {
    return null;
  }
}

function writeCachedPermissions(userId, permissions) {
  if (typeof window === "undefined") {
    return;
  }

  const cacheKey = getPermissionCacheKey(userId);
  if (!cacheKey || !permissions || typeof permissions !== "object") {
    return;
  }

  try {
    window.localStorage.setItem(cacheKey, JSON.stringify(mergePermissions(permissions)));
  } catch (_) {}
}

export function ModulePermissionsProvider({ children }) {
  const { user, isAuthReady } = useAuth();
  const initialCachedPermissions = readCachedPermissions(user?.id);
  const [permissions, setPermissions] = useState(() => initialCachedPermissions);
  const [isLoading, setIsLoading] = useState(() => Boolean(user?.id) && !initialCachedPermissions);
  // False while `permissions` is still the localStorage copy from an earlier
  // session, true once the server has answered for the current user. Consumers
  // may grant access on the cached copy, but must not deny on it - see
  // `resolveModuleAccessView`.
  const [isConfirmed, setIsConfirmed] = useState(false);
  const [error, setError] = useErrorToastState("");
  const isMountedRef = useRef(false);

  useEffect(
    () => {
      // React Strict Mode mounts, cleans up, and mounts again in development.
      // Keep the mounted flag aligned with the current effect lifecycle so the
      // initial permissions fetch can complete and clear the loading state.
      isMountedRef.current = true;

      return () => {
        isMountedRef.current = false;
      };
    },
    []
  );

  const refreshPermissions = useCallback(
    async ({ silent = false } = {}) => {
      const cachedPermissions = readCachedPermissions(user?.id);

      if (!isAuthReady) {
        if (!isMountedRef.current) {
          return null;
        }
        setPermissions(cachedPermissions);
        setIsConfirmed(false);
        setError("");
        if (!silent) {
          setIsLoading(Boolean(user?.id) && !cachedPermissions);
        }
        return null;
      }

      if (!user?.id) {
        if (!isMountedRef.current) {
          return null;
        }
        setPermissions(null);
        setIsConfirmed(false);
        setError("");
        if (!silent) {
          setIsLoading(false);
        }
        return null;
      }

      if (!silent) {
        setIsLoading(true);
      }

      try {
        const response = await fetchModulePermissions();
        if (!isMountedRef.current) {
          return null;
        }
        const nextPermissions = mergePermissions(response?.data?.permissions);
        setPermissions(nextPermissions);
        setIsConfirmed(true);
        writeCachedPermissions(user?.id, nextPermissions);
        setError("");
        return nextPermissions;
      } catch (nextError) {
        if (!isMountedRef.current) {
          return null;
        }
        const message = formatErrorMessage(nextError);
        setError(message);
        return null;
      } finally {
        if (!isMountedRef.current) {
          return null;
        }
        if (!silent) {
          setIsLoading(false);
        }
      }
    },
    [isAuthReady, user?.id, setError]
  );

  const savePermissions = useCallback(
    async (nextPermissions) => {
      const response = await saveModulePermissions(nextPermissions);
      if (!isMountedRef.current) {
        return mergePermissions(response?.data?.permissions ?? nextPermissions);
      }
      const normalized = mergePermissions(response?.data?.permissions ?? nextPermissions);
      setPermissions(normalized);
      setIsConfirmed(true);
      writeCachedPermissions(user?.id, normalized);
      setError("");
      try {
        window.localStorage.setItem(MODULE_PERMISSION_CHANGE_STORAGE_KEY, String(Date.now()));
      } catch (_) {}
      window.dispatchEvent(new Event(MODULE_PERMISSION_CHANGE_EVENT));
      return normalized;
    },
    [user?.id, setError]
  );

  useEffect(() => {
    const cachedPermissions = readCachedPermissions(user?.id);

    if (!isAuthReady) {
      if (isMountedRef.current) {
        setPermissions(cachedPermissions);
        setIsConfirmed(false);
        setError("");
        setIsLoading(Boolean(user?.id) && !cachedPermissions);
      }
      return undefined;
    }

    if (!user?.id) {
      if (isMountedRef.current) {
        setPermissions(null);
        setIsConfirmed(false);
        setError("");
        setIsLoading(false);
      }
      return undefined;
    }

    if (isMountedRef.current) {
      setPermissions(cachedPermissions);
      // A new sign-in inherits the previous session's cache; it is a guess
      // again until this user's own fetch comes back.
      setIsConfirmed(false);
      setError("");
      setIsLoading(!cachedPermissions);
    }

    void refreshPermissions({ silent: Boolean(cachedPermissions) });

    const handlePermissionChange = () => {
      if (isAuthReady && user?.id) {
        void refreshPermissions({ silent: true });
      }
    };

    const handleStorage = (event) => {
      if (event?.key === MODULE_PERMISSION_CHANGE_STORAGE_KEY && isAuthReady && user?.id) {
        void refreshPermissions({ silent: true });
      }
    };

    const handleFocus = () => {
      if (isAuthReady && user?.id) {
        void refreshPermissions({ silent: true });
      }
    };

    // Skip a tick while the previous refresh is still running: two
    // overlapping polls can resolve out of order and overwrite fresh
    // data with stale.
    let refreshInFlight = false;
    const intervalId = startAutoRefresh(() => {
      if (refreshInFlight) return;
      refreshInFlight = true;
      void (async () => {
        try {
          if (isAuthReady && user?.id) {
            await refreshPermissions({ silent: true });
          }
        } finally {
          refreshInFlight = false;
        }
      })();
    }, AUTO_REFRESH_INTERVAL_MS);

    window.addEventListener("storage", handleStorage);
    window.addEventListener(MODULE_PERMISSION_CHANGE_EVENT, handlePermissionChange);
    window.addEventListener("focus", handleFocus);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener(MODULE_PERMISSION_CHANGE_EVENT, handlePermissionChange);
      window.removeEventListener("focus", handleFocus);
    };
  }, [isAuthReady, refreshPermissions, user?.id, setError]);

  const value = useMemo(
    () => ({
      permissions,
      isLoading,
      isConfirmed,
      error,
      refreshPermissions,
      savePermissions,
    }),
    [error, isConfirmed, isLoading, permissions, refreshPermissions, savePermissions]
  );

  return <ModulePermissionsContext.Provider value={value}>{children}</ModulePermissionsContext.Provider>;
}

export function useModulePermissions() {
  const context = useContext(ModulePermissionsContext);

  if (!context) {
    throw new Error("useModulePermissions must be used within a ModulePermissionsProvider");
  }

  return context;
}

