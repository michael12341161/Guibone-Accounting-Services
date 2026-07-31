import { api } from "./api";
import { getUserRole, ROLE_IDS } from "../utils/helpers";

/**
 * Long-poll driver behind the auto-refresh pollers.
 *
 * One held request per tab asks system_changes.php to answer only once something
 * the signed-in user can see actually changes. When it returns, the resources that
 * moved are handed to the subscribed refresh callbacks, which cuts the wait for a
 * change from the 10s poll interval to about a second.
 *
 * Staff only, by design: a held request occupies one of the server's 150 worker
 * threads for its whole wait, so the number of waiters has to stay bounded by
 * headcount rather than by how many clients happen to be signed in. Clients keep
 * the interval polling, which the counter table made cheap. The server enforces
 * this too - the gate here just avoids pointless requests.
 *
 * This is an accelerator, never the source of truth: every subscriber still has
 * its own interval as a floor, so a failed or unsupported long-poll degrades to
 * exactly the previous behaviour.
 */

/** Matches CHANGE_LONG_POLL_MAX_SECONDS in system_changes.php. */
const LONG_POLL_WAIT_SECONDS = 25;
/** Grace on top of the server's wait before the HTTP request is considered dead. */
const REQUEST_TIMEOUT_MS = (LONG_POLL_WAIT_SECONDS + 10) * 1000;
const RETRY_DELAYS_MS = [1000, 2000, 5000, 10000];
/** Re-check delay while signed out or signed in as a client. */
const INELIGIBLE_RETRY_MS = 5000;
/**
 * A handle whose interval was cleared stops heartbeating. Subscribers are pruned
 * after this long without one, which bounds the registry without needing callers
 * to change how they clean up (they call window.clearInterval directly).
 */
const HANDLE_STALE_MS = 30000;

/**
 * Mirrors the resource expansion in system_changes.php.
 *
 * The server answers about base resources only, so a subscriber asking for
 * "documents" would never see a resource of that name come back and would never
 * match. Expanding here keeps subscriptions comparable to the response. Keep this
 * in step with the expansion block in the endpoint.
 */
const RESOURCE_EXPANSIONS = Object.freeze({
  dashboard: ["clients", "tasks", "appointments", "scheduling", "payments", "users", "notifications"],
  reports: ["clients", "tasks", "appointments", "scheduling", "payments", "users"],
  documents: ["clients", "appointments"],
});

function expandResourceNames(resources) {
  const expanded = new Set();

  resources.forEach((resource) => {
    const normalized = String(resource || "").trim().toLowerCase();
    if (!normalized) {
      return;
    }

    const expansion = RESOURCE_EXPANSIONS[normalized];
    if (expansion) {
      expansion.forEach((entry) => expanded.add(entry));
      return;
    }

    expanded.add(normalized);
  });

  return expanded;
}

const subscribers = new Map();
let nextHandleId = 1;
let driverRunning = false;
let activeController = null;
let lastToken = "";
let lastResourceTokens = {};

function readSessionUser() {
  try {
    const raw = sessionStorage.getItem("session:user");
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

/** Long-polling is offered to staff roles only. See the note above. */
function isLongPollEligible() {
  const user = readSessionUser();
  if (!user || !(user.id || user.username)) {
    return false;
  }

  const roleId = Number(getUserRole(user));
  return Number.isInteger(roleId) && roleId > 0 && roleId !== ROLE_IDS.CLIENT;
}

function pruneStaleSubscribers() {
  const now = Date.now();
  subscribers.forEach((entry, handleId) => {
    if (entry.heartbeatAt !== null && now - entry.heartbeatAt > HANDLE_STALE_MS) {
      subscribers.delete(handleId);
    }
  });
}

/**
 * Resources to ask about: the union of what subscribers want. A subscriber that
 * named none wants everything, so the parameter is dropped and the server falls
 * back to its default set.
 */
function collectRequestedResources() {
  const union = new Set();

  for (const entry of subscribers.values()) {
    if (entry.resources === null) {
      return null;
    }

    entry.resources.forEach((resource) => union.add(resource));
  }

  return union.size > 0 ? Array.from(union) : null;
}

function notifySubscribers(changedResources) {
  pruneStaleSubscribers();

  const changed = new Set(changedResources);

  subscribers.forEach((entry) => {
    const matches =
      entry.resources === null ||
      changed.size === 0 ||
      Array.from(entry.resources).some((resource) => changed.has(resource));

    if (!matches) {
      return;
    }

    try {
      entry.onChange();
    } catch (_) {
      // A single bad subscriber must not stop the driver.
    }
  });
}

/** Resources whose token differs from the previous response. */
function diffResourceTokens(nextResources) {
  const changed = [];
  const next = {};

  Object.entries(nextResources || {}).forEach(([resource, payload]) => {
    if (!payload?.authorized || !payload?.token) {
      return;
    }

    next[resource] = String(payload.token);
    if (lastResourceTokens[resource] !== undefined && lastResourceTokens[resource] !== next[resource]) {
      changed.push(resource);
    }
  });

  lastResourceTokens = next;
  return changed;
}

function waitFor(ms) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function isHidden() {
  return typeof document !== "undefined" && document.visibilityState === "hidden";
}

/** Resolves once the tab is visible, so a background tab never holds a worker thread. */
function waitUntilVisible() {
  if (!isHidden()) {
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    const onVisible = () => {
      if (isHidden()) {
        return;
      }

      document.removeEventListener("visibilitychange", onVisible);
      resolve();
    };

    document.addEventListener("visibilitychange", onVisible);
  });
}

async function runDriver() {
  let failureCount = 0;

  while (driverRunning) {
    pruneStaleSubscribers();

    if (subscribers.size === 0) {
      driverRunning = false;
      break;
    }

    if (!isLongPollEligible()) {
      // Re-check rather than stop, so signing in picks the driver up without wiring.
      await waitFor(INELIGIBLE_RETRY_MS);
      continue;
    }

    await waitUntilVisible();
    if (!driverRunning) {
      break;
    }

    const requestedResources = collectRequestedResources();
    const controller = new AbortController();
    activeController = controller;

    try {
      const params = {
        wait: LONG_POLL_WAIT_SECONDS,
        since: lastToken,
      };
      if (requestedResources) {
        params.resources = requestedResources.join(",");
      }

      const response = await api.get("system_changes.php", {
        params,
        signal: controller.signal,
        timeout: REQUEST_TIMEOUT_MS,
        monitoringActivity: "passive",
      });

      failureCount = 0;

      const token = String(response?.data?.token || "");
      const changedResources = diffResourceTokens(response?.data?.resources);
      const tokenMoved = Boolean(lastToken) && token !== lastToken;
      lastToken = token;

      if (tokenMoved) {
        notifySubscribers(changedResources);
      }
    } catch (error) {
      if (controller.signal.aborted) {
        continue;
      }

      // 401 is handled globally by the api interceptor; back off and let the
      // eligibility check above settle once the session state is resolved.
      failureCount += 1;
      const delay = RETRY_DELAYS_MS[Math.min(failureCount - 1, RETRY_DELAYS_MS.length - 1)];
      await waitFor(delay);
    } finally {
      if (activeController === controller) {
        activeController = null;
      }
    }
  }

  driverRunning = false;
}

function ensureDriverRunning() {
  if (driverRunning || typeof window === "undefined") {
    return;
  }

  driverRunning = true;
  void runDriver();
}

/**
 * Registers a refresh callback against a set of resource names.
 *
 * Pass null to be notified about any change. Returns an unsubscribe function;
 * callers that cannot call it should call touchChangeSubscription on a timer
 * instead, which lets the driver prune them once they stop heartbeating.
 */
export function subscribeToResourceChanges(resources, onChange) {
  if (typeof window === "undefined") {
    return () => {};
  }

  const handleId = nextHandleId++;
  const expanded = Array.isArray(resources) && resources.length > 0
    ? expandResourceNames(resources)
    : null;
  const normalized = expanded && expanded.size > 0 ? expanded : null;

  subscribers.set(handleId, {
    resources: normalized,
    onChange,
    heartbeatAt: null,
  });

  ensureDriverRunning();

  const unsubscribe = () => {
    subscribers.delete(handleId);
  };
  // Carried so touchChangeSubscription can find the entry without a second lookup API.
  unsubscribe.handleId = handleId;
  return unsubscribe;
}

/** Marks a subscription as still alive. Called from its owner's interval tick. */
export function touchChangeSubscription(unsubscribe) {
  const entry = subscribers.get(unsubscribe?.handleId);
  if (entry) {
    entry.heartbeatAt = Date.now();
  }
}

/** Test/diagnostic hook: how many live subscriptions the driver is serving. */
export function getChangeSubscriberCount() {
  pruneStaleSubscribers();
  return subscribers.size;
}
