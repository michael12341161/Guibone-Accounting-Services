import React, { useEffect, useMemo, useState } from "react";
import Swal from "sweetalert2";
import { AUTO_REFRESH_INTERVAL_MS } from "../../components/auto/autoRefreshConfig";
import { api } from "../../services/api";
import { Button, IconButton } from "../../components/UI/buttons";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/UI/card";
import { DataTable } from "../../components/UI/table";
import { Modal } from "../../components/UI/modal";
import { useModulePermissions } from "../../context/ModulePermissionsContext";
import { useAuth } from "../../hooks/useAuth";
import { hasFeatureActionAccess } from "../../utils/module_permissions";
import { requestModuleAccess } from "../../services/api";
import { showErrorToast, showSuccessToast, useErrorToastState } from "../../utils/feedback";
import { formatDocumentTypeLabel, normalizeDocumentKey } from "../../utils/document_management";

const PAGE_SIZE = 10;
const WORD_EXT = new Set(["doc", "docx"]);
const EXCEL_EXT = new Set(["xls", "xlsx", "csv"]);
const PDF_EXT = new Set(["pdf"]);
const IMAGE_EXT = new Set(["jpg", "jpeg", "png", "gif", "webp"]);

function fileExtension(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const cleaned = raw.split("?")[0].split("#")[0];
  const idx = cleaned.lastIndexOf(".");
  if (idx < 0) return "";
  return cleaned.slice(idx + 1).toLowerCase();
}

function toBackendFileUrl(path) {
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

function toAppointmentFileUrl(path, options = {}) {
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

function toOpenFileUrl(path, filename) {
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

function isImageAttachment(path, filename) {
  const ext = fileExtension(filename || path);
  return IMAGE_EXT.has(ext);
}

function collectAttachmentEntries(row, description) {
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

function resolveRowAttachments(row) {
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

function readMetaLines(text, key) {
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

function extractProcessingDocuments(row, description) {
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

function normalizeStatusLabel(status) {
  const raw = String(status || "").trim();
  if (!raw) return "Pending";
  const value = raw.toLowerCase();
  if (value === "active") return "Approved";
  if (value === "reschedule" || value === "rescheduled") return "Reschedule";
  if (["declined", "reject", "rejected", "cancelled", "canceled"].includes(value)) return "Rejected";
  return raw;
}

function normalizeAppointmentDecisionStatus(status) {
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

// A rescheduled request already carries its new date/time but is still awaiting
// a final decision, so it stays actionable alongside pending requests.
function canActOnAppointmentStatus(status) {
  const value = normalizeAppointmentDecisionStatus(status);
  return value === "pending" || value === "reschedule";
}

function getAppointmentDecisionStatusSortRank(status) {
  const value = normalizeAppointmentDecisionStatus(status);
  if (value === "pending") return 0;
  if (value === "approved") return 2;
  return 1;
}

function getAppointmentRequestSortRank(status, paymentStatus) {
  const decisionRank = getAppointmentDecisionStatusSortRank(status);
  const paymentKey = normalizePaymentStatusKey(paymentStatus);

  if (decisionRank === 0 && ["pending", "due_today", "last_day_extension", "penalty"].includes(paymentKey)) {
    return -1;
  }

  return decisionRank;
}

function statusPillClass(status) {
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

function normalizePaymentStatusLabel(status, hasPayment = false) {
  const raw = String(status || "").trim();
  if (!raw) {
    return hasPayment ? "Pending" : "Pending";
  }
  return raw;
}

function normalizePaymentStatusKey(status) {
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

function paymentStatusPillClass(status) {
  const value = normalizePaymentStatusKey(status);
  if (value === "paid") {
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  if (value === "processing") {
    return "bg-sky-50 text-sky-700 border-sky-200";
  }
  if (value === "due_today") {
    return "bg-orange-50 text-orange-700 border-orange-200";
  }
  if (value === "last_day_extension") {
    return "bg-yellow-50 text-yellow-700 border-yellow-200";
  }
  if (value === "penalty" || value === "reject" || value === "rejected" || value === "declined") {
    return "bg-rose-50 text-rose-700 border-rose-200";
  }
  return "bg-amber-50 text-amber-700 border-amber-200";
}

const APPOINTMENT_PAYMENT_STATUS_OPTIONS = [
  { value: "pending", label: "Pending" },
  { value: "due_today", label: "Due Today" },
  { value: "last_day_extension", label: "Last Day Extension" },
  { value: "penalty", label: "Penalty" },
  { value: "processing", label: "Processing" },
  { value: "paid", label: "Paid" },
  { value: "reject", label: "Reject" },
];

const APPOINTMENT_STATUS_FILTER_OPTIONS = [
  { value: "all", label: "All Status" },
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "declined", label: "Rejected" },
  { value: "reschedule", label: "Reschedule" },
  { value: "completed", label: "Completed" },
];

const APPOINTMENT_PAYMENT_FILTER_OPTIONS = [
  { value: "all", label: "All Payment Status" },
  ...APPOINTMENT_PAYMENT_STATUS_OPTIONS,
];

function formatPaymentDueDate(value) {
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

function formatAppointmentTime(value) {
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

function formatRescheduleDateTime(dateValue, timeValue) {
  const dateLabel = formatPaymentDueDate(dateValue);
  if (!dateLabel) return "";
  const timeLabel = formatAppointmentTime(timeValue);
  return timeLabel ? `${dateLabel} and ${timeLabel}` : dateLabel;
}

function formatActionBy(row) {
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

function createInitialEditForm() {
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

export default function AdminAppointmentManagement() {
  const { user } = useAuth();
  const { permissions } = useModulePermissions();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useErrorToastState("");
  const [rows, setRows] = useState([]);
  const [updatingId, setUpdatingId] = useState(null);
  const [declineOpen, setDeclineOpen] = useState(false);
  const [declineId, setDeclineId] = useState(null);
  const [declineReason, setDeclineReason] = useState("");
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [rescheduleTime, setRescheduleTime] = useState("");
  const [showRescheduleFields, setShowRescheduleFields] = useState(false);
  const [decisionAction, setDecisionAction] = useState("");
  const [decisionError, setDecisionError] = useErrorToastState("");
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState(createInitialEditForm);
  const [editError, setEditError] = useErrorToastState("");
  const [documentModalOpen, setDocumentModalOpen] = useState(false);
  const [activeDocumentRow, setActiveDocumentRow] = useState(null);
  const [activeNotesRow, setActiveNotesRow] = useState(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [paymentStatusFilter, setPaymentStatusFilter] = useState("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [requestingAccess, setRequestingAccess] = useState(false);

  const canApproveAppointments = hasFeatureActionAccess(user, "appointments", "approve", permissions);
  const canDeclineAppointments = hasFeatureActionAccess(user, "appointments", "decline", permissions);
  const canViewAppointmentFiles = hasFeatureActionAccess(user, "appointments", "view-files", permissions);
  const canManageAppointments = canApproveAppointments || canDeclineAppointments;

  const promptAppointmentAccess = async () => {
    if (requestingAccess) {
      return;
    }

    setRequestingAccess(true);
    try {
      const result = await Swal.fire({
        icon: "question",
        title: "Request access?",
        text: "This action is disabled for your role. Do you want to request access to Appointments?",
        showCancelButton: true,
        confirmButtonText: "Request Access",
        cancelButtonText: "Cancel",
        confirmButtonColor: "#2563eb",
        cancelButtonColor: "#64748b",
        reverseButtons: true,
      });

      if (!result.isConfirmed) {
        return;
      }

      const response = await requestModuleAccess("appointments", "Appointments");
      if (response?.data?.success === false) {
        throw new Error(response?.data?.message || "Unable to send access request.");
      }

      showSuccessToast({
        title: response?.data?.message || "Access request sent to Admin.",
        duration: 2200,
      });
    } catch (requestError) {
      showErrorToast({
        title: requestError?.response?.data?.message || "Unable to send access request.",
        duration: 2400,
      });
    } finally {
      setRequestingAccess(false);
    }
  };

  const refresh = async ({ silent } = { silent: false }) => {
    try {
      if (!silent) setLoading(true);
      setError("");

      const [res, clientsRes] = await Promise.all([
        api.get("/appointment_list.php"),
        api.get("/client_list.php").catch(() => null),
      ]);

      const list = res?.data?.appointments || res?.data?.rows || res?.data || [];
      const clientRows = clientsRes?.data?.clients || clientsRes?.data || [];
      const clientArr = Array.isArray(clientRows) ? clientRows : [];

      const clientMap = new Map(
        clientArr
          .map((client) => {
            const id = client.Client_ID ?? client.client_id ?? client.id;
            const name =
              client.full_name ||
              client.Full_name ||
              client.name ||
              client.Name ||
              [client.First_name || client.first_name, client.Middle_name || client.middle_name, client.Last_name || client.last_name]
                .filter(Boolean)
                .join(" ")
                .trim();
            return [id != null ? String(id) : null, name || null];
          })
          .filter(([id, name]) => id && name)
      );

      const withClientNames = (Array.isArray(list) ? list : []).map((row) => {
        const cid = row.Client_ID ?? row.client_id ?? row.clientId;
        const existingName = row.client_name || row.client || row.Client_name || row.Client_Name;
        if (existingName) return row;
        if (cid != null) {
          const mapped = clientMap.get(String(cid));
          if (mapped) return { ...row, client_name: mapped };
        }
        return row;
      });

      setRows(withClientNames);
    } catch (e) {
      setError(
        e?.response?.data?.message ||
          "Appointment list endpoint is not available yet (appointment_list.php)."
      );
      setRows([]);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    let mounted = true;

    (async () => {
      await refresh({ silent: false });
    })();

    const intv = window.setInterval(() => {
      if (mounted) refresh({ silent: true });
    }, AUTO_REFRESH_INTERVAL_MS);

    return () => {
      mounted = false;
      window.clearInterval(intv);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onUpdateStatus = async (id, status, reason) => {
    const normalizedStatus = String(status || "").trim().toLowerCase();

    try {
      setUpdatingId(id);
      setError("");

      setRows((prev) =>
        (prev || []).map((row) => {
          const rid = row.id || row.appointment_id || row.Appointment_ID;
          if (String(rid) !== String(id)) return row;
          return {
            ...row,
            status,
            Status: status,
            decline_reason: reason ?? row.decline_reason,
          };
        })
      );

      const res = await api.post("/appointment_update_status.php", {
        appointment_id: id,
        status,
        reason: reason || undefined,
      });

      if (!res?.data?.success) {
        throw new Error(res?.data?.message || "Update failed");
      }

      await refresh({ silent: true });
      showSuccessToast(
        res?.data?.message ||
          (normalizedStatus === "approved"
            ? "Appointment approved successfully."
            : "Appointment rejected successfully.")
      );
    } catch (e) {
      await refresh({ silent: true });
      showErrorToast(e?.response?.data?.message || e?.message || "Failed to update appointment.");
    } finally {
      setUpdatingId(null);
    }
  };

  const normalized = useMemo(() => {
    return (rows || [])
      .map((row) => {
        const id = row.id || row.appointment_id || row.Appointment_ID;
        const clientId = row.Client_ID ?? row.client_id ?? row.clientId;
        const client = row.client_name || row.client || row.Client_name || row.Client_Name || "(Unknown client)";
        const date = row.date || row.appointment_date || row.Date || "";

        const desc = String(row.Description ?? row.description ?? "");

        const serviceMatch = desc.match(/^\s*\[Service\]\s*([^\r\n]*)\s*$/im);
        const service =
          row.service ||
          row.service_name ||
          row.Services ||
          row.Name ||
          (serviceMatch ? String(serviceMatch[1]).trim() : "(N/A)");

        const timeMatch = desc.match(/^\s*\[Time\]\s*([0-9]{1,2}:[0-9]{2})\s*$/im);
        const time = row.time || row.appointment_time || row.Time || (timeMatch ? timeMatch[1] : "");

        const notesMatch = desc.match(/^\s*\[Notes\]\s*([^\r\n]*)\s*$/im);
        const notes = row.notes || row.purpose || row.Notes || (notesMatch ? String(notesMatch[1]).trim() : "");

        const meetingMatch = desc.match(/^\s*\[Appointment_Type\]\s*(Online|Onsite)\s*$/im);
        const meetingType = row.meeting_type || row.meetingType || row.Appointment_Type || (meetingMatch ? meetingMatch[1] : "");
        const attachments = collectAttachmentEntries(row, desc);
        const processingDocuments = extractProcessingDocuments(row, desc);
        const latestAttachment = attachments.length
          ? attachments[attachments.length - 1]
          : { path: "", filename: "" };

        const status = row.status || row.Status_name || row.Status || "Pending";
        const rescheduleDate = row.reschedule_date || row.Reschedule_Date || "";
        const rescheduleTime = row.reschedule_time || row.Reschedule_Time || "";
        const paymentExists = Boolean(
          row.payment_exists ?? row.payment?.exists ?? row.payment_status_name ?? row.payment_status
        );
        const paymentStatus = normalizePaymentStatusLabel(
          row.payment_status_name || row.payment_status || row.payment?.status_name,
          paymentExists
        );
        return {
          id,
          clientId,
          client,
          service,
          paymentId: row.payment?.id ?? row.payment_id ?? null,
          meetingType,
          date,
          time,
          notes,
          status,
          rescheduleDate,
          rescheduleTime,
          paymentStatus,
          paymentExists,
          paymentDueDate: row.payment_due_date || row.payment?.due_date || "",
          paymentExtensionUntil: row.payment_extension_until || row.payment?.extension_until || "",
          actionBy:
            row.action_by_name ||
            row.action_by_username ||
            (Number(row.action_by ?? row.Action_by ?? 0) > 0 ? `User #${row.action_by ?? row.Action_by}` : ""),
          attachmentPath: String(latestAttachment.path || "").trim(),
          attachmentFilename: String(latestAttachment.filename || "").trim(),
          attachments,
          processingDocuments,
        };
      })
      .map((row, index) => ({ row, index }))
      .sort((left, right) => {
        const rankDiff =
          getAppointmentRequestSortRank(left.row.status, left.row.paymentStatus) -
          getAppointmentRequestSortRank(right.row.status, right.row.paymentStatus);
        if (rankDiff !== 0) return rankDiff;
        return left.index - right.index;
      })
      .map(({ row }) => row);
  }, [rows]);

  const filtered = useMemo(() => {
    const q = (search || "").trim().toLowerCase();
    return normalized.filter((row) => {
      const matchesStatus =
        statusFilter === "all" ||
        normalizeAppointmentDecisionStatus(row.status) === statusFilter;
      const matchesPaymentStatus =
        paymentStatusFilter === "all" ||
        normalizePaymentStatusKey(row.paymentStatus) === paymentStatusFilter;

      if (!matchesStatus || !matchesPaymentStatus) {
        return false;
      }

      if (!q) {
        return true;
      }

      return (
        String(row.client || "").toLowerCase().includes(q) ||
        String(row.service || "").toLowerCase().includes(q) ||
        String(row.meetingType || "").toLowerCase().includes(q) ||
        String(row.date || "").toLowerCase().includes(q) ||
        String(row.time || "").toLowerCase().includes(q) ||
        String(row.notes || "").toLowerCase().includes(q) ||
        String((row.processingDocuments || []).join(" ")).toLowerCase().includes(q) ||
        String(row.status || "").toLowerCase().includes(q) ||
        String(row.rescheduleDate || "").toLowerCase().includes(q) ||
        String(row.rescheduleTime || "").toLowerCase().includes(q) ||
        String(row.paymentStatus || "").toLowerCase().includes(q)
      );
    });
  }, [normalized, paymentStatusFilter, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil((filtered?.length || 0) / PAGE_SIZE));

  useEffect(() => {
    setCurrentPage(1);
  }, [paymentStatusFilter, search, statusFilter]);

  useEffect(() => {
    setCurrentPage((page) => Math.min(Math.max(1, page), totalPages));
  }, [totalPages]);

  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const pagedRows = (filtered || []).slice(startIndex, startIndex + PAGE_SIZE);
  const canPrev = currentPage > 1;
  const canNext = currentPage < totalPages;

  const tableRows = useMemo(
    () =>
      pagedRows.map((row) => ({
        id: row.id,
        client: row.client,
        service: row.service,
        paymentId: row.paymentId,
        type: row.meetingType || "-",
        date: row.date || "-",
        time: row.time || "-",
        notes: row.notes || "-",
        status: normalizeStatusLabel(row.status),
        statusRaw: row.status,
        rescheduleDate: row.rescheduleDate || "",
        rescheduleTime: row.rescheduleTime || "",
        paymentStatus: row.paymentStatus,
        paymentExists: row.paymentExists,
        paymentDueDate: row.paymentDueDate || "",
        paymentExtensionUntil: row.paymentExtensionUntil || "",
        actionBy: row.actionBy || "",
        attachmentPath: row.attachmentPath || "",
        attachmentFilename: row.attachmentFilename || "",
        attachments: Array.isArray(row.attachments) ? row.attachments : [],
        processingDocuments: Array.isArray(row.processingDocuments)
          ? row.processingDocuments
          : [],
      })),
    [pagedRows]
  );

  const openDocumentCard = (row) => {
    setActiveDocumentRow(row);
    setDocumentModalOpen(true);
  };

  const closeDocumentCard = () => {
    setDocumentModalOpen(false);
    setActiveDocumentRow(null);
  };

  const openNotesCard = (row) => {
    setActiveNotesRow(row);
  };

  const closeNotesCard = () => {
    setActiveNotesRow(null);
  };

  const openDecisionModal = (row) => {
    setDeclineId(row?.id ?? null);
    setDeclineReason("");
    setRescheduleDate(row?.date === "-" ? "" : String(row?.date || ""));
    setRescheduleTime(row?.time === "-" ? "" : String(row?.time || "").slice(0, 5));
    setShowRescheduleFields(false);
    setDecisionError("");
    setDeclineOpen(true);
  };

  const openEditModal = (row) => {
    const paymentId = Number(row?.paymentId || 0);
    setEditForm({
      id: String(row?.id || ""),
      client: String(row?.client || ""),
      service: String(row?.service || ""),
      paymentId: paymentId > 0 ? String(paymentId) : "",
      paymentStatus: normalizePaymentStatusKey(row?.paymentStatus),
      hasPaymentRecord: paymentId > 0,
      meetingType: row?.type === "-" ? "" : String(row?.type || ""),
      date: row?.date === "-" ? "" : String(row?.date || ""),
      time: row?.time === "-" ? "" : String(row?.time || ""),
      notes: row?.notes === "-" ? "" : String(row?.notes || ""),
    });
    setEditError("");
    setEditOpen(true);
  };

  const closeEditModal = () => {
    if (String(updatingId || "") === String(editForm.id || "")) {
      return;
    }

    setEditOpen(false);
    setEditForm(createInitialEditForm());
    setEditError("");
  };

  const handleApproveAppointment = async (row) => {
    const disabled = updatingId === row.id;
    const statusLower = normalizeAppointmentDecisionStatus(row.statusRaw || row.status);
    const isReschedule = statusLower === "reschedule";
    const approveDisabled = disabled || !canActOnAppointmentStatus(statusLower);

    if (approveDisabled) {
      return;
    }

    if (!canApproveAppointments) {
      await promptAppointmentAccess();
      return;
    }

    const result = await Swal.fire({
      icon: "question",
      title: isReschedule ? "Approve rescheduled appointment?" : "Approve appointment?",
      text: isReschedule
        ? `Approve the rescheduled ${row.service} appointment for ${row.client}?`
        : `Approve ${row.client}'s appointment for ${row.service}?`,
      showCancelButton: true,
      confirmButtonText: "Approve",
      cancelButtonText: "Cancel",
      confirmButtonColor: "#16a34a",
      cancelButtonColor: "#64748b",
      reverseButtons: true,
    });

    if (!result.isConfirmed) {
      return;
    }

    await onUpdateStatus(row.id, "Approved");
  };

  const handleEditSubmit = async (event) => {
    event.preventDefault();

    const appointmentId = Number(editForm.id || 0);
    const paymentId = Number(editForm.paymentId || 0);
    const date = String(editForm.date || "").trim();
    const time = String(editForm.time || "").trim();
    const meetingType = String(editForm.meetingType || "").trim();
    const notes = String(editForm.notes || "").trim();
    const paymentStatus = normalizePaymentStatusKey(editForm.paymentStatus);

    if (appointmentId <= 0) {
      setEditError("Appointment could not be resolved.");
      return;
    }
    if (!date || !time) {
      setEditError("Date and time are required.");
      return;
    }

    try {
      setUpdatingId(appointmentId);
      setEditError("");

      const response = await api.post("/appointment_update.php", {
        appointment_id: appointmentId,
        date,
        time,
        meeting_type: meetingType || null,
        notes,
        ...(paymentId > 0 ? { payment_status: paymentStatus } : {}),
      });

      await refresh({ silent: true });
      showSuccessToast(response?.data?.message || "Appointment updated successfully.");
      setEditOpen(false);
      setEditForm(createInitialEditForm());
    } catch (requestError) {
      setEditError(
        requestError?.response?.data?.message ||
          requestError?.message ||
          "Unable to update the appointment."
      );
    } finally {
      setUpdatingId(null);
    }
  };

  const activeProcessingDocuments = useMemo(() => {
    if (!activeDocumentRow) return [];
    return Array.isArray(activeDocumentRow.processingDocuments)
      ? activeDocumentRow.processingDocuments
      : [];
  }, [activeDocumentRow]);

  const handleRescheduleAppointment = async () => {
    const appointmentId = Number(declineId || 0);
    const date = String(rescheduleDate || "").trim();
    const time = String(rescheduleTime || "").trim().slice(0, 5);
    const reason = String(declineReason || "").trim();
    const target = normalized.find((row) => String(row.id) === String(declineId)) || null;
    const currentDate = target?.date ? String(target.date).slice(0, 10) : "";
    const currentTime = target?.time ? String(target.time).slice(0, 5) : "";

    if (appointmentId <= 0) {
      setDecisionError("Appointment could not be resolved.");
      return;
    }
    if (!date || !time) {
      setDecisionError("New date and time are required for rescheduling.");
      return;
    }
    if (date === currentDate && time === currentTime) {
      setDecisionError("Choose a new date or time before rescheduling.");
      return;
    }

    try {
      setDecisionAction("reschedule");
      setUpdatingId(appointmentId);
      setDecisionError("");

      const response = await api.post("/appointment_reschedule.php", {
        appointment_id: appointmentId,
        date,
        time,
        reason: reason || undefined,
      });

      await refresh({ silent: true });
      showSuccessToast(response?.data?.message || "Appointment rescheduled successfully.");
      closeDeclineModal();
    } catch (requestError) {
      setDecisionError(
        requestError?.response?.data?.message ||
          requestError?.message ||
          "Unable to reschedule the appointment."
      );
    } finally {
      setUpdatingId(null);
      setDecisionAction("");
    }
  };

  const activeDocumentAttachments = useMemo(() => {
    return resolveRowAttachments(activeDocumentRow);
  }, [activeDocumentRow]);

  const declineTargetRow = useMemo(
    () => normalized.find((row) => String(row.id) === String(declineId)) || null,
    [declineId, normalized]
  );
  const canSubmitDecline =
    Boolean(declineId) && canActOnAppointmentStatus(declineTargetRow?.status);
  const canSubmitReschedule = canSubmitDecline && showRescheduleFields && Boolean(rescheduleDate && rescheduleTime);
  const decisionTargetIsSaving = Boolean(declineId) && String(updatingId || "") === String(declineId || "");
  const isRescheduleSaving = decisionTargetIsSaving && decisionAction === "reschedule";

  const columns = [
    { key: "client", header: "Client", width: "17%" },
    { key: "service", header: "Service", width: "16%" },
    { key: "type", header: "Type", width: "11%" },
    {
      key: "date",
      header: "Date",
      width: "11%",
      render: (value) => <span>{formatPaymentDueDate(value) || "-"}</span>,
    },
    {
      key: "time",
      header: "Time",
      width: "9%",
      render: (value) => <span>{formatAppointmentTime(value) || "-"}</span>,
    },
    {
      key: "notes",
      header: "Notes",
      width: "18%",
      render: (value, row) => {
        const text = String(value || "").trim();
        if (!text || text === "-") {
          return <span className="text-slate-400">-</span>;
        }

        return (
          <button
            type="button"
            onClick={() => openNotesCard(row)}
            title="View full notes"
            className="w-full rounded text-left text-indigo-700 underline decoration-dotted underline-offset-2 hover:text-indigo-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <span className="line-clamp-2 whitespace-pre-line">{text}</span>
          </button>
        );
      },
    },
    {
      key: "status",
      header: "Status",
      width: "9%",
      render: (value, row) => {
        const statusKey = normalizeAppointmentDecisionStatus(row.statusRaw || value);
        const rescheduleLabel = statusKey === "reschedule"
          ? formatRescheduleDateTime(row.rescheduleDate, row.rescheduleTime)
          : "";

        return (
          <div className="flex flex-col gap-1">
            <span className={`inline-flex w-fit rounded-full border px-2 py-0.5 text-xs font-medium ${statusPillClass(value)}`}>
              {value}
            </span>
            {rescheduleLabel ? (
              <span className="text-[11px] text-slate-500">{rescheduleLabel}</span>
            ) : null}
          </div>
        );
      },
    },
    {
      key: "paymentStatus",
      header: "Payment Status",
      width: "11%",
      render: (value, row) => {
        const dueLabel = formatPaymentDueDate(row.paymentDueDate);
        const extensionLabel = formatPaymentDueDate(row.paymentExtensionUntil);
        const title = dueLabel
          ? `Payment due: ${dueLabel}${extensionLabel ? ` | Extension until: ${extensionLabel}` : ""}`
          : row.paymentExists
            ? "Client payment submission status"
            : "No submitted receipt yet";

        return (
          <div className="flex flex-col gap-1">
            <span
              className={`inline-flex w-fit rounded-full border px-2 py-0.5 text-xs font-medium ${paymentStatusPillClass(
                value
              )}`}
              title={title}
            >
              {value || "Pending"}
            </span>
            {dueLabel ? (
              <span className="text-[11px] text-slate-400">Due {dueLabel}</span>
            ) : null}
          </div>
        );
      },
    },
    {
      key: "actionBy",
      header: "Action By",
      width: "10%",
      render: (_, row) => <span className="break-words text-xs text-slate-700">{formatActionBy(row)}</span>,
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      width: "15%",
      render: (_, row) => {
        const statusLower = normalizeAppointmentDecisionStatus(row.statusRaw || row.status);
        const disabled = updatingId === row.id;
        const canAct = canActOnAppointmentStatus(statusLower);
        const approveDisabled = disabled || !canAct;
        const declineDisabled = disabled || !canAct;
        const editDisabled = disabled || !canAct;
        return (
          <div className="flex items-center justify-end gap-1">
            <IconButton
              size="sm"
              variant="success"
              aria-label={`Approve ${row.client}`}
              title={
                !canAct
                  ? "Only pending or rescheduled requests can be approved"
                  : !canApproveAppointments
                    ? "Request access"
                    : statusLower === "reschedule"
                      ? "Approve Reschedule"
                      : "Approve"
              }
              disabled={approveDisabled}
              aria-disabled={approveDisabled || !canApproveAppointments}
              className={!canApproveAppointments ? "cursor-not-allowed opacity-60" : ""}
              onClick={() => {
                void handleApproveAppointment(row);
              }}
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor">
                <path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z" />
              </svg>
            </IconButton>

            <Button
              type="button"
              size="sm"
              variant="secondary"
              title={!canViewAppointmentFiles ? "Request access" : "View Docs"}
              disabled={disabled}
              aria-disabled={disabled || !canViewAppointmentFiles}
              className={!canViewAppointmentFiles ? "cursor-not-allowed opacity-60" : ""}
              onClick={() => {
                if (disabled) return;
                if (!canViewAppointmentFiles) {
                  void promptAppointmentAccess();
                  return;
                }
                openDocumentCard(row);
              }}
            >
              View Docs
            </Button>

            <IconButton
              size="sm"
              variant="secondary"
              aria-label={`Reject or reschedule ${row.client}`}
              title={
                !canDeclineAppointments
                  ? "Request access"
                  : canAct
                    ? "Reject or Reschedule"
                    : "Only pending or rescheduled requests can be updated"
              }
              disabled={declineDisabled}
              aria-disabled={declineDisabled || !canDeclineAppointments}
              className={!canDeclineAppointments ? "cursor-not-allowed opacity-60" : ""}
              onClick={() => {
                if (declineDisabled) return;
                if (!canDeclineAppointments) {
                  void promptAppointmentAccess();
                  return;
                }
                openDecisionModal(row);
              }}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-3.5 w-3.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M8 2v4M16 2v4M3 10h18" />
                <path d="M21 12V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7" />
                <path d="m16 16 5 5M21 16l-5 5" />
              </svg>
            </IconButton>

            <IconButton
              size="sm"
              variant="secondary"
              aria-label={`Edit ${row.client}`}
              title={
                !canAct
                  ? "Only pending or rescheduled requests can be edited"
                  : !canManageAppointments
                    ? "Request access"
                    : "Edit Appointment"
              }
              disabled={editDisabled}
              aria-disabled={editDisabled || !canManageAppointments}
              className={!canManageAppointments ? "cursor-not-allowed opacity-60" : ""}
              onClick={() => {
                if (editDisabled) return;
                if (!canManageAppointments) {
                  void promptAppointmentAccess();
                  return;
                }
                openEditModal(row);
              }}
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor">
                <path d="M16.862 3.487a2.25 2.25 0 1 1 3.182 3.182L8.12 18.594 4 20l1.406-4.12L16.862 3.487Z" />
                <path d="M14.5 5.85 18.15 9.5" />
              </svg>
            </IconButton>
          </div>
        );
      },
    },
  ];

  const closeDeclineModal = () => {
    setDeclineOpen(false);
    setDeclineId(null);
    setDeclineReason("");
    setRescheduleDate("");
    setRescheduleTime("");
    setShowRescheduleFields(false);
    setDecisionAction("");
    setDecisionError("");
  };

  return (
    <div className="space-y-4">
      <Card compact>
        <CardHeader>
          <CardTitle>Appointment Requests</CardTitle>
          <CardDescription>Review, approve, reject, reschedule, and update client appointments.</CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="flex flex-col gap-2 lg:flex-row lg:flex-wrap lg:items-center">
            <div className="relative w-full sm:w-80">
              <span className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-slate-400">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="11" cy="11" r="7" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
              </span>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search appointments..."
                className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs outline-none focus:ring-2 focus:ring-indigo-500/20 sm:w-40"
              aria-label="Filter by appointment status"
            >
              {APPOINTMENT_STATUS_FILTER_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>

            <select
              value={paymentStatusFilter}
              onChange={(event) => setPaymentStatusFilter(event.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs outline-none focus:ring-2 focus:ring-indigo-500/20 sm:w-48"
              aria-label="Filter by payment status"
            >
              {APPOINTMENT_PAYMENT_FILTER_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <DataTable
            columns={columns}
            rows={error ? [] : tableRows}
            keyField="id"
            loading={loading}
            compact
            striped={false}
            emptyMessage={error ? "Unable to load appointments." : "No appointment requests."}
            className="shadow-none"
          />

          {!loading && !error && (
            <div className="flex flex-col items-center justify-between gap-2 sm:flex-row">
              <div className="text-xs text-slate-600">
                Showing <span className="font-medium">{filtered.length === 0 ? 0 : startIndex + 1}</span>-
                <span className="font-medium">{Math.min(startIndex + PAGE_SIZE, filtered.length)}</span> of{" "}
                <span className="font-medium">{filtered.length}</span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    if (canPrev) setCurrentPage((p) => p - 1);
                  }}
                  disabled={!canPrev}
                >
                  Previous
                </Button>

                <div className="text-xs text-slate-600">
                  Page <span className="font-medium">{currentPage}</span> of <span className="font-medium">{totalPages}</span>
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    if (canNext) setCurrentPage((p) => p + 1);
                  }}
                  disabled={!canNext}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Modal
        open={declineOpen}
        onClose={closeDeclineModal}
        title="Reject or Reschedule Appointment"
        size="md"
        closeOnOverlayClick={!decisionTargetIsSaving}
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={closeDeclineModal}
              disabled={decisionTargetIsSaving}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="success"
              disabled={
                decisionTargetIsSaving ||
                (!showRescheduleFields ? !canSubmitDecline : !canSubmitReschedule)
              }
              onClick={() => {
                if (!showRescheduleFields) {
                  setShowRescheduleFields(true);
                  setDecisionError("");
                  return;
                }
                void handleRescheduleAppointment();
              }}
            >
              {isRescheduleSaving
                ? "Saving..."
                : showRescheduleFields
                  ? "Save Reschedule"
                  : "Reschedule"}
            </Button>
            <Button
              type="button"
              variant="danger"
              disabled={!canSubmitDecline || decisionTargetIsSaving}
              onClick={async () => {
                const id = declineId;
                const reason = declineReason;
                closeDeclineModal();
                await onUpdateStatus(id, "Rejected", reason);
              }}
            >
              Reject
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {decisionError ? (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {decisionError}
            </div>
          ) : null}
          {!canSubmitDecline && declineId ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-700">
              This appointment has already been processed and can no longer be rejected or rescheduled.
            </div>
          ) : null}

          {showRescheduleFields ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">New Date</label>
                <input
                  type="date"
                  value={rescheduleDate}
                  onChange={(event) => {
                    setRescheduleDate(event.target.value);
                    if (decisionError) setDecisionError("");
                  }}
                  disabled={!canSubmitDecline || decisionTargetIsSaving}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500/50 focus:ring-2 focus:ring-indigo-500/20 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">New Time</label>
                <input
                  type="time"
                  value={rescheduleTime}
                  onChange={(event) => {
                    setRescheduleTime(event.target.value);
                    if (decisionError) setDecisionError("");
                  }}
                  disabled={!canSubmitDecline || decisionTargetIsSaving}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500/50 focus:ring-2 focus:ring-indigo-500/20 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
                />
              </div>
            </div>
          ) : null}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Reason (optional)</label>
            <textarea
              rows={4}
              value={declineReason}
              onChange={(e) => {
                setDeclineReason(e.target.value);
                if (decisionError) setDecisionError("");
              }}
              disabled={!canSubmitDecline || decisionTargetIsSaving}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-rose-500/50 focus:ring-2 focus:ring-rose-500/30 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
              placeholder={
                canSubmitDecline
                  ? showRescheduleFields
                    ? "Enter reason for rejecting or rescheduling..."
                    : "Enter reason for rejecting..."
                  : "This appointment can no longer be changed."
              }
            />
          </div>
        </div>
      </Modal>

      <Modal
        open={editOpen}
        onClose={closeEditModal}
        title="Edit Appointment"
        description="Update the appointment details before approval."
        size="sm"
        closeOnOverlayClick={String(updatingId || "") !== String(editForm.id || "")}
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={closeEditModal}
              disabled={String(updatingId || "") === String(editForm.id || "")}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="admin-appointment-edit-form"
              disabled={String(updatingId || "") === String(editForm.id || "")}
            >
              {String(updatingId || "") === String(editForm.id || "") ? "Saving..." : "Save Changes"}
            </Button>
          </>
        }
      >
        <form id="admin-appointment-edit-form" onSubmit={handleEditSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <div className="text-[11px] uppercase tracking-wide text-slate-500">Client</div>
              <div className="mt-1 text-sm font-medium text-slate-800">{editForm.client || "-"}</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <div className="text-[11px] uppercase tracking-wide text-slate-500">Service</div>
              <div className="mt-1 text-sm font-medium text-slate-800">{editForm.service || "-"}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Meeting Type</label>
              <select
                value={editForm.meetingType}
                onChange={(event) => {
                  setEditForm((current) => ({ ...current, meetingType: event.target.value }));
                  if (editError) setEditError("");
                }}
                disabled={String(updatingId || "") === String(editForm.id || "")}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500/50 focus:ring-2 focus:ring-indigo-500/20 disabled:bg-slate-100"
              >
                <option value="">Select meeting type</option>
                <option value="Online">Online</option>
                <option value="Onsite">Onsite</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Payment Status</label>
              <select
                value={editForm.paymentStatus}
                onChange={(event) => {
                  setEditForm((current) => ({ ...current, paymentStatus: event.target.value }));
                  if (editError) setEditError("");
                }}
                disabled={
                  String(updatingId || "") === String(editForm.id || "") || !editForm.hasPaymentRecord
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500/50 focus:ring-2 focus:ring-indigo-500/20 disabled:bg-slate-100"
              >
                {APPOINTMENT_PAYMENT_STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              {!editForm.hasPaymentRecord ? (
                <p className="mt-1 text-xs text-slate-500">No payment record is available for this appointment yet.</p>
              ) : null}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Date</label>
              <input
                type="date"
                value={editForm.date}
                onChange={(event) => {
                  setEditForm((current) => ({ ...current, date: event.target.value }));
                  if (editError) setEditError("");
                }}
                disabled={String(updatingId || "") === String(editForm.id || "")}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500/50 focus:ring-2 focus:ring-indigo-500/20 disabled:bg-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Time</label>
              <input
                type="time"
                value={editForm.time}
                onChange={(event) => {
                  setEditForm((current) => ({ ...current, time: event.target.value }));
                  if (editError) setEditError("");
                }}
                disabled={String(updatingId || "") === String(editForm.id || "")}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500/50 focus:ring-2 focus:ring-indigo-500/20 disabled:bg-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Notes</label>
            <textarea
              rows={4}
              value={editForm.notes}
              onChange={(event) => {
                setEditForm((current) => ({ ...current, notes: event.target.value }));
                if (editError) setEditError("");
              }}
              disabled={String(updatingId || "") === String(editForm.id || "")}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500/50 focus:ring-2 focus:ring-indigo-500/20 disabled:bg-slate-100"
              placeholder="Update appointment notes"
            />
          </div>

        </form>
      </Modal>

      <Modal
        open={documentModalOpen}
        onClose={closeDocumentCard}
        title="Client Documents"
        description="Review the requested processing documents and uploaded files for this appointment."
        size="sm"
        footer={
          <>
            <Button type="button" variant="secondary" onClick={closeDocumentCard}>
              Close
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <div className="text-[11px] uppercase tracking-wide text-slate-500">Client</div>
            <div className="mt-1 text-sm font-medium text-slate-800">
              {activeDocumentRow?.client || "-"}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
            <div className="text-[11px] uppercase tracking-wide text-slate-500">Service</div>
            <div className="mt-1 text-sm font-medium text-slate-800">
              {activeDocumentRow?.service || "-"}
            </div>
          </div>

          {activeDocumentAttachments.length > 0 ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
              <div className="text-[11px] uppercase tracking-wide text-emerald-700">
                Uploaded Files ({activeDocumentAttachments.length})
              </div>
              <div className="mt-2 space-y-2">
                {activeDocumentAttachments.map((item, idx) => {
                  const filePath = String(item?.path || "").trim();
                  const fileName =
                    String(item?.filename || "").trim() ||
                    String(filePath).split("/").pop() ||
                    `Uploaded file ${idx + 1}`;
                  const openUrl = toOpenFileUrl(filePath, fileName);
                  const previewUrl = toAppointmentFileUrl(filePath, {
                    disposition: "inline",
                    filename: fileName,
                  });
                  const downloadUrl = toAppointmentFileUrl(filePath, {
                    disposition: "attachment",
                    filename: fileName,
                  });
                  const showImagePreview = isImageAttachment(filePath, fileName);

                  return (
                    <div
                      key={`${filePath}-${idx}`}
                      className="rounded-md border border-emerald-200/80 bg-white/80 px-3 py-2"
                    >
                      <div className="break-all text-sm font-medium text-emerald-800">
                        {fileName}
                      </div>
                      <div className="mt-1 flex items-center gap-3 text-xs">
                        <a
                          href={openUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-semibold text-indigo-700 underline"
                        >
                          Open file
                        </a>
                        <a
                          href={downloadUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-semibold text-slate-700 underline"
                        >
                          Download
                        </a>
                      </div>
                      {showImagePreview ? (
                        <a
                          href={openUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-2 block overflow-hidden rounded-md border border-emerald-200/70 bg-white"
                          title={`Preview ${fileName}`}
                        >
                          <img
                            src={previewUrl}
                            alt={fileName}
                            loading="lazy"
                            className="max-h-64 w-full object-contain"
                          />
                        </a>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {activeProcessingDocuments.length > 0 ? (
            <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-3">
              <div className="text-[11px] uppercase tracking-wide text-indigo-700">
                Requested Documents ({activeProcessingDocuments.length})
              </div>
              <div className="mt-2 space-y-2">
                {activeProcessingDocuments.map((item) => (
                  <div
                    key={item}
                    className="rounded-md border border-indigo-200/80 bg-white/90 px-3 py-2 text-sm font-medium text-slate-800"
                  >
                    {item}
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {activeDocumentAttachments.length === 0 && activeProcessingDocuments.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
              No uploaded files or processing documents were found for this appointment.
            </div>
          ) : null}
        </div>
      </Modal>

      <Modal
        open={Boolean(activeNotesRow)}
        onClose={closeNotesCard}
        title="Appointment Notes"
        description="Full notes and purpose submitted with this appointment."
        size="sm"
        footer={
          <Button type="button" variant="secondary" onClick={closeNotesCard}>
            Close
          </Button>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <div className="text-[11px] uppercase tracking-wide text-slate-500">Client</div>
              <div className="mt-1 text-sm font-medium text-slate-800">
                {activeNotesRow?.client || "-"}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <div className="text-[11px] uppercase tracking-wide text-slate-500">Service</div>
              <div className="mt-1 text-sm font-medium text-slate-800">
                {activeNotesRow?.service || "-"}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <div className="text-[11px] uppercase tracking-wide text-slate-500">Date</div>
              <div className="mt-1 text-sm font-medium text-slate-800">
                {formatPaymentDueDate(activeNotesRow?.date) || "-"}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
              <div className="text-[11px] uppercase tracking-wide text-slate-500">Time</div>
              <div className="mt-1 text-sm font-medium text-slate-800">
                {formatAppointmentTime(activeNotesRow?.time) || "-"}
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-3">
            <div className="text-[11px] uppercase tracking-wide text-slate-500">
              Notes / Purpose
            </div>
            <div className="mt-1 whitespace-pre-line break-words text-sm text-slate-800">
              {activeNotesRow?.notes && activeNotesRow.notes !== "-"
                ? activeNotesRow.notes
                : "No notes were submitted for this appointment."}
            </div>
          </div>
        </div>
      </Modal>

    </div>
  );
}


