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
