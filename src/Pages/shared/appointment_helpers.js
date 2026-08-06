import { formatDocumentTypeLabel, normalizeDocumentKey } from "../../utils/document_management";
import { IMAGE_EXT, fileExtension } from "../../utils/appointment_files";

// Helpers shared by the admin "Client Appointment" page and the secretary
// "Appointment Management" page. The two pages were 98% identical; these
// functions were byte-identical copies in both. Extracted verbatim - no
// behaviour was changed - so the two views cannot drift apart in this layer.
//
// NOTE: `paymentStatusPillClass` is deliberately NOT extracted. The two copies
// differ textually: the admin one also tests for "rejected" and "declined".
// Those branches are unreachable because normalizePaymentStatusKey collapses
// both to "reject" before the pill class is chosen, so the copies behave
// identically - but reconciling them is a judgement call, not a mechanical
// extraction, so they are left in place.

export function isImageAttachment(path, filename) {
  const ext = fileExtension(filename || path);
  return IMAGE_EXT.has(ext);
}

export function collectAttachmentEntries(row, description) {
  const desc = String(description || "");
  const attachmentMatches = Array.from(
    desc.matchAll(/^\s*\[Attachment\]\s*([^\r\n]*)\s*$/gim)
  )
    .map((m) => String(m?.[1] || "").trim())
    .filter(Boolean);

  const apiAttachments = Array.isArray(row?.attachments)
    ? row.attachments
        .map((item) => ({
          path: String(item?.path || item?.filepath || "").trim(),
          filename: String(item?.filename || "").trim(),
        }))
        .filter((item) => item.path)
    : [];

  const fallbackPath = String(row?.attachment_path || row?.attachment || "").trim();
  const fallbackFilename = String(row?.document_filename || "").trim();

  const map = new Map();
  const pushEntry = (path, filename = "") => {
    const p = String(path || "").trim();
    if (!p) return;
    const existing = map.get(p) || {};
    const resolvedFilename =
      String(filename || existing.filename || "").trim() ||
      String(p).split("/").pop() ||
      "Uploaded file";
    map.set(p, { path: p, filename: resolvedFilename });
  };

  attachmentMatches.forEach((path) => pushEntry(path));
  apiAttachments.forEach((item) => pushEntry(item.path, item.filename));
  pushEntry(fallbackPath, fallbackFilename);

  return Array.from(map.values());
}

export function resolveRowAttachments(row) {
  if (!row) return [];
  const fromRow = Array.isArray(row.attachments) ? row.attachments : [];
  if (fromRow.length > 0) return fromRow;
  if (row.attachmentPath) {
    return [
      {
        path: row.attachmentPath,
        filename:
          row.attachmentFilename ||
          String(row.attachmentPath).split("/").pop() ||
          "Uploaded file",
      },
    ];
  }
  return [];
}

export function readMetaLines(text, key) {
  const source = String(text || "");
  const escaped = String(key).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`^\\s*\\[${escaped}\\]\\s*([^\\r\\n]*)\\s*$`, "gim");
  const values = [];
  let match;

  while ((match = re.exec(source)) !== null) {
    const value = String(match[1] || "").trim();
    if (value) {
      values.push(value);
    }
  }

  return values;
}

export function extractProcessingDocuments(row, description) {
  const rawValues = [];

  if (Array.isArray(row?.processing_document_labels)) {
    rawValues.push(...row.processing_document_labels);
  }
  if (Array.isArray(row?.processing_documents)) {
    rawValues.push(...row.processing_documents);
  }
  rawValues.push(...readMetaLines(description, "Processing_Document"));
  rawValues.push(...readMetaLines(description, "Processing_Documents"));

  const seen = new Set();
  const labels = [];

  rawValues.forEach((value) => {
    String(value || "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)
      .forEach((item) => {
        const key = normalizeDocumentKey(item);
        const label = formatDocumentTypeLabel(item);
        const dedupeKey = key || label.toLowerCase();
        if (seen.has(dedupeKey)) {
          return;
        }

        seen.add(dedupeKey);
        labels.push(label);
      });
  });

  return labels;
}

export function normalizeStatusLabel(status) {
  const raw = String(status || "").trim();
  if (!raw) return "Pending";
  const value = raw.toLowerCase();
  if (value === "active") return "Approved";
  if (value === "reschedule" || value === "rescheduled") return "Reschedule";
  if (["declined", "reject", "rejected", "cancelled", "canceled"].includes(value)) return "Rejected";
  return raw;
}

export function normalizeAppointmentDecisionStatus(status) {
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

export function canActOnAppointmentStatus(status) {
  const value = normalizeAppointmentDecisionStatus(status);
  return value === "pending" || value === "reschedule";
}

export function getAppointmentDecisionStatusSortRank(status) {
  const value = normalizeAppointmentDecisionStatus(status);
  if (value === "pending") return 0;
  if (value === "approved") return 2;
  return 1;
}

// A rescheduled request already carries its new date/time but is still awaiting
// a final decision, so it stays actionable alongside pending requests.
//
// Moved here verbatim from the admin appointment page when the admin and
// secretary screens were merged. It is one of the two behaviours that genuinely
// differ between them: the admin list lifts a request whose payment still needs
// attention above the other pending ones, so money-blocked work surfaces first.
// The secretary list sorts on the decision status alone. See APPOINTMENT_SCOPES.
export function getAppointmentRequestSortRank(status, paymentStatus) {
  const decisionRank = getAppointmentDecisionStatusSortRank(status);
  const paymentKey = normalizePaymentStatusKey(paymentStatus);

  if (decisionRank === 0 && ["pending", "due_today", "last_day_extension", "penalty"].includes(paymentKey)) {
    return -1;
  }

  return decisionRank;
}

// The second genuine difference. The secretary screen hides consultations
// because they are managed from the scheduling screen instead; the admin screen
// lists everything. Extracted verbatim from the secretary page's inline check.
export function isConsultationAppointment(serviceName, description) {
  return (
    String(serviceName || "").toLowerCase() === "consultation" ||
    /^\s*\[Type\]\s*Consultation\s*$/im.test(String(description || ""))
  );
}

/**
 * The complete set of differences between the admin and secretary appointment
 * screens.
 *
 * Before the merge these were two 1,400-line files that differed on 29 lines.
 * Everything else was identical. Keeping the divergence in one table means a
 * future change has to state which role it applies to rather than being copied
 * into one file and forgotten in the other.
 */
export const APPOINTMENT_SCOPES = {
  admin: {
    formId: "admin-appointment-edit-form",
    // Admin sees consultations; the secretary handles those from scheduling.
    includeConsultations: true,
    // Admin promotes payment-blocked requests to the top of the list.
    prioritizeUnpaidRequests: true,
  },
  secretary: {
    formId: "secretary-appointment-edit-form",
    includeConsultations: false,
    prioritizeUnpaidRequests: false,
  },
};

export function resolveAppointmentScope(scope) {
  return APPOINTMENT_SCOPES[scope] || APPOINTMENT_SCOPES.admin;
}

export function statusPillClass(status) {
  const value = normalizeAppointmentDecisionStatus(status);
  if (value === "approved") {
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  if (value === "declined") {
    return "bg-rose-50 text-rose-700 border-rose-200";
  }
  if (value === "reschedule") {
    return "bg-sky-50 text-sky-700 border-sky-200";
  }
  if (value === "completed") {
    return "bg-indigo-50 text-indigo-700 border-indigo-200";
  }
  return "bg-amber-50 text-amber-700 border-amber-200";
}

export function normalizePaymentStatusLabel(status, hasPayment = false) {
  const raw = String(status || "").trim();
  if (!raw) {
    return hasPayment ? "Pending" : "Pending";
  }
  return raw;
}

export function normalizePaymentStatusKey(status) {
  const value = String(status || "").trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
  if (value === "paid") {
    return "paid";
  }
  if (value === "processing") {
    return "processing";
  }
  if (value === "due today" || value === "duetoday") {
    return "due_today";
  }
  if (value === "last day extension" || value === "lastdayextension") {
    return "last_day_extension";
  }
  if (value === "penalty") {
    return "penalty";
  }
  if (value === "reject" || value === "rejected" || value === "declined") {
    return "reject";
  }
  return "pending";
}

export function formatPaymentDueDate(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const parsed = new Date(raw.includes("T") ? raw : `${raw}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return raw;
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(parsed);
}

export function formatAppointmentTime(value) {
  const raw = String(value || "").trim();
  if (!raw || raw === "-") return raw;

  const normalizedDisplay = raw.match(/^(\d{1,2}):(\d{2})\s*(am|pm)$/i);
  if (normalizedDisplay) {
    return `${Number(normalizedDisplay[1])}:${normalizedDisplay[2]} ${normalizedDisplay[3].toLowerCase()}`;
  }

  const match = raw.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!match) return raw;

  const hour = Number(match[1]);
  if (!Number.isFinite(hour) || hour < 0 || hour > 23) return raw;

  const period = hour >= 12 ? "pm" : "am";
  const hour12 = hour % 12 || 12;
  return `${hour12}:${match[2]} ${period}`;
}

export function formatRescheduleDateTime(dateValue, timeValue) {
  const dateLabel = formatPaymentDueDate(dateValue);
  if (!dateLabel) return "";
  const timeLabel = formatAppointmentTime(timeValue);
  return timeLabel ? `${dateLabel} and ${timeLabel}` : dateLabel;
}

export function formatActionBy(row) {
  const status = normalizeAppointmentDecisionStatus(row?.statusRaw || row?.status);
  if (!status || status === "pending") return "-";

  const display = String(row?.actionBy || "")
    .trim()
    .replace(/\s+/g, " ");
  const tokens = display ? display.split(" ") : [];
  if (tokens.length > 1 && new Set(tokens.map((token) => token.toLowerCase())).size === 1) {
    return tokens[0];
  }
  return display || "-";
}

export function createInitialEditForm() {
  return {
    id: "",
    client: "",
    service: "",
    paymentId: "",
    paymentStatus: "pending",
    hasPaymentRecord: false,
    meetingType: "",
    date: "",
    time: "",
    notes: "",
  };
}

// Shared constants for the admin and secretary appointment pages. These were
// byte-identical copies in both files. PAGE_SIZE is scoped to this pair on
// purpose - see the note in client_management_helpers.js.

export const PAGE_SIZE = 10;

export const APPOINTMENT_PAYMENT_STATUS_OPTIONS = [
  { value: "pending", label: "Pending" },
  { value: "due_today", label: "Due Today" },
  { value: "last_day_extension", label: "Last Day Extension" },
  { value: "penalty", label: "Penalty" },
  { value: "processing", label: "Processing" },
  { value: "paid", label: "Paid" },
  { value: "reject", label: "Reject" },
];

export const APPOINTMENT_STATUS_FILTER_OPTIONS = [
  { value: "all", label: "All Status" },
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "declined", label: "Rejected" },
  { value: "reschedule", label: "Reschedule" },
  { value: "completed", label: "Completed" },
];

export const APPOINTMENT_PAYMENT_FILTER_OPTIONS = [
  { value: "all", label: "All Payment Status" },
  ...APPOINTMENT_PAYMENT_STATUS_OPTIONS,
];
