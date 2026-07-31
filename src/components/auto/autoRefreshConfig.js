import { subscribeToResourceChanges, touchChangeSubscription } from "../../services/realtime";

export const AUTO_REFRESH_INTERVAL_MS = 10000;
/**
 * How often the scheduler looks at its work, as opposed to how often it refreshes.
 * A tick is a couple of comparisons and no network, so it is cheap enough to run
 * every second - which is what lets a long-poll signal be acted on promptly.
 */
const SCHEDULER_TICK_MS = 1000;

/**
 * Starts an auto-refresh timer that skips its work while the tab is hidden.
 *
 * A plain setInterval keeps polling a background tab nobody is looking at, so a
 * dashboard left open overnight fires thousands of requests for results that are
 * never seen. Checking visibility inside the tick keeps the timer itself running,
 * which means callers still stop it with the same window.clearInterval(id) they
 * always used - the only thing that changes is that a hidden tab does no work.
 *
 * The interval is a ceiling on staleness, not the usual path. The timer ticks every
 * second and refreshes when either the long-poll driver reports that one of
 * `resources` changed, or `intervalMs` has elapsed since the last refresh. So a
 * change normally lands in about a second, and the interval is what remains when
 * the long-poll is unavailable (client roles, an error, an older server).
 *
 * Because a shorter tick also means a hidden tab resumes within a second of coming
 * back rather than waiting out a full interval, returning to a tab now shows fresh
 * data almost immediately.
 *
 * @param {() => void} callback   fired when a refresh is due while the tab is visible
 * @param {number} intervalMs     ceiling between refreshes; defaults to the shared 10s
 * @param {string[]|null} resources change-probe resource names this caller depends on
 *                                  (e.g. ["appointments"]). Omit to be woken by any
 *                                  change, which is correct but refreshes more often.
 * @returns {number} interval id, to be cleared with window.clearInterval
 */
export function startAutoRefresh(callback, intervalMs = AUTO_REFRESH_INTERVAL_MS, resources = null) {
  if (typeof window === "undefined") {
    return 0;
  }

  let lastRunAt = Date.now();
  let signalled = false;

  // The subscriber only flips a local flag, so it stays inert if the caller cleared
  // the interval without unsubscribing; the heartbeat below lets it be pruned.
  const unsubscribe = subscribeToResourceChanges(resources, () => {
    signalled = true;
  });

  const tickMs = Math.max(1, Math.min(intervalMs, SCHEDULER_TICK_MS));

  return window.setInterval(() => {
    // Heartbeat first: a hidden tab is still a live subscriber and must not be pruned.
    touchChangeSubscription(unsubscribe);

    // Anything other than "hidden" (including browsers that never set it) counts
    // as visible, so an unsupported browser keeps its old behaviour.
    if (typeof document !== "undefined" && document.visibilityState === "hidden") {
      return;
    }

    const now = Date.now();
    if (!signalled && now - lastRunAt < intervalMs) {
      return;
    }

    signalled = false;
    lastRunAt = now;
    callback();
  }, tickMs);
}
