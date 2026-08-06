import { api } from "../services/api";

// Appointment attachments are stored as backend-relative paths. These helpers
// turn those paths into URLs the browser can open: either straight at the
// backend, or through appointment_file.php when a disposition/filename matters.

export const WORD_EXT = new Set(["doc", "docx"]);
export const EXCEL_EXT = new Set(["xls", "xlsx", "csv"]);
export const PDF_EXT = new Set(["pdf"]);
export const IMAGE_EXT = new Set(["jpg", "jpeg", "png", "gif", "webp"]);

export function fileExtension(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const cleaned = raw.split("?")[0].split("#")[0];
  const idx = cleaned.lastIndexOf(".");
  if (idx < 0) return "";
  return cleaned.slice(idx + 1).toLowerCase();
}

export function toBackendFileUrl(path) {
  const raw = String(path || "").trim();
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw;

  const normalized = raw.replace(/^\/+/, "");
  const base = String(api?.defaults?.baseURL || "").replace(/\/+$/, "");
  if (!base) return normalized;

  if (/^backend\//i.test(normalized)) {
    const appBase = base.replace(/\/backend\/api$/i, "");
    return `${appBase}/${normalized}`;
  }

  const backendBase = base.replace(/\/api$/i, "");
  return `${backendBase}/${normalized}`;
}

export function toAppointmentFileUrl(path, options = {}) {
  const raw = String(path || "").trim();
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw;

  const disposition =
    String(options?.disposition || "").trim().toLowerCase() === "attachment"
      ? "attachment"
      : "inline";
  const filename = String(options?.filename || "").trim();
  const base = String(api?.defaults?.baseURL || "").replace(/\/+$/, "");
  if (!base) return toBackendFileUrl(raw);

  const params = new URLSearchParams();
  params.set("path", raw);
  params.set("disposition", disposition);
  if (filename) params.set("name", filename);
  return `${base}/appointment_file.php?${params.toString()}`;
}

// Office documents open in the desktop app via the ms-word/ms-excel handlers;
// PDFs and everything else open in the browser.
export function toOpenFileUrl(path, filename) {
  const inlineUrl = toAppointmentFileUrl(path, {
    disposition: "inline",
    filename,
  });
  const ext = fileExtension(filename || path);
  const isWord = WORD_EXT.has(ext);
  const isExcel = EXCEL_EXT.has(ext);
  const isPdf = PDF_EXT.has(ext);

  if (!isWord && !isExcel && !isPdf) {
    return inlineUrl;
  }

  const directUrl = toBackendFileUrl(path);
  const targetUrl = directUrl || inlineUrl;
  const protocol = isWord ? "ms-word" : "ms-excel";

  if (isPdf) {
    return targetUrl;
  }

  try {
    const parsed = new URL(targetUrl, window.location.origin);
    const httpProtocol = String(parsed.protocol || "").toLowerCase();
    if (httpProtocol === "http:" || httpProtocol === "https:") {
      return `${protocol}:ofe|u|${encodeURI(parsed.href)}`;
    }
  } catch (_) {
    return `${protocol}:ofe|u|${encodeURI(targetUrl)}`;
  }

  return inlineUrl;
}
