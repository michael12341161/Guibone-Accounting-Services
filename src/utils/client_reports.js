// Shared vocabulary for the Client Reports module.
//
// The staff upload board and the client's own Reports page have to agree on what
// a report is called, how its category chip looks, and how its file is opened;
// keeping that here is what stops "Tax - Non-VAT" on one page from reading
// "non_vat" on the other.

import { resolveBackendAssetUrl } from "../services/api";

/**
 * The single dropdown the uploader picks from.
 *
 * Tax and audit are one control on purpose: the person uploading thinks in terms
 * of "which report is this", not "a type, and then a VAT flag". The pair is
 * split back into report_type/tax_type only when the request is built, which is
 * the shape the backend stores.
 */
export const REPORT_CATEGORY_OPTIONS = [
  { value: "tax:non_vat", label: "Tax - Non-VAT", reportType: "tax", taxType: "non_vat" },
  { value: "tax:vat", label: "Tax - VAT", reportType: "tax", taxType: "vat" },
  { value: "audit", label: "Audit", reportType: "audit", taxType: "" },
];

export const REPORT_TYPE_FILTER_OPTIONS = [
  { value: "", label: "All reports" },
  { value: "tax", label: "Tax" },
  { value: "audit", label: "Audit" },
];

export const REPORT_ACCEPTED_FILE_TYPES = ".pdf,application/pdf";
export const REPORT_MAX_FILE_BYTES = 15 * 1024 * 1024;

const REPORT_DATE_TIME_FORMAT = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export function findReportCategoryOption(value) {
  const normalized = String(value || "").trim();
  return REPORT_CATEGORY_OPTIONS.find((option) => option.value === normalized) || null;
}

/** Turns a stored report back into the dropdown value that produced it. */
export function getReportCategoryValue(report) {
  const reportType = String(report?.report_type || "").trim().toLowerCase();
  if (reportType !== "tax") {
    return reportType;
  }

  const taxType = String(report?.tax_type || "").trim().toLowerCase();
  return taxType ? `tax:${taxType}` : "tax";
}

export function getReportCategoryLabel(report) {
  const label = String(report?.category_label || "").trim();
  if (label) {
    return label;
  }

  const option = findReportCategoryOption(getReportCategoryValue(report));
  return option?.label || "Report";
}

export function getReportCategoryBadgeClass(report) {
  const reportType = String(report?.report_type || "").trim().toLowerCase();
  if (reportType === "audit") {
    return "border-violet-200 bg-violet-50 text-violet-700";
  }

  const taxType = String(report?.tax_type || "").trim().toLowerCase();
  if (taxType === "vat") {
    return "border-emerald-200 bg-emerald-50 text-emerald-700";
  }

  return "border-sky-200 bg-sky-50 text-sky-700";
}

/** Delivery outcome of the report email, for the staff board only. */
export function getReportEmailStatusBadge(status) {
  const normalized = String(status || "").trim().toLowerCase();

  if (normalized === "sent") {
    return { label: "Email sent", className: "border-emerald-200 bg-emerald-50 text-emerald-700" };
  }
  if (normalized === "failed") {
    return { label: "Email failed", className: "border-rose-200 bg-rose-50 text-rose-700" };
  }
  if (normalized === "skipped") {
    return { label: "Not emailed", className: "border-amber-200 bg-amber-50 text-amber-700" };
  }

  return { label: "Pending", className: "border-slate-200 bg-slate-50 text-slate-600" };
}

export function formatReportDateTime(value) {
  const raw = String(value || "").trim();
  if (!raw) return "-";

  // Timestamps arrive as "YYYY-MM-DD HH:MM:SS"; normalise the separator so
  // browsers parse them as local time instead of rejecting them.
  const date = new Date(raw.includes("T") ? raw : raw.replace(" ", "T"));
  if (Number.isNaN(date.getTime())) return raw;

  return REPORT_DATE_TIME_FORMAT.format(date);
}

export function formatReportFileSize(bytes) {
  const size = Number(bytes);
  if (!Number.isFinite(size) || size <= 0) {
    return "";
  }

  if (size < 1024) {
    return `${size} B`;
  }
  if (size < 1024 * 1024) {
    return `${(size / 1024).toFixed(0)} KB`;
  }

  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export function resolveReportUrl(filepath) {
  return resolveBackendAssetUrl(filepath);
}

/**
 * Rejects a file the server would reject anyway, before it is uploaded.
 * Returns an error message, or "" when the file is acceptable.
 */
export function getReportFileError(file) {
  if (!file) {
    return "Attach the report PDF before uploading.";
  }

  const name = String(file.name || "").toLowerCase();
  const isPdf = name.endsWith(".pdf") || String(file.type || "").toLowerCase() === "application/pdf";
  if (!isPdf) {
    return "Reports must be uploaded as a PDF file.";
  }

  if (Number(file.size) > REPORT_MAX_FILE_BYTES) {
    return `File too large. Max ${Math.round(REPORT_MAX_FILE_BYTES / (1024 * 1024))}MB.`;
  }

  return "";
}
