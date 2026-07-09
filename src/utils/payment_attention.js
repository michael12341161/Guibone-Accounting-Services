export function normalizePaymentStatusLabel(status) {
  const raw = String(status || "").trim();
  return raw || "Pending";
}

export function normalizePaymentStatusKey(status) {
  const value = normalizePaymentStatusLabel(status)
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");

  if (value === "due today" || value === "duetoday") {
    return "due_today";
  }

  if (value === "last day extension" || value === "lastdayextension") {
    return "last_day_extension";
  }

  if (value === "rejected" || value === "declined") {
    return "reject";
  }

  return value;
}

function getPaymentObject(row) {
  return row?.payment && typeof row.payment === "object" ? row.payment : {};
}

function isPaymentSubmissionRow(row) {
  const payment = getPaymentObject(row);

  return Boolean(
    row?.payment_exists ??
      payment?.exists ??
      row?.payment_screenshot ??
      payment?.screenshot ??
      row?.payment_id ??
      payment?.id
  );
}

function getPaymentStatus(row) {
  const payment = getPaymentObject(row);

  return (
    row?.payment_status_name ||
    row?.payment_status ||
    payment?.status_name ||
    payment?.status ||
    ""
  );
}

function resolvePaymentSubmissionKey(row) {
  const payment = getPaymentObject(row);
  const paymentId = String(row?.payment_id ?? payment?.id ?? "").trim();
  if (paymentId) {
    return `payment:${paymentId}`;
  }

  const appointmentId = String(
    row?.Appointment_ID ?? row?.appointment_id ?? row?.id ?? payment?.appointment_id ?? ""
  ).trim();
  if (appointmentId) {
    return `appointment:${appointmentId}`;
  }

  return "";
}

export function countProcessingPaymentSubmissions(list) {
  const seen = new Set();
  let total = 0;

  (Array.isArray(list) ? list : []).forEach((row) => {
    if (!row || !isPaymentSubmissionRow(row)) return;

    if (normalizePaymentStatusKey(getPaymentStatus(row)) !== "processing") {
      return;
    }

    const key = resolvePaymentSubmissionKey(row);
    if (!key || seen.has(key)) return;
    seen.add(key);

    total += 1;
  });

  return total;
}

export function buildPendingPaymentProcessingMessage(count) {
  const normalizedCount = Math.max(0, Math.trunc(Number(count) || 0));
  const paymentLabel = normalizedCount === 1 ? "payment" : "payments";
  return `You have ${normalizedCount} processing ${paymentLabel} to review.`;
}