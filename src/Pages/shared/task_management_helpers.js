// Everything that actually differs between the two task-management boards.
//
// Measured rather than assumed. The admin "Accountant Task" and secretary "Task
// Management" pages were 10% apart; unifying their assignee matchers (see
// task_assignee_helpers.js) took that to 6.2% - 193 lines out of ~3,030. Every
// one of those falls into a key below, so the ~2,930 shared lines can move into
// one component behind a `scope` prop.
//
// Two of these are drift rather than design, and are marked as such. They are
// preserved exactly rather than reconciled, because changing either one changes
// what a page does, which is a product decision and not a refactor.

import {
  ADMIN_ARCHIVED_TAG_RE,
  SECRETARY_ARCHIVED_TAG_RE,
} from "./task_step_helpers";

/**
 * The partner-accountant empty state.
 *
 * Identical wording on both boards - the admin page inlined the ternary and the
 * secretary page had already extracted this exact function, so sharing it is a
 * pure de-duplication with no string change.
 */
export function getPartnerAccountantEmptyStateMessage(allowAllSpecializations) {
  return allowAllSpecializations
    ? "No partner accountant is available yet."
    : "No partner accountant matches this task specialization yet.";
}

export const TASK_MANAGEMENT_SCOPES = Object.freeze({
  admin: Object.freeze({
    // --- assignee eligibility ---------------------------------------------
    // Consumed by canUserBeAssignedService. The admin board offers a secretary
    // only when their specialization matches; the secretary board offers any.
    assignee: Object.freeze({ allowSecretaries: false }),

    // --- the archive listing ----------------------------------------------
    // The one place the two boards genuinely disagree about what "archived"
    // means. The admin archive lists tasks archived by *either* role; the
    // secretary archive lists only its own. Both descriptions say so, so this
    // is deliberate - and it is exactly the difference that a shared
    // `isTaskArchived` would erase without any test or build failing.
    archiveIncludesAdminArchived: true,
    archiveDescription: "Only tasks archived from this page are shown here.",
    // <ArchiveTasksCompleted scope={...}> - the admin board passes nothing.
    archiveListScope: undefined,

    // --- the workload limit -----------------------------------------------
    // ⚠️ DRIFT, preserved deliberately. Both boards edit the same *global*
    // setting, and gate it differently: the admin board demands the built-in
    // admin role on top of the `tasks:task-limit` permission, the secretary
    // board demands only the permission. So one custom role can edit the limit
    // on one page and not the other. The server is looser than both. Recorded
    // in system_analysis.md finding 2; not resolved here because tightening or
    // loosening a permission is a decision, not a refactor.
    requireAdminRoleForWorkloadLimit: true,
    workloadLimitDeniedMessage: "Only admins can change this limit.",

    // --- copy --------------------------------------------------------------
    serviceRequiredMessage: "Please select a task title (service).",
    searchPlaceholder: "Search active tasks by client name...",
    emptySearchMessage: "No matching active tasks found.",
    // Fixed string here; null on the secretary board, which reuses its
    // specialization-aware empty state for the same condition.
    partnerUnavailableMessage: "No accountant partners are available right now.",

    // --- features one board has and the other does not ---------------------
    // ⚠️ DRIFT in the same sense: each of these is an improvement that landed
    // on one copy. Preserved so the merge does not quietly hand either board a
    // feature it has never had.
    showServiceDuration: true, // the "~2 days" badge next to the service
    showAssignedClientLine: false, // "Assigned client and service: X • Y"
    notifyOnTaskCreated: false, // refresh the bell immediately after creating
    autoRefreshScopes: undefined, // startAutoRefresh(fn, interval, scopes?)
  }),

  secretary: Object.freeze({
    assignee: Object.freeze({ allowSecretaries: true }),

    archiveIncludesAdminArchived: false,
    archiveDescription: "Only tasks archived from secretary task management are shown here.",
    archiveListScope: "secretary",

    requireAdminRoleForWorkloadLimit: false,
    workloadLimitDeniedMessage: "You need Task Limit permission to update this limit.",

    serviceRequiredMessage: "Please select a service.",
    searchPlaceholder: "Search by client name...",
    emptySearchMessage: "No matching tasks found.",
    partnerUnavailableMessage: null,

    showServiceDuration: false,
    showAssignedClientLine: true,
    notifyOnTaskCreated: true,
    autoRefreshScopes: Object.freeze(["tasks"]),
  }),
});

/** Mirrors resolveWorkUpdateScope: routes pass a role name, not the object. */
export function resolveTaskManagementScope(scope) {
  return TASK_MANAGEMENT_SCOPES[scope] || TASK_MANAGEMENT_SCOPES.admin;
}

const hasTag = (task, re) =>
  String(task?.description || "")
    .split(/\r?\n/)
    .some((line) => re.test(String(line || "")));

/**
 * Is this task hidden from the active board?
 *
 * Always both tags, for both boards. The two pages reached this by different
 * routes - the admin page tested both tags in its own `isTaskArchived`, while
 * the secretary page tested only its own tag there and excluded admin-archived
 * tasks through a separate `!isAdminArchivedTask(task)` term in the filter -
 * but the result was identical. A task archived by anyone is off everyone's
 * active board.
 *
 * Note this is NOT the same question as isTaskArchivedForScope below, even
 * though both pages answered them with one function. That is the trap here.
 */
export function isTaskHiddenFromActiveList(task) {
  return hasTag(task, ADMIN_ARCHIVED_TAG_RE) || hasTag(task, SECRETARY_ARCHIVED_TAG_RE);
}

/**
 * Does this task belong in *this board's* archive listing?
 *
 * Unlike the active filter, this one really does differ. The secretary archive
 * is a record of what was archived from the secretary board; the admin archive
 * is a record of everything. Collapsing the two would either leak secretary
 * archives into a listing that says "archived from this page", or hide admin
 * archives from the board that is supposed to show them.
 */
export function isTaskArchivedForScope(task, scope = TASK_MANAGEMENT_SCOPES.admin) {
  if (hasTag(task, SECRETARY_ARCHIVED_TAG_RE)) return true;
  return Boolean(scope?.archiveIncludesAdminArchived) && hasTag(task, ADMIN_ARCHIVED_TAG_RE);
}

/**
 * May this user change the global task workload limit?
 *
 * `canViewTaskLimit` is the `tasks:task-limit` module permission, computed
 * identically on both boards. The extra role test is the admin board's own,
 * and is the drift described on the scope table.
 */
export function canManageTaskWorkloadLimit(user, canViewTaskLimit, scope = TASK_MANAGEMENT_SCOPES.admin) {
  if (!canViewTaskLimit) return false;
  if (!scope?.requireAdminRoleForWorkloadLimit) return true;

  return (
    Number(user?.role_id || user?.roleId || 0) === 1 ||
    String(user?.role || user?.role_name || "").trim().toLowerCase() === "admin"
  );
}

/**
 * The error shown when no partner accountant can be selected.
 *
 * The admin board says one fixed thing; the secretary board reuses its empty
 * state, which varies with whether the service accepts all specializations.
 * Different wording for the same condition - kept because both strings are
 * live UI text. `partnerUnavailableMessage: null` means "use the empty state".
 */
export function getPartnerAccountantErrorMessage(allowAllSpecializations, scope = TASK_MANAGEMENT_SCOPES.admin) {
  return scope?.partnerUnavailableMessage ?? getPartnerAccountantEmptyStateMessage(allowAllSpecializations);
}
