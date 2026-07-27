// Appointment statuses arrive from the backend in several spellings ("active",
// "confirmed", "cancelled"/"canceled"). These helpers fold them into canonical
// keys for comparisons and Title Case labels for display.
//
// The client-facing appointment and dashboard pages deliberately keep their own
// lenient pass-through variants: they echo unrecognised backend statuses to the
// client verbatim rather than collapsing them into "Declined".

const APPROVED_STATUSES = ["approved", "active", "in progress", "started"];
const DECLINED_STATUSES = ["rejected", "reject", "declined", "cancelled", "canceled"];
const COMPLETED_STATUSES = ["completed", "done"];

const CANONICAL_LABELS = {
  pending: "Pending",
  approved: "Approved",
  declined: "Declined",
  completed: "Completed",
};

// Canonical lowercase key, or the lowercased original when it is not a status
// this app knows about.
export function normalizeAppointmentStatusKey(value) {
  const normalized = String(value || "").trim().toLowerCase();

  if (!normalized) return "pending";
  if (APPROVED_STATUSES.includes(normalized)) return "approved";
  if (COMPLETED_STATUSES.includes(normalized)) return "completed";
  if (DECLINED_STATUSES.includes(normalized)) return "declined";

  return normalized;
}

// Title Case label for display. Unknown statuses keep their original casing.
export function formatAppointmentStatusLabel(value) {
  const key = normalizeAppointmentStatusKey(value);
  return CANONICAL_LABELS[key] ?? String(value || "").trim();
}

export function isApprovedAppointmentStatus(value) {
  return normalizeAppointmentStatusKey(value) === "approved";
}

// Reports bucket every unknown status under "Other" so charts stay readable,
// and treat "in progress" as approved without recognising "started".
export function normalizeReportAppointmentStatus(statusRaw) {
  const status = String(statusRaw || "").trim().toLowerCase();

  if (status === "approved" || status === "active" || status === "in progress" || status === "confirmed") {
    return "Approved";
  }
  if (DECLINED_STATUSES.includes(status)) {
    return "Declined";
  }
  if (COMPLETED_STATUSES.includes(status)) return "Completed";
  if (status === "pending" || status === "") return "Pending";

  return statusRaw ? String(statusRaw) : "Other";
}
