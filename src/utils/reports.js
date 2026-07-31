import { jsPDF } from "jspdf";
import * as XLSX from "xlsx";
import { formatDate, parseDate, toIsoDate } from "./helpers";

// Shared building blocks for the admin and secretary report pages: the range
// filters, the status normalizers the charts colour by, and the CSV/Excel/PDF
// exporters. Both pages render different report sets on top of these.

export const TASK_STATUS_COLORS = {
  Completed: "#10b981",
  Done: "#10b981",
  "In Progress": "#0ea5e9",
  "Not Started": "#f59e0b",
  Pending: "#f59e0b",
  Incomplete: "#f97316",
  Overdue: "#f43f5e",
  Declined: "#f43f5e",
  Other: "#94a3b8",
};

export const APPOINTMENT_STATUS_COLORS = {
  Approved: "#10b981",
  Pending: "#f59e0b",
  Reschedule: "#6366f1",
  Declined: "#f43f5e",
  Completed: "#0ea5e9",
  Other: "#94a3b8",
};

// Reports are windowed by a calendar range the reader picks from two date
// inputs. Either end may be left blank, which makes that side unbounded; both
// blank is the "all time" view the old preset dropdown used to offer.
export const DEFAULT_RANGE_DAYS = 30;

export const EXPORT_FORMATS = [
  { value: "csv", label: "CSV" },
  { value: "excel", label: "Excel (.xlsx)" },
  { value: "pdf", label: "PDF" },
];

export const CHART_PALETTE = [
  "#0f766e",
  "#0ea5e9",
  "#6366f1",
  "#f59e0b",
  "#f43f5e",
  "#8b5cf6",
  "#14b8a6",
  "#22c55e",
  "#64748b",
];

export const REPORT_PAGE_SIZE = 10;

export const parseDateValue = parseDate;

export function formatReportDate(value) {
  return formatDate(value);
}

// Unlike the shared `formatTime`, reports echo an unrecognised value back so a
// free-text time entered by staff still shows up in the exported row.
export function formatReportTime(value) {
  const raw = String(value || "").trim();
  if (!raw) return "-";

  const match = raw.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm)?$/i);
  if (!match) return raw;

  let hour = Number(match[1]);
  const minute = match[2];
  const periodInput = String(match[3] || "").toLowerCase();
  if (periodInput === "pm" && hour < 12) hour += 12;
  if (periodInput === "am" && hour === 12) hour = 0;
  if (!Number.isFinite(hour) || hour < 0 || hour > 23) return raw;

  const period = hour >= 12 ? "pm" : "am";
  const hour12 = hour % 12 || 12;
  return `${hour12}:${minute} ${period}`;
}

export function startOfDay(dateValue) {
  return new Date(dateValue.getFullYear(), dateValue.getMonth(), dateValue.getDate());
}

export const toReportDateInputValue = toIsoDate;

// The picker state is always `{ start, end }` with `YYYY-MM-DD` strings, which
// is exactly what a native date input reads and writes.
export function normalizeReportRange(range) {
  if (!range || typeof range !== "object") return { start: "", end: "" };
  return {
    start: toReportDateInputValue(range.start),
    end: toReportDateInputValue(range.end),
  };
}

// Opening a report lands on the same window the preset dropdown defaulted to:
// the last 30 days with no closing date. Leaving the end open matters because
// tasks are windowed on their due date, so a report capped at today would hide
// every piece of work that is still ahead of schedule until the reader widened
// the range by hand.
export function createDefaultReportRange(days = DEFAULT_RANGE_DAYS) {
  const start = startOfDay(new Date());
  start.setDate(start.getDate() - (Math.max(1, days) - 1));
  return { start: toReportDateInputValue(start), end: "" };
}

// Directory-style reports (clients, employees) list everything by default and
// use the calendar to narrow down, so they start with both ends open.
export function createAllTimeReportRange() {
  return { start: "", end: "" };
}

export function formatReportRangeLabel(range) {
  const { start, end } = normalizeReportRange(range);
  if (!start && !end) return "All time";
  if (start && !end) return `From ${formatReportDate(start)}`;
  if (!start && end) return `Until ${formatReportDate(end)}`;
  if (start === end) return formatReportDate(start);
  return `${formatReportDate(start)} to ${formatReportDate(end)}`;
}

// Both ends are inclusive and compared by calendar day, so a record stamped
// with a time still counts on the day the reader selected.
export function matchesRange(value, range) {
  const { start, end } = normalizeReportRange(range);
  if (!start && !end) return true;

  const parsed = parseDateValue(value);
  if (!parsed) return false;
  const day = startOfDay(parsed);

  if (start) {
    const from = parseDateValue(start);
    if (!from || day < startOfDay(from)) return false;
  }
  if (end) {
    const to = parseDateValue(end);
    if (!to || day > startOfDay(to)) return false;
  }

  return true;
}

export function normalizeTaskStatus(statusRaw) {
  const status = String(statusRaw || "").trim().toLowerCase();

  if (status === "completed" || status === "done") return "Completed";
  if (status === "in progress" || status === "started") return "In Progress";
  if (status === "incomplete") return "Incomplete";
  if (status === "overdue") return "Overdue";
  if (status === "declined" || status === "cancelled" || status === "canceled") return "Declined";
  if (status === "not started" || status === "pending" || status === "") return "Not Started";

  return statusRaw ? String(statusRaw) : "Other";
}

export function isTaskClosed(task) {
  return normalizeTaskStatus(task?.status) === "Completed";
}

export function safeFilenamePart(value) {
  return String(value || "report")
    .replace(/[/\\?%*:|"<>]/g, "-")
    .replace(/\s+/g, "-")
    .slice(0, 72);
}

export function csvEscape(value) {
  const normalized = String(value ?? "");
  if (/[",\n]/.test(normalized)) {
    return `"${normalized.replace(/"/g, "\"\"")}"`;
  }
  return normalized;
}

export function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportRowsToCsv(filename, columnDefs, rows) {
  const header = columnDefs.map((c) => csvEscape(c.header)).join(",");
  const body = rows
    .map((row) => columnDefs.map((c) => csvEscape(row[c.key])).join(","))
    .join("\n");
  const csv = `${header}\n${body}`;
  downloadBlob(filename, new Blob([csv], { type: "text/csv;charset=utf-8;" }));
}

export function exportRowsToExcel(filename, columnDefs, rows) {
  const workbook = XLSX.utils.book_new();
  let worksheet;
  if (!rows.length) {
    worksheet = XLSX.utils.aoa_to_sheet([columnDefs.map((c) => c.header)]);
  } else {
    const sheetData = rows.map((row) =>
      Object.fromEntries(columnDefs.map((c) => [c.header, row[c.key] ?? ""]))
    );
    worksheet = XLSX.utils.json_to_sheet(sheetData);
  }
  XLSX.utils.book_append_sheet(workbook, worksheet, "Report");
  XLSX.writeFile(workbook, filename);
}

export function exportRowsToPdf(filename, title, columnDefs, rows) {
  const doc = new jsPDF({
    orientation: columnDefs.length > 5 ? "landscape" : "portrait",
    unit: "pt",
    format: "a4",
  });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 40;
  const keys = columnDefs.map((c) => c.key);
  const headers = columnDefs.map((c) => c.header);
  const colCount = Math.max(headers.length, 1);
  const usable = pageWidth - margin * 2;
  const colW = usable / colCount;
  const lineHeight = 13;
  const cellPad = 4;

  let y = margin;
  doc.setFontSize(12);
  doc.setFont("helvetica", "bold");
  doc.text(String(title).slice(0, 120), margin, y);
  y += lineHeight * 1.6;

  doc.setFontSize(8);
  doc.setFont("helvetica", "bold");
  headers.forEach((h, i) => {
    doc.text(String(h).slice(0, 28), margin + i * colW + cellPad, y);
  });
  y += lineHeight;

  doc.setFont("helvetica", "normal");
  rows.forEach((row) => {
    if (y > pageHeight - margin) {
      doc.addPage();
      y = margin;
    }
    keys.forEach((k, i) => {
      const text = String(row[k] ?? "").slice(0, 36);
      doc.text(text, margin + i * colW + cellPad, y);
    });
    y += lineHeight;
  });

  doc.save(filename);
}
