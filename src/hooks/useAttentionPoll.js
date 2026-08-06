import { useEffect, useRef, useState } from "react";
import { AUTO_REFRESH_INTERVAL_MS, startAutoRefresh } from "../components/auto/autoRefreshConfig";
import { useAuth } from "./useAuth";

// Polling scaffold shared by every sidebar attention badge. `load` runs once on
// mount, then on window focus, on a fixed interval, and whenever the change
// probe reports that a watched resource moved. The value resets to `emptyValue`
// whenever the signed-in role may not see the badge, and the in-flight request
// is aborted on unmount.
//
// Route changes deliberately do NOT re-subscribe. Each badge costs a list
// request, several badges are mounted at once, and keying the effect on the
// pathname re-fired all of them on every navigation - competing for the
// connection with the data of the page the user had just opened, which is the
// one thing they are actually waiting for. The badges stay current without it:
// a mutation clears the change-aware cache and moves the change token, which
// wakes this poll within a tick.
export function useAttentionPoll({
  roles,
  load,
  emptyValue = 0,
  deps = [],
  intervalMs = AUTO_REFRESH_INTERVAL_MS,
}) {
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
      // A run already in flight is left alone rather than aborted. Aborting was
      // self-defeating: the scheduler ticks every second so it can act on a
      // change signal promptly, so any request slower than that tick was killed
      // before it could resolve and the badge never left its initial value.
      // Skipping instead means a slow request still finishes and still counts.
      if (activeController) {
        return;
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
      } finally {
        if (activeController === controller) {
          activeController = null;
        }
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
  }, [isAuthReady, role, user?.id, user?.user_id, user?.User_ID, ...deps]);

  return value;
}
