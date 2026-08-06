// Shared by the three work-update views: admin "Accountant Work Update",
// secretary "Work Update", and accountant "My Tasks".
//
// `cleanDescription` strips the bracketed meta lines out of a task description
// so only the human-written text is displayed. This trio's version is NOT the
// same as the one in task_helpers.js - the task-management pages strip a
// different set of tags - which is why each group keeps its own copy rather
// than sharing one in task_step_helpers.js.
//
// NOT extracted: `StatusBadge`. It is byte-identical in all three files, but it
// calls `statusStyle`, which differs in work_update.jsx. Sharing the badge would
// silently repaint that page.

import { ADMIN_ARCHIVED_TAG_RE, SECRETARY_ARCHIVED_TAG_RE } from "./task_step_helpers";

/**
 * Should the "Work Update" steps card close?
 *
 * The card keeps its own copy of the task it was opened for, so nothing removes
 * it when that task leaves the active list. Marking a task done, cancelling it,
 * or having it archived from another session all drop the task out of the list
 * while the card stays open on top, still showing a finished task - which is
 * what users saw after completing a task and then creating a new one.
 *
 * `activeTasks` is the already-filtered list the page renders (no completed,
 * declined-to-history or archived tasks).
 */
export const shouldCloseStepsPanel = (open, openTask, activeTasks) => {
  if (!open) return false;

  const openKey = String(openTask?.id ?? openTask?.task_id ?? "").trim();
  // No identifiable task means there is nothing to keep the card open for.
  if (!openKey) return true;

  const list = Array.isArray(activeTasks) ? activeTasks : [];
  return !list.some((task) => String(task?.id ?? task?.task_id ?? "").trim() === openKey);
};

/**
 * Everything that actually differs between the three work-update views.
 *
 * Measured rather than assumed: comparing the admin and secretary pages line by
 * line, order-independently, leaves 118 differing lines out of ~1,780 - and all
 * of them fall into the four keys below. This table is the first half of merging
 * the pages (finding 2): the role-varying behaviour becomes data, so the ~1,590
 * shared lines can later move to one component behind a `scope` prop.
 *
 * `stepRole` is the load-bearing one. It selects which steps the signed-in user
 * may complete, via getAssignedStepsForRole / roleCanCompleteStep - get it wrong
 * and a user is handed steps that belong to somebody else.
 */
export const WORK_UPDATE_SCOPES = Object.freeze({
  admin: Object.freeze({
    stepRole: "owner",
    // The admin board has a third bucket; the secretary view only ever shows a
    // task as pending or declined.
    includeInProgress: true,
    // Extra config for the task_list request. Undefined means "no config",
    // which is exactly what `api.get(url)` did before this key existed - so the
    // admin and secretary boards issue byte-identical requests to the ones they
    // always have. Only the accountant board narrows its own list.
    listRequestConfig: undefined,
    // The word in "N pending <x>-assigned steps".
    assignedLabel: "owner",
    // ...and in "Only <x>-assigned steps can add remarks", which on the admin
    // page says "admin" while the line above it says "owner". Preserved rather
    // than reconciled: both strings are live UI text, and picking one is a
    // wording decision, not a refactor. See finding 2.
    remarkLabel: "admin",
    // The accent is not one token. The admin card uses indigo-600 for solid
    // fills where the secretary card uses amber-500 - different shade, not just
    // different hue - so the classes are listed rather than templated.
    cardBorder: "border-slate-200 border-l-indigo-500 bg-white",
    panelBorder: "border-indigo-200 bg-indigo-50/80",
    panelEyebrow: "text-indigo-700",
    panelTitle: "text-indigo-950",
    panelHint: "text-indigo-700/90",
    countBadge: "bg-indigo-600 text-white shadow-sm",
    stepsBadge: "bg-indigo-600 text-white",
  }),
  secretary: Object.freeze({
    stepRole: "secretary",
    includeInProgress: false,
    listRequestConfig: undefined,
    assignedLabel: "secretary",
    remarkLabel: "secretary",
    cardBorder: "border-slate-200 border-l-amber-500 bg-white",
    panelBorder: "border-amber-200 bg-amber-50/80",
    panelEyebrow: "text-amber-700",
    panelTitle: "text-amber-950",
    panelHint: "text-amber-700/90",
    countBadge: "bg-amber-500 text-white shadow-sm",
    stepsBadge: "bg-amber-500 text-white",
  }),

  // The accountant's own board, "My Tasks". It was a separate 1,813-line file
  // sharing 1,545 lines with this one; folding it in is what this entry is for.
  //
  // Its palette is byte-identical to the admin board's - not a coincidence to
  // be tidied away, just two screens that were always the same colour. The one
  // thing it does NOT share with either other board is its request: it asks the
  // server for `view=my_tasks`, and an accountant seeing every task in the
  // system is a correctness bug that reads as "more rows than expected" rather
  // than as an error. my_tasks.test.jsx pins it.
  accountant: Object.freeze({
    stepRole: "accountant",
    includeInProgress: true,
    listRequestConfig: Object.freeze({
      monitoringChangeResources: Object.freeze(["tasks"]),
      params: Object.freeze({ view: "my_tasks" }),
    }),
    assignedLabel: "accountant",
    remarkLabel: "accountant",
    cardBorder: "border-slate-200 border-l-indigo-500 bg-white",
    panelBorder: "border-indigo-200 bg-indigo-50/80",
    panelEyebrow: "text-indigo-700",
    panelTitle: "text-indigo-950",
    panelHint: "text-indigo-700/90",
    countBadge: "bg-indigo-600 text-white shadow-sm",
    stepsBadge: "bg-indigo-600 text-white",
  }),
});

/** Mirrors resolveAppointmentScope: routes pass a role name, not the object. */
export function resolveWorkUpdateScope(scope) {
  return WORK_UPDATE_SCOPES[scope] || WORK_UPDATE_SCOPES.admin;
}

/**
 * Task counts for the summary tiles.
 *
 * Only the admin view counts "in progress" separately. Without the flag those
 * tasks fall into `pending`, which is what the secretary and accountant views
 * already do - so the flag changes which bucket a task lands in, not the total.
 */
export const countWorkUpdateStatuses = (tasks, scope = WORK_UPDATE_SCOPES.secretary) => {
  const list = Array.isArray(tasks) ? tasks : [];
  const includeInProgress = Boolean(scope?.includeInProgress);
  const counts = { total: list.length, pending: 0, declined: 0 };
  if (includeInProgress) {
    counts.progress = 0;
  }

  list.forEach((task) => {
    const status = String(task?.status || "pending").toLowerCase();
    if (status === "declined") {
      counts.declined += 1;
      return;
    }
    if (includeInProgress && status === "in progress") {
      counts.progress += 1;
      return;
    }
    counts.pending += 1;
  });

  return counts;
};

/**
 * Does a task survive the status dropdown?
 *
 * "not started" deliberately also matches a blank status and the legacy
 * "pending" value, because tasks predating the status column carry neither.
 * A selection this function does not recognise lets everything through, which
 * is what both pages already did - an unknown filter shows all rather than
 * silently emptying the board.
 */
export const matchesWorkUpdateStatusFilter = (
  taskStatus,
  selectedStatus,
  scope = WORK_UPDATE_SCOPES.secretary
) => {
  const status = String(taskStatus || "").toLowerCase();
  const selected = String(selectedStatus || "all").toLowerCase();

  if (selected === "all") return true;
  if (selected === "declined") return status === "declined";
  if (selected === "incomplete") return status === "incomplete";
  if (selected === "not started") {
    return status === "pending" || status === "not started" || !status;
  }
  // Offered by the admin board only; the other views never render the option.
  if (selected === "in progress") {
    return Boolean(scope?.includeInProgress) && status === "in progress";
  }

  return true;
};

/**
 * Is this task archived out of every work-update board?
 *
 * The two pages reach the same answer by different routes today: the admin page
 * tests both tags in its own `isTaskArchived`, while the secretary page tests
 * only its own tag there and excludes admin-archived tasks through a second
 * `adminArchivedTaskIdSet`. Same outcome, two implementations - which is exactly
 * the shape that drifts. One archived task is one archived task, for everyone.
 */
export const isWorkUpdateTaskArchived = (task) => {
  const lines = String(task?.description || "").split(/\r?\n/);
  return lines.some((line) => {
    const text = String(line || "");
    return ADMIN_ARCHIVED_TAG_RE.test(text) || SECRETARY_ARCHIVED_TAG_RE.test(text);
  });
};

export const cleanDescription = (desc) => {
  let d = String(desc || "");

  // Remove meta lines/segments that are not part of the actual step-by-step tasks.
  // Supports formats like:
  // [Progress] 80
  // [Priority] Medium
  // [Deadline] 25/02/2026
  d = d.replace(/^\s*\[(Progress|Priority|Deadline|Done|StepDone|StepPending|Archived|SecretaryArchived|CreatedAt|Appointment_ID)\]\s*.*$/gim, "");
  d = d.replace(/^\s*\[(StepCompletedAt|StepRemark|StepRemarkAt|StepReadAt|StepContinueAt|StepActivity)\s+\d+\]\s*.*$/gim, "");
  d = d.replace(/\s*\[Done\]\s*/gi, " ");

  // Remove step-by-step lines from the CARD description preview.
  // Steps are shown only in the floating "View Steps" card.
  d = d.replace(/^\s*Step\s*\d+(?:\s*\((?:Owner|Accountant|Secretary)\))?\s*[:-]\s*.*$/gim, "");

  // Remove inline "Step 1: ... Step 2: ..." segments
  d = d.replace(/\bStep\s*\d+(?:\s*\((?:Owner|Accountant|Secretary)\))?\s*[:-]\s*.*?(?=\bStep\s*\d+(?:\s*\((?:Owner|Accountant|Secretary)\))?\s*[:-]|$)/gis, "");

  return d.trim();
};
