/**
 * Consultation and appointment status rules, stated once.
 *
 * These lived twice: in `client_page/client_appointment.jsx`, where they decide
 * what a client may *request*, and in `admin_page/scheduling_management_admin.jsx`,
 * where they decide what staff may *grant*. Two copies of a rule that has to
 * agree between the person asking and the person answering is the drift hazard
 * worth closing here - not the line count.
 *
 * They agreed when this module was written, and that was measured rather than
 * assumed: the `status` table stores only capitalised names (Approved, Pending,
 * Reject, Reschedule), and on every one of those the two normalisers returned
 * identical strings. Where they differed was on lowercase and legacy spellings
 * the schema cannot currently produce - so this module keeps the admin page's
 * version, which is a strict superset, and the client page gains the extra
 * mappings rather than losing any.
 *
 * Both pages import these under their original local names, so no call site
 * changed and the consolidation cannot alter behaviour by renaming something.
 */

/**
 * Every spelling of "this was turned down" that has reached the database.
 * `Reject` is what the status row actually stores; the rest are older data and
 * other screens' wording for the same thing.
 *
 * Deliberately not `Object.freeze`d: freezing a Set does nothing to its
 * contents, so it would read as a guarantee this cannot make. The membership is
 * pinned by a test instead.
 */
export const REJECTED_CONSULTATION_STATUSES = new Set([
  "reject",
  "rejected",
  "declined",
  "cancelled",
  "canceled",
]);

/**
 * Canonical display casing for a stored status.
 *
 * Unknown values pass through trimmed rather than being forced to a default:
 * showing an unrecognised status verbatim is more useful than mislabelling it,
 * and both pages already relied on that.
 */
export function normalizeConsultationStatus(value) {
  // `|| ""` rather than `?? ""`, which is the client copy's form and the more
  // defensive of the two: the admin copy used `??`, so a falsy non-string - a
  // numeric 0 arriving where a status name was expected - rendered as the
  // literal "0". Neither page can reach that today (every admin call site
  // passes a name string, and the client's passes through a `||` chain ending
  // in "Pending"), but showing "0" as a status is never the right answer.
  const status = String(value || "").trim();
  if (!status) return "Pending";

  const lower = status.toLowerCase();
  if (lower === "active") return "Approved";
  if (lower === "pending") return "Pending";
  if (lower === "approved") return "Approved";
  if (REJECTED_CONSULTATION_STATUSES.has(lower)) return "Rejected";
  if (lower === "reschedule" || lower === "rescheduled") return "Reschedule";
  if (lower === "completed") return "Completed";
  return status;
}

/**
 * Whether a consultation in this status can still be moved.
 *
 * The server refuses to reschedule a rejected or completed consultation, so
 * neither page should offer it. This is the rule that most needs to be shared:
 * if the client page offered a reschedule the admin page would not honour, the
 * request would be accepted in the UI and then quietly refused.
 */
export function canRescheduleConsultation(status) {
  const value = normalizeConsultationStatus(status).toLowerCase();
  return !REJECTED_CONSULTATION_STATUSES.has(value) && value !== "completed";
}
