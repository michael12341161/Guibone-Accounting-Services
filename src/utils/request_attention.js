function normalizeDecisionStatus(status) {
  const value = String(status || "").trim().toLowerCase();

  if (!value || value === "pending" || value === "not started") {
    return "pending";
  }

  if (value === "approved" || value === "active" || value === "started" || value === "in progress") {
    return "approved";
  }

  if (value === "reschedule" || value === "rescheduled") {
    return "reschedule";
  }

  if (value === "declined" || value === "reject" || value === "rejected" || value === "cancelled" || value === "canceled") {
    return "declined";
  }

  return value;
}

// A rescheduled appointment is still awaiting a decision, so it keeps the
// sidebar badge lit. Consultations have no reschedule-pending state of their own.
const APPOINTMENT_ATTENTION_STATUSES = new Set(["pending", "reschedule"]);
const CONSULTATION_ATTENTION_STATUSES = new Set(["pending"]);

function resolveAppointmentKey(row) {
  return String(row?.Appointment_ID ?? row?.appointment_id ?? row?.id ?? "").trim();
}

function resolveConsultationKey(row) {
  return String(row?.Consultation_ID ?? row?.consultation_id ?? row?.Scheduling_ID ?? row?.scheduling_id ?? row?.id ?? "").trim();
}

function getAppointmentStatus(row) {
  return row?.Status_name || row?.Status || row?.status || row?.appointment_status || "";
}

function getConsultationStatus(row) {
  return row?.Status_name || row?.Status || row?.status || "";
}

function countRowsNeedingAttention(list, getKey, getStatus, statuses) {
  const seen = new Set();
  let total = 0;

  (Array.isArray(list) ? list : []).forEach((row) => {
    if (!row || !statuses.has(normalizeDecisionStatus(getStatus(row)))) return;

    const key = getKey(row);
    if (!key || seen.has(key)) return;
    seen.add(key);

    total += 1;
  });

  return total;
}

// Counts appointments still awaiting a decision: pending *and* rescheduled.
export function countPendingAppointmentRequests(list) {
  return countRowsNeedingAttention(
    list,
    resolveAppointmentKey,
    getAppointmentStatus,
    APPOINTMENT_ATTENTION_STATUSES
  );
}

export function countPendingConsultationRequests(list) {
  return countRowsNeedingAttention(
    list,
    resolveConsultationKey,
    getConsultationStatus,
    CONSULTATION_ATTENTION_STATUSES
  );
}

export function buildPendingAppointmentRequestMessage(count) {
  const normalizedCount = Math.max(0, Math.trunc(Number(count) || 0));
  const requestLabel = normalizedCount === 1 ? "appointment request" : "appointment requests";
  return `You have ${normalizedCount} ${requestLabel} awaiting a decision.`;
}

export function buildPendingConsultationRequestMessage(count) {
  const normalizedCount = Math.max(0, Math.trunc(Number(count) || 0));
  const requestLabel = normalizedCount === 1 ? "consultation request" : "consultation requests";
  return `You have ${normalizedCount} pending ${requestLabel} to review.`;
}
