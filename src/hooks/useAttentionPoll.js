import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { AUTO_REFRESH_INTERVAL_MS, startAutoRefresh } from "../components/auto/autoRefreshConfig";
import { useAuth } from "./useAuth";

// Polling scaffold shared by every sidebar attention badge. `load` runs once on
// mount, then on window focus and on a fixed interval. The value resets to
// `emptyValue` whenever the signed-in role may not see the badge or a request
// fails, and the in-flight request is aborted before each new run and on unmount.
export function useAttentionPoll({
  roles,
  load,
  emptyValue = 0,
  deps = [],
  intervalMs = AUTO_REFRESH_INTERVAL_MS,
}) {
  const location = useLocation();
  const { isAuthReady, role, user } = useAuth();
  const [value, setValue] = useState(emptyValue);

  // Callers pass an inline loader; keeping it and the current auth values in refs
  // lets the effect depend on the identity values below instead of re-subscribing
  // on every render, while each run still reads the latest user.
  const loadRef = useRef(load);
  loadRef.current = load;

  const authRef = useRef(null);
  authRef.current = { user, role };

  useEffect(() => {
    if (!isAuthReady || !roles.includes(role)) {
      setValue(emptyValue);
      return undefined;
    }

    let active = true;
    let activeController = null;

    const run = async () => {
      if (activeController) {
        activeController.abort();
      }

      const controller = new AbortController();
      activeController = controller;

      try {
        const next = await loadRef.current({
          signal: controller.signal,
          ...authRef.current,
        });
        if (!active) return;

        setValue(next);
      } catch (_) {
        if (!active || controller.signal.aborted) return;
        setValue(emptyValue);
      }
    };

    void run();

    const handleWindowFocus = () => {
      void run();
    };

    window.addEventListener("focus", handleWindowFocus);
    const intervalId = startAutoRefresh(() => {
      void run();
    }, intervalMs);

    return () => {
      active = false;
      if (activeController) {
        activeController.abort();
      }
      window.removeEventListener("focus", handleWindowFocus);
      window.clearInterval(intervalId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthReady, location.pathname, role, user?.id, user?.user_id, user?.User_ID, ...deps]);

  return value;
}
