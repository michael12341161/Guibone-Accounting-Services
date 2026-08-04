import React, { useEffect, useMemo, useRef, useState } from "react";
import Swal from "sweetalert2";
import { AUTO_REFRESH_INTERVAL_MS, startAutoRefresh } from "../../components/auto/autoRefreshConfig";
import { api } from "../../services/api";
import { fetchConsultationSlots, saveConsultationSlots } from "../../services/consultationSlots";
import { Button, IconButton } from "../../components/UI/buttons";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/UI/card";
import { DataTable } from "../../components/UI/table";
import { Modal } from "../../components/UI/modal";
import { useModulePermissions } from "../../context/ModulePermissionsContext";
import { useAuth } from "../../hooks/useAuth";
import { formatDate, toIsoDate } from "../../utils/helpers";
import { hasFeatureActionAccess } from "../../utils/module_permissions";
import { showErrorToast, showSuccessToast, useErrorToastState } from "../../utils/feedback";
import {
  CONSULTATION_BLOCK_ALL_DATES,
  DEFAULT_CONSULTATION_TIME_SLOTS,
  getBlockedConsultationTimesForDate,
  getConfiguredConsultationTimesForDate,
  hasConfiguredConsultationSlots,
  normalizeBlockedConsultationSlots,
  normalizeConsultationSlots,
  toConsultationTimeLabel,
} from "../../utils/consultationSlots";

const POLL_MS = AUTO_REFRESH_INTERVAL_MS;
const PAGE_SIZE = 10;

const normalizeStatus = (status) => {
  const value = String(status ?? "").trim();
  if (!value) return "Pending";

  const lower = value.toLowerCase();
  if (lower === "active") return "Approved";
  if (lower === "pending") return "Pending";
  if (lower === "approved") return "Approved";
  // The consultation status row is stored as "Reject"; older data and other
  // screens use decline/cancel wording for the same thing.
  if (
    lower === "reject" ||
    lower === "rejected" ||
    lower === "declined" ||
    lower === "cancelled" ||
    lower === "canceled"
  ) {
    return "Rejected";
  }
  if (lower === "reschedule" || lower === "rescheduled") return "Reschedule";
  if (lower === "completed") return "Completed";
  return value;
};

const REJECTED_STATUS_KEYS = new Set([
  "rejected",
  "reject",
  "declined",
  "cancelled",
  "canceled",
]);

const getConsultationStatusSortRank = (status) => {
  const value = normalizeStatus(status).toLowerCase();
  // Requests still waiting on a decision come first.
  if (value === "pending") return 0;
  if (value === "reschedule") return 1;
  if (value === "approved") return 3;
  return 2;
};

const statusPillClass = (status) => {
  const value = normalizeStatus(status).toLowerCase();
  if (value === "approved") return "bg-emerald-50 text-emerald-700 border-emerald-200";
  if (REJECTED_STATUS_KEYS.has(value)) return "bg-rose-50 text-rose-700 border-rose-200";
  if (value === "pending") return "bg-amber-50 text-amber-800 border-amber-200";
  if (value === "reschedule") return "bg-sky-50 text-sky-700 border-sky-200";
  return "bg-slate-50 text-slate-700 border-slate-200";
};

const CONSULTATION_STATUS_FILTER_OPTIONS = [
  { value: "all", label: "All Status" },
  { value: "pending", label: "Pending" },
  { value: "reschedule", label: "Reschedule" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
];

const formatActionBy = (row) => {
  const status = normalizeStatus(row?.statusRaw || row?.status).toLowerCase();
  if (!status || status === "pending") return "-";

  const display = String(row?.actionBy || "").trim();
  return display || "-";
};

function canUpdateConsultationDecision(status) {
  // A rescheduled request is still awaiting a decision.
  const value = normalizeStatus(status).toLowerCase();
  return value === "pending" || value === "reschedule";
}

function canRescheduleConsultation(status) {
  const value = normalizeStatus(status).toLowerCase();
  return !REJECTED_STATUS_KEYS.has(value) && value !== "completed";
}

function getAvailableConsultationSlots(
  consultationAvailability,
  dateValue,
  configuredSlots = DEFAULT_CONSULTATION_TIME_SLOTS,
  excludeSchedulingId = null,
  blockedTimes = new Set()
) {
  if (!dateValue) return [];

  const excludedId =
    excludeSchedulingId == null ? "" : String(excludeSchedulingId);

  const occupiedSlots = new Set(
    consultationAvailability
      .filter((row) => {
        const status = String(row.status || "").trim().toLowerCase();
        const schedulingId =
          row.schedulingId == null ? "" : String(row.schedulingId);

        return (
          row.date === dateValue &&
          row.time !== "" &&
          // A rejected request must free its slot again.
          !REJECTED_STATUS_KEYS.has(status) &&
          (!excludedId || schedulingId !== excludedId)
        );
      })
      .map((row) => row.time)
  );

  // Times an admin marked unavailable stay out of the picker as well, so staff
  // cannot move a client into a slot the backend will reject.
  return configuredSlots.filter(
    (slot) => !occupiedSlots.has(slot) && !blockedTimes.has(slot)
  );
}

function ConsultationSlotPicker({
  value,
  options,
  disabled,
  loading,
  onSelect,
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;

    const handlePointerDown = (event) => {
      if (!rootRef.current?.contains(event.target)) {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
    };
  }, [open]);

  useEffect(() => {
    if (disabled || loading || options.length === 0) {
      setOpen(false);
    }
  }, [disabled, loading, options.length]);

  const buttonLabel = value
    ? toConsultationTimeLabel(value)
    : !disabled && !loading && options.length > 0
      ? "Select a consultation slot"
      : !disabled && !loading && options.length === 0
        ? "No slots available"
        : !disabled && loading
          ? "Loading available slots..."
          : "Select a date first";

  return (
    <div ref={rootRef} className="space-y-2">
      <button
        type="button"
        disabled={disabled || loading}
        onClick={() => setOpen((current) => !current)}
        className="flex w-full items-center justify-between rounded-md border border-slate-300 bg-white px-3 py-2 text-left text-sm text-slate-800 transition hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span>{buttonLabel}</span>
        <svg
          className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${open ? "rotate-180" : ""}`}
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="m5 7.5 5 5 5-5" />
        </svg>
      </button>

      {open ? (
        <div className="rounded-md border border-slate-300 bg-white shadow-lg">
          <div className="max-h-64 overflow-y-auto py-1" role="listbox">
            {options.map((slot) => {
              const selected = slot === value;
              return (
                <button
                  key={slot}
                  type="button"
                  onClick={() => {
                    onSelect(slot);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center px-3 py-2 text-left text-sm transition ${
                    selected
                      ? "bg-indigo-600 text-white"
                      : "text-slate-700 hover:bg-slate-50"
                  }`}
                  role="option"
                  aria-selected={selected}
                >
                  {toConsultationTimeLabel(slot)}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function SchedulingManagementAdmin() {
  const { user } = useAuth();
  const { permissions } = useModulePermissions();
  const canApproveConsultations = hasFeatureActionAccess(user, "scheduling", "approve", permissions);
  const canDeclineConsultations = hasFeatureActionAccess(user, "scheduling", "decline", permissions);
  const canRescheduleConsultations = hasFeatureActionAccess(user, "scheduling", "reschedule", permissions);
  const canConfigureConsultationTimes = hasFeatureActionAccess(user, "scheduling", "configure-times", permissions);

  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [error, setError] = useErrorToastState("");
  const [rows, setRows] = useState([]);
  const [updatingId, setUpdatingId] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [consultationSlots, setConsultationSlots] = useState([]);
  const [blockedConsultationSlots, setBlockedConsultationSlots] = useState([]);
  const [archivedConsultationSlots, setArchivedConsultationSlots] = useState([]);
  const [slotForm, setSlotForm] = useState({ time: "" });
  const [slotEditTarget, setSlotEditTarget] = useState("");
  const [slotEditValue, setSlotEditValue] = useState("");
  const [slotPreviewDate, setSlotPreviewDate] = useState(() => toIsoDate(new Date()));
  const [slotModalOpen, setSlotModalOpen] = useState(false);
  const [slotSelectionMode, setSlotSelectionMode] = useState(false);
  const [selectedSlotTimes, setSelectedSlotTimes] = useState([]);
  const [slotBlockScope, setSlotBlockScope] = useState("date");
  const [slotsLoading, setSlotsLoading] = useState(true);
  const [slotsSaving, setSlotsSaving] = useState(false);
  const [, setSlotError] = useErrorToastState("");
  const [, setSlotNotice] = useState("");

  // Row whose notes are open in the viewer. The table cell can only show a couple of
  // clamped lines, so the full text needs somewhere to be read in full.
  const [notesTarget, setNotesTarget] = useState(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null); // { id, status, client }
  const [rejectReason, setRejectReason] = useState("");
  const [isRescheduleOpen, setIsRescheduleOpen] = useState(false);
  const [rescheduleTarget, setRescheduleTarget] = useState(null);
  const [rescheduleForm, setRescheduleForm] = useState({
    date: "",
    time: "",
    reason: "",
  });
  const [rescheduling, setRescheduling] = useState(false);
  const [, setRescheduleError] = useErrorToastState("");
  const [, setRescheduleNotice] = useState("");

  const needsConsultationSlots =
    canConfigureConsultationTimes || canRescheduleConsultations;

  const refresh = async ({ silent } = { silent: false }) => {
    try {
      if (!silent) setLoading(true);
      setError("");

      const res = await api.get("/scheduling_list.php");
      const list = res?.data?.rows || res?.data?.scheduling || res?.data || [];
      const arr = Array.isArray(list) ? list : [];

      const extracted = arr.map((row) => {
        const schedulingId =
          row.Consultation_ID ??
          row.consultation_id ??
          row.Scheduling_ID ??
          row.scheduling_id ??
          row.SchedulingId ??
          row.id;
        const clientId = row.Client_ID ?? row.client_id ?? null;

        return {
          schedulingId,
          clientId,
          clientName: row.Client_name ?? row.client_name ?? row.clientName ?? "(Unknown client)",
          service:
            row.Consultation_Service ??
            row.consultation_service ??
            row.Name ??
            row.service ??
            row.service_name ??
            "Consultation",
          date: row.Date ?? row.date ?? "",
          time: row.Time ?? row.time ?? "",
          meetingType: row.Appointment_Type ?? row.appointment_type ?? row.meetingType ?? "",
          notes: row.Notes ?? row.notes ?? "",
          rescheduleReason:
            row.Reschedule_Reason ?? row.reschedule_reason ?? "",
          status: normalizeStatus(row.Status ?? row.status ?? "Pending"),
          actionBy:
            row.action_by_name ||
            row.action_by_username ||
            (Number(row.action_by ?? row.Action_by ?? 0) > 0 ? `User #${row.action_by ?? row.Action_by}` : ""),
        };
      });

      setRows(extracted);
    } catch (e) {
      setError(
        e?.response?.data?.message ||
          "Consultation list is not available yet. Ensure scheduling_list.php is reachable."
      );
      setRows([]);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const loadConsultationTimeSlots = async ({ silent } = { silent: false }) => {
    try {
      if (!silent) setSlotsLoading(true);
      setSlotError("");

      const response = await fetchConsultationSlots();
      setConsultationSlots(response?.data?.slots || []);
      setBlockedConsultationSlots(response?.data?.blocked || []);
      setArchivedConsultationSlots(response?.data?.archived || []);
      setSelectedSlotTimes([]);
      setSlotSelectionMode(false);
      setSlotEditTarget("");
      setSlotEditValue("");
    } catch (e) {
      setSlotError(e?.response?.data?.message || e?.message || "Unable to load consultation times.");
      setConsultationSlots([]);
      setBlockedConsultationSlots([]);
      setArchivedConsultationSlots([]);
    } finally {
      if (!silent) setSlotsLoading(false);
    }
  };

  useEffect(() => {
    let mounted = true;

    (async () => {
      if (needsConsultationSlots) {
        await Promise.all([
          refresh({ silent: false }),
          loadConsultationTimeSlots({ silent: false }),
        ]);
        return;
      }

      setSlotsLoading(false);
      await refresh({ silent: false });
    })();

    const intv = startAutoRefresh(() => {
      if (mounted) refresh({ silent: true });
    }, POLL_MS, ["scheduling"]);

    return () => {
      mounted = false;
      window.clearInterval(intv);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsConsultationSlots]);

  const hasManagedConsultationSlots = useMemo(
    () => hasConfiguredConsultationSlots(consultationSlots),
    [consultationSlots]
  );

  const configuredRescheduleSlotsForDate = useMemo(
    () =>
      getConfiguredConsultationTimesForDate(
        consultationSlots,
        rescheduleForm.date
      ),
    [consultationSlots, rescheduleForm.date]
  );

  const onUpdateStatus = async (schedulingId, status, reason = "") => {
    const normalizedStatus = String(status || "").trim().toLowerCase();
    const isRejection = REJECTED_STATUS_KEYS.has(normalizedStatus);
    const targetRow = (rows || []).find(
      (row) => String(row.schedulingId) === String(schedulingId)
    );
    if (
      (normalizedStatus === "approved" || isRejection) &&
      targetRow &&
      !canUpdateConsultationDecision(targetRow.status)
    ) {
      showErrorToast("Only pending consultations can be approved or rejected.");
      return;
    }

    const trimmedReason = String(reason || "").trim();
    if (isRejection && trimmedReason === "") {
      showErrorToast("Please provide a reason for rejecting this consultation request.");
      return;
    }

    try {
      setUpdatingId(schedulingId);
      setError("");

      setRows((prev) =>
        (prev || []).map((row) =>
          String(row.schedulingId) === String(schedulingId) ? { ...row, status } : row
        )
      );

      const res = await api.post("/scheduling_update_status.php", {
        scheduling_id: schedulingId,
        status,
        reason: isRejection ? trimmedReason : "",
      });

      if (!res?.data?.success) {
        throw new Error(res?.data?.message || "Update failed");
      }

      await refresh({ silent: true });
      showSuccessToast(
        res?.data?.message ||
          (normalizedStatus === "approved"
            ? "Consultation approved successfully."
            : "Consultation rejected successfully.")
      );
    } catch (e) {
      await refresh({ silent: true });
      showErrorToast(e?.response?.data?.message || e?.message || "Failed to update consultation.");
    } finally {
      setUpdatingId(null);
    }
  };

  const normalized = useMemo(
    () =>
      (rows || [])
        .map((row) => ({
          ...row,
          status: normalizeStatus(row.status),
        }))
        .map((row, index) => ({ row, index }))
        .sort((left, right) => {
          const rankDiff =
            getConsultationStatusSortRank(left.row.status) -
            getConsultationStatusSortRank(right.row.status);
          if (rankDiff !== 0) return rankDiff;
          return left.index - right.index;
        })
        .map(({ row }) => row),
    [rows]
  );

  const filtered = useMemo(() => {
    const q = (search || "").trim().toLowerCase();

    return normalized.filter((row) => {
      const matchesStatus =
        statusFilter === "all" ||
        normalizeStatus(row.status).toLowerCase() === statusFilter;

      if (!matchesStatus) {
        return false;
      }

      if (!q) {
        return true;
      }

      return (
        String(row.clientName || "").toLowerCase().includes(q) ||
        String(row.service || "").toLowerCase().includes(q) ||
        String(row.date || "").toLowerCase().includes(q) ||
        String(row.time || "").toLowerCase().includes(q) ||
        String(row.meetingType || "").toLowerCase().includes(q) ||
        String(row.notes || "").toLowerCase().includes(q) ||
        String(row.status || "").toLowerCase().includes(q)
      );
    });
  }, [normalized, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil((filtered?.length || 0) / PAGE_SIZE));

  useEffect(() => {
    setCurrentPage(1);
  }, [search, statusFilter]);

  useEffect(() => {
    setCurrentPage((page) => Math.min(Math.max(1, page), totalPages));
  }, [totalPages]);

  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const pagedRows = (filtered || []).slice(startIndex, startIndex + PAGE_SIZE);

  const canPrev = currentPage > 1;
  const canNext = currentPage < totalPages;

  const consultationAvailability = useMemo(
    () =>
      (normalized || []).map((row) => ({
        schedulingId: row.schedulingId,
        date: row.date ? String(row.date).slice(0, 10) : "",
        time: row.time ? String(row.time).slice(0, 5) : "",
        status: normalizeStatus(row.status),
      })),
    [normalized]
  );

  // What a client actually sees in the booking dropdown: the saved times when
  // there are any, otherwise the built-in default schedule.
  const effectiveClientSlotTimes = useMemo(
    () =>
      hasManagedConsultationSlots
        ? consultationSlots.map((slot) => slot.time)
        : [...DEFAULT_CONSULTATION_TIME_SLOTS],
    [consultationSlots, hasManagedConsultationSlots]
  );

  const slotBookingsForPreviewDate = useMemo(() => {
    const bookings = new Map();
    if (!slotPreviewDate) return bookings;

    (normalized || []).forEach((row) => {
      const status = normalizeStatus(row.status).toLowerCase();
      if (REJECTED_STATUS_KEYS.has(status)) {
        return;
      }

      const date = row.date ? String(row.date).slice(0, 10) : "";
      const time = row.time ? String(row.time).slice(0, 5) : "";
      if (date !== slotPreviewDate || !time) return;

      const entries = bookings.get(time) || [];
      entries.push({
        schedulingId: row.schedulingId,
        clientName: row.clientName || "(Unknown client)",
        service: row.service || "Consultation",
        status: normalizeStatus(row.status),
      });
      bookings.set(time, entries);
    });

    return bookings;
  }, [normalized, slotPreviewDate]);

  const blockedTimesForPreviewDate = useMemo(
    () =>
      getBlockedConsultationTimesForDate(blockedConsultationSlots, slotPreviewDate),
    [blockedConsultationSlots, slotPreviewDate]
  );

  const blockedTimesForAllDates = useMemo(
    () =>
      new Set(
        blockedConsultationSlots
          .filter((entry) => entry.date === CONSULTATION_BLOCK_ALL_DATES)
          .map((entry) => entry.time)
      ),
    [blockedConsultationSlots]
  );

  const consultationSlotOverview = useMemo(() => {
    const managedTimes = new Set(consultationSlots.map((slot) => slot.time));
    const scheduleTimes = new Set(effectiveClientSlotTimes);
    const times = new Set(scheduleTimes);
    // A consultation can sit on a time that was later removed from the list, so
    // keep it listed instead of hiding that the date is taken.
    slotBookingsForPreviewDate.forEach((_entries, time) => times.add(time));
    blockedTimesForPreviewDate.forEach((time) => times.add(time));

    return Array.from(times)
      .sort((left, right) => left.localeCompare(right))
      .map((time) => ({
        time,
        managed: managedTimes.has(time),
        inClientSchedule: scheduleTimes.has(time),
        bookings: slotBookingsForPreviewDate.get(time) || [],
        blocked: blockedTimesForPreviewDate.has(time),
        blockedForAllDates: blockedTimesForAllDates.has(time),
      }));
  }, [
    blockedTimesForAllDates,
    blockedTimesForPreviewDate,
    consultationSlots,
    effectiveClientSlotTimes,
    slotBookingsForPreviewDate,
  ]);

  // Blocks for other dates are invisible in the list above, which makes it look
  // like a time was never blocked. Summarise every block and its scope.
  const blockedSlotSummary = useMemo(() => {
    const groups = new Map();

    blockedConsultationSlots.forEach((entry) => {
      const times = groups.get(entry.date) || [];
      times.push(entry.time);
      groups.set(entry.date, times);
    });

    return Array.from(groups.entries())
      .map(([date, times]) => ({
        date,
        allDates: date === CONSULTATION_BLOCK_ALL_DATES,
        label: date === CONSULTATION_BLOCK_ALL_DATES ? "Every date" : formatDate(date),
        times: times.slice().sort((left, right) => left.localeCompare(right)),
      }))
      .sort((left, right) => {
        if (left.allDates !== right.allDates) return left.allDates ? -1 : 1;
        return left.date.localeCompare(right.date);
      });
  }, [blockedConsultationSlots]);

  const bookedSlotCount = consultationSlotOverview.filter(
    (slot) => slot.bookings.length > 0
  ).length;
  const blockedSlotCount = consultationSlotOverview.filter(
    (slot) => slot.blocked
  ).length;
  const openSlotCount = consultationSlotOverview.filter(
    (slot) => slot.inClientSchedule && slot.bookings.length === 0 && !slot.blocked
  ).length;

  const blockedTimesForRescheduleDate = useMemo(
    () =>
      getBlockedConsultationTimesForDate(
        blockedConsultationSlots,
        rescheduleForm.date
      ),
    [blockedConsultationSlots, rescheduleForm.date]
  );

  const availableRescheduleSlots = useMemo(
    () =>
      getAvailableConsultationSlots(
        consultationAvailability,
        rescheduleForm.date,
        hasManagedConsultationSlots
          ? configuredRescheduleSlotsForDate
          : DEFAULT_CONSULTATION_TIME_SLOTS,
        rescheduleTarget?.schedulingId,
        blockedTimesForRescheduleDate
      ),
    [
      blockedTimesForRescheduleDate,
      configuredRescheduleSlotsForDate,
      consultationAvailability,
      hasManagedConsultationSlots,
      rescheduleForm.date,
      rescheduleTarget?.schedulingId,
    ]
  );

  const tableRows = useMemo(
    () =>
      pagedRows.map((row) => ({
        id: row.schedulingId,
        schedulingId: row.schedulingId,
        clientId: row.clientId,
        client: row.clientName,
        service: row.service || "Consultation",
        date: row.date || "-",
        time: row.time || "-",
        type: row.meetingType || "-",
        notes: row.notes || "-",
        rescheduleReason: row.rescheduleReason || "",
        status: normalizeStatus(row.status),
        statusRaw: row.status,
        actionBy: row.actionBy || "",
      })),
    [pagedRows]
  );

  const confirmTargetRow = useMemo(
    () =>
      normalized.find(
        (row) => String(row.schedulingId) === String(confirmAction?.id)
      ) || null,
    [confirmAction?.id, normalized]
  );
  const canConfirmDecision =
    Boolean(confirmAction) && canUpdateConsultationDecision(confirmTargetRow?.status);
  const isRejectConfirmation = REJECTED_STATUS_KEYS.has(
    String(confirmAction?.status || "").toLowerCase()
  );

  const visibleRowActionCount = [canApproveConsultations, canDeclineConsultations, canRescheduleConsultations].filter(Boolean).length;
  const hasRowActions = visibleRowActionCount > 0;
  const actionColumnWidth =
    visibleRowActionCount >= 3 ? "12%" : visibleRowActionCount === 2 ? "10%" : "8%";

  const columns = [
    {
      key: "index",
      header: "#",
      width: "6%",
      render: (_value, _row, rowIndex) => startIndex + rowIndex + 1,
    },
    { key: "client", header: "Client", width: "15%" },
    { key: "service", header: "Service", width: "13%" },
    {
      key: "date",
      header: "Date",
      width: "12%",
      render: (value) => formatDate(value, undefined, value || "-"),
    },
    { key: "time", header: "Time", width: "10%" },
    { key: "type", header: "Type", width: "10%" },
    {
      key: "notes",
      header: "Notes",
      width: "20%",
      // pre-line keeps the line structure: notes can legitimately span lines, both
      // for older records and whenever a reschedule reason is appended to them.
      render: (value, row) => {
        const text = String(value ?? "").trim();
        if (text === "" || text === "-") {
          return <span className="text-slate-400">-</span>;
        }

        return (
          <button
            type="button"
            onClick={() => setNotesTarget(row)}
            title="View the full notes"
            className="block w-full text-left text-indigo-700 underline decoration-dotted underline-offset-2 transition hover:text-indigo-900"
          >
            <span className="line-clamp-2 whitespace-pre-line">{text}</span>
          </button>
        );
      },
    },
    {
      key: "status",
      header: "Status",
      width: "10%",
      render: (value) => (
        <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${statusPillClass(value)}`}>
          {value}
        </span>
      ),
    },
    {
      key: "actionBy",
      header: "Action By",
      width: "12%",
      render: (_, row) => <span className="break-words text-xs text-slate-700">{formatActionBy(row)}</span>,
    },
    ...(hasRowActions
      ? [
          {
            key: "actions",
            header: "Actions",
            align: "right",
            width: actionColumnWidth,
            render: (_, row) => {
              const isPending = canUpdateConsultationDecision(row.status);
              const disabled = updatingId === row.id;
              const canRescheduleRow =
                canRescheduleConsultations &&
                !!row.clientId &&
                canRescheduleConsultation(row.status);

              return (
                <div className="flex items-center justify-end gap-1">
                  {canRescheduleConsultations ? (
                    <IconButton
                      size="sm"
                      variant="secondary"
                      aria-label={`Reschedule ${row.client}`}
                      title={
                        canRescheduleRow
                          ? "Reschedule"
                          : "Only pending or approved consultations can be rescheduled"
                      }
                      disabled={disabled || !canRescheduleRow}
                      onClick={() => openRescheduleModal(row)}
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3 12a9 9 0 1 0 3-6.708" />
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3 4v4h4" />
                      </svg>
                    </IconButton>
                  ) : null}

                  {canApproveConsultations ? (
                    <IconButton
                      size="sm"
                      variant="success"
                      aria-label={`Approve ${row.client}`}
                      title={isPending ? "Approve" : "Only pending or rescheduled requests can be approved"}
                      disabled={disabled || !isPending}
                      onClick={() => {
                        void handleApproveConsultation(row);
                      }}
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z" />
                      </svg>
                    </IconButton>
                  ) : null}

                  {canDeclineConsultations ? (
                    <IconButton
                      size="sm"
                      variant="secondary"
                      aria-label={`Reject ${row.client}`}
                      title={isPending ? "Reject" : "Only pending or rescheduled requests can be rejected"}
                      disabled={disabled || !isPending}
                      onClick={() => {
                        setConfirmAction({ id: row.id, status: "Rejected", client: row.client });
                        setRejectReason("");
                        setConfirmOpen(true);
                      }}
                    >
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M12 2a10 10 0 1 0 10 10A10.011 10.011 0 0 0 12 2Zm0 18a8 8 0 1 1 8-8 8.009 8.009 0 0 1-8 8Z" />
                        <path d="M12 6a1 1 0 0 0-1 1v5.586l-2.293 2.293a1 1 0 1 0 1.414 1.414l2.586-2.586A1 1 0 0 0 13 13V7a1 1 0 0 0-1-1Z" />
                      </svg>
                    </IconButton>
                  ) : null}
                </div>
              );
            },
          },
        ]
      : []),
  ];

  const closeConfirmModal = () => {
    if (updatingId) return;
    setConfirmOpen(false);
    setConfirmAction(null);
    setRejectReason("");
  };

  const handleApproveConsultation = async (row) => {
    const isPending = canUpdateConsultationDecision(row.status);
    const disabled = updatingId === row.id;

    if (disabled || !isPending || !canApproveConsultations) {
      return;
    }

    const result = await Swal.fire({
      icon: "question",
      title: "Approve consultation?",
      text: `Approve ${row.client}'s consultation request?`,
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

  useEffect(() => {
    if (!isRescheduleOpen) return;

    setRescheduleForm((current) => {
      if (!current.time) return current;
      if (
        current.date &&
        availableRescheduleSlots.includes(String(current.time || "").slice(0, 5))
      ) {
        return current;
      }
      return { ...current, time: "" };
    });
  }, [availableRescheduleSlots, isRescheduleOpen]);

  const openRescheduleModal = (row) => {
    if (!canRescheduleConsultations) return;

    setRescheduleError("");
    setRescheduleNotice("");
    setRescheduleTarget({
      schedulingId: row.schedulingId ?? row.id,
      clientId: row.clientId,
      clientName: row.client,
      service: row.service || "Consultation",
      date: row.date && row.date !== "-" ? row.date : "",
      time: row.time && row.time !== "-" ? String(row.time).slice(0, 5) : "",
      status: row.status,
      reason:
        row.rescheduleReason ||
        row.reschedule_reason ||
        "",
    });
    setRescheduleForm({
      date: row.date && row.date !== "-" ? row.date : "",
      time: row.time && row.time !== "-" ? String(row.time).slice(0, 5) : "",
      reason:
        row.rescheduleReason ||
        row.reschedule_reason ||
        "",
    });
    setIsRescheduleOpen(true);

    if (needsConsultationSlots) {
      loadConsultationTimeSlots({ silent: false });
    }
    refresh({ silent: true });
  };

  const closeRescheduleModal = () => {
    if (rescheduling) return;
    setRescheduleError("");
    setRescheduleNotice("");
    setRescheduleTarget(null);
    setRescheduleForm({ date: "", time: "", reason: "" });
    setIsRescheduleOpen(false);
  };

  const onRescheduleSubmit = async (event) => {
    event.preventDefault();
    setRescheduleError("");
    setRescheduleNotice("");

    if (!rescheduleTarget?.schedulingId) {
      setRescheduleError("Cannot reschedule: missing consultation id.");
      return;
    }

    if (!rescheduleTarget?.clientId) {
      setRescheduleError("Cannot reschedule: missing client reference.");
      return;
    }

    if (!rescheduleForm.date || !rescheduleForm.time) {
      setRescheduleError("Please choose a new consultation date and time slot.");
      return;
    }
    if (!String(rescheduleForm.reason || "").trim()) {
      setRescheduleError("Please add a reason for rescheduling.");
      return;
    }

    const nextTime = String(rescheduleForm.time || "").slice(0, 5);
    if (!availableRescheduleSlots.includes(nextTime)) {
      setRescheduleError("Please choose an available consultation time slot.");
      return;
    }

    try {
      setRescheduling(true);

      const response = await api.post("/scheduling_reschedule.php", {
        scheduling_id: rescheduleTarget.schedulingId,
        client_id: rescheduleTarget.clientId,
        date: rescheduleForm.date,
        time: nextTime,
        reason: String(rescheduleForm.reason || "").trim(),
      });

      if (!response?.data?.success) {
        throw new Error(
          response?.data?.message || "Failed to reschedule consultation."
        );
      }

      showSuccessToast(
        response?.data?.message ||
          "Consultation rescheduled. The update is pending confirmation."
      );
      setIsRescheduleOpen(false);
      setRescheduleTarget(null);
      setRescheduleForm({ date: "", time: "", reason: "" });
      await refresh({ silent: true });
      await loadConsultationTimeSlots({ silent: true });
    } catch (e) {
      setRescheduleError(
        e?.response?.data?.message ||
          e?.message ||
          "Consultation reschedule endpoint is not available yet (scheduling_reschedule.php)."
      );
    } finally {
      setRescheduling(false);
    }
  };

  const openConsultationTimeModal = () => {
    if (!canConfigureConsultationTimes) return;
    setSlotError("");
    setSlotNotice("");
    setSlotPreviewDate((current) => current || toIsoDate(new Date()));
    setSlotModalOpen(true);
    loadConsultationTimeSlots({ silent: false });
    // Pull the latest consultations so the booked markers match what clients see.
    refresh({ silent: true });
  };

  const closeConsultationTimeModal = () => {
    if (slotsSaving) return;
    setSlotModalOpen(false);
    setSlotForm({ time: "" });
    setSlotSelectionMode(false);
    setSelectedSlotTimes([]);
    setSlotEditTarget("");
    setSlotEditValue("");
    setSlotError("");
    setSlotNotice("");
  };

  // Every change in this card is written straight away. An earlier draft-then-save
  // flow meant an admin could allow a time, see the row turn green, and have the
  // change thrown away by the next reload while clients still saw it blocked.
  const persistConsultationSlotSettings = async ({
    slots,
    blocked,
    archived,
    successMessage,
  }) => {
    const previousSlots = consultationSlots;
    const previousBlocked = blockedConsultationSlots;
    const previousArchived = archivedConsultationSlots;
    const nextSlots = normalizeConsultationSlots(slots);
    const nextBlocked = normalizeBlockedConsultationSlots(blocked);
    const liveTimes = new Set(nextSlots.map((slot) => slot.time));
    const nextArchived = normalizeConsultationSlots(
      archived === undefined ? archivedConsultationSlots : archived
    ).filter((slot) => !liveTimes.has(slot.time));

    setSlotError("");
    setSlotNotice("");
    setConsultationSlots(nextSlots);
    setBlockedConsultationSlots(nextBlocked);
    setArchivedConsultationSlots(nextArchived);
    setSlotsSaving(true);

    try {
      const response = await saveConsultationSlots({
        slots: nextSlots,
        blocked: nextBlocked,
        archived: nextArchived,
      });
      setConsultationSlots(response?.data?.slots || []);
      setBlockedConsultationSlots(response?.data?.blocked || []);
      setArchivedConsultationSlots(response?.data?.archived || []);
      showSuccessToast(successMessage);
      return true;
    } catch (e) {
      // Put the card back so it never shows a state clients will not see.
      setConsultationSlots(previousSlots);
      setBlockedConsultationSlots(previousBlocked);
      setArchivedConsultationSlots(previousArchived);
      setSlotError(
        e?.response?.data?.message ||
          e?.message ||
          "Unable to save the consultation times. Nothing was changed."
      );
      return false;
    } finally {
      setSlotsSaving(false);
    }
  };

  const toggleSlotSelectionMode = () => {
    setSlotError("");
    setSlotNotice("");
    setSelectedSlotTimes([]);
    setSlotSelectionMode((current) => !current);
  };

  const toggleSlotSelection = (time) => {
    setSlotError("");
    setSelectedSlotTimes((current) =>
      current.includes(time)
        ? current.filter((selected) => selected !== time)
        : [...current, time]
    );
  };

  const markSelectedTimesUnavailable = () => {
    setSlotError("");
    setSlotNotice("");

    if (selectedSlotTimes.length === 0) {
      setSlotError("Tick at least one time to mark unavailable.");
      return;
    }

    const blockAllDates = slotBlockScope === "all";
    if (!blockAllDates && !slotPreviewDate) {
      setSlotError("Choose the date to block, or switch the scope to all dates.");
      return;
    }

    const scopeDate = blockAllDates
      ? CONSULTATION_BLOCK_ALL_DATES
      : slotPreviewDate;
    const markedCount = selectedSlotTimes.length;
    const nextBlocked = [
      ...blockedConsultationSlots,
      ...selectedSlotTimes.map((time) => ({ date: scopeDate, time })),
    ];

    setSelectedSlotTimes([]);
    setSlotSelectionMode(false);

    void persistConsultationSlotSettings({
      slots: consultationSlots,
      blocked: nextBlocked,
      successMessage: `${markedCount} time${
        markedCount === 1 ? "" : "s"
      } marked unavailable ${
        blockAllDates ? "on all dates" : `on ${formatDate(slotPreviewDate)}`
      }. Clients can no longer book ${markedCount === 1 ? "it" : "them"}.`,
    });
  };

  const allowBlockedSlotGroup = (group) => {
    void persistConsultationSlotSettings({
      slots: consultationSlots,
      blocked: blockedConsultationSlots.filter(
        (entry) => entry.date !== group.date
      ),
      successMessage: group.allDates
        ? "Cleared the times blocked on every date. Clients can book them again."
        : `Cleared the times blocked on ${group.label}. Clients can book them again.`,
    });
  };

  const allowConsultationTime = (slot) => {
    const clearedAllDates = slot.blockedForAllDates;

    void persistConsultationSlotSettings({
      slots: consultationSlots,
      blocked: blockedConsultationSlots.filter(
        (entry) =>
          entry.time !== slot.time ||
          (entry.date !== CONSULTATION_BLOCK_ALL_DATES &&
            entry.date !== slotPreviewDate)
      ),
      successMessage: clearedAllDates
        ? `${toConsultationTimeLabel(slot.time)} is bookable again on all dates.`
        : `${toConsultationTimeLabel(slot.time)} is bookable again on ${formatDate(
            slotPreviewDate
          )}.`,
    });
  };

  const addConsultationTimeSlot = async () => {
    setSlotError("");
    setSlotNotice("");

    const [nextSlot] = normalizeConsultationSlots([slotForm]);
    if (!nextSlot) {
      setSlotError("Choose a valid consultation time.");
      return;
    }

    const exists = consultationSlots.some(
      (slot) => slot.time === nextSlot.time
    );
    if (exists) {
      setSlotError("That consultation time is already in the list.");
      return;
    }

    // The first custom time swaps clients off the default schedule, so they would
    // suddenly see one bookable time instead of the full day.
    if (consultationSlots.length === 0) {
      const result = await Swal.fire({
        icon: "question",
        title: "Replace the default schedule?",
        text: `Clients currently see the default ${DEFAULT_CONSULTATION_TIME_SLOTS.length} consultation times. Once you add your own, they will only see the times in your list - starting with ${toConsultationTimeLabel(nextSlot.time)}.`,
        showCancelButton: true,
        confirmButtonText: "Add Time",
        cancelButtonText: "Cancel",
        confirmButtonColor: "#4f46e5",
        cancelButtonColor: "#64748b",
        reverseButtons: true,
      });

      if (!result.isConfirmed) {
        return;
      }
    }

    setSlotForm({ time: "" });
    void persistConsultationSlotSettings({
      slots: [...consultationSlots, nextSlot],
      blocked: blockedConsultationSlots,
      successMessage: `${toConsultationTimeLabel(nextSlot.time)} is now bookable on any consultation date.`,
    });
  };

  // Editing or removing a default time has to save the whole default schedule as
  // the admin's own list first, otherwise there is nothing to change.
  const materializeClientSchedule = () =>
    hasManagedConsultationSlots
      ? consultationSlots
      : DEFAULT_CONSULTATION_TIME_SLOTS.map((time) => ({ time }));

  const countBookingsForTime = (time) =>
    (normalized || []).filter((row) => {
      const status = normalizeStatus(row.status).toLowerCase();
      if (REJECTED_STATUS_KEYS.has(status)) {
        return false;
      }

      return String(row.time || "").slice(0, 5) === time;
    }).length;

  const archiveConsultationTimeSlot = async (slotToArchive) => {
    setSlotError("");
    setSlotNotice("");

    const baseSlots = materializeClientSchedule();
    const nextSlots = baseSlots.filter((slot) => slot.time !== slotToArchive.time);
    const timeLabel = toConsultationTimeLabel(slotToArchive.time);

    // With an empty list clients fall back to the default schedule, which would
    // hand back the very times sitting in the archive.
    if (nextSlots.length === 0) {
      setSlotError(
        `${timeLabel} is your last consultation time. Add another time before archiving this one, otherwise clients fall back to the default schedule and every archived time becomes bookable again.`
      );
      return;
    }

    const bookingCount = countBookingsForTime(slotToArchive.time);
    const notes = [];
    let title = `Archive ${timeLabel}?`;

    if (!hasManagedConsultationSlots) {
      title = "Save this as your own schedule?";
      notes.push(
        `Clients currently see the default ${DEFAULT_CONSULTATION_TIME_SLOTS.length} consultation times. Archiving ${timeLabel} saves the remaining ${nextSlots.length} times as your own list.`
      );
    }

    if (bookingCount > 0) {
      notes.push(
        `${timeLabel} has ${bookingCount} consultation${
          bookingCount === 1 ? "" : "s"
        } already booked. Those keep their time - only new bookings are affected.`
      );
    }

    if (notes.length > 0) {
      const result = await Swal.fire({
        icon: "question",
        title,
        text: `${notes.join(" ")} You can restore it any time from the archived list.`,
        showCancelButton: true,
        confirmButtonText: "Archive",
        cancelButtonText: "Cancel",
        confirmButtonColor: "#4f46e5",
        cancelButtonColor: "#64748b",
        reverseButtons: true,
      });

      if (!result.isConfirmed) {
        return;
      }
    }

    void persistConsultationSlotSettings({
      slots: nextSlots,
      // Keep any unavailable marks so restoring brings the time back as it was.
      blocked: blockedConsultationSlots,
      archived: [...archivedConsultationSlots, { time: slotToArchive.time }],
      successMessage: `${timeLabel} archived. Clients can no longer book it, and you can restore it any time.`,
    });
  };

  const restoreArchivedTimeSlot = (archivedSlot) => {
    const timeLabel = toConsultationTimeLabel(archivedSlot.time);

    void persistConsultationSlotSettings({
      slots: [...materializeClientSchedule(), { time: archivedSlot.time }],
      blocked: blockedConsultationSlots,
      archived: archivedConsultationSlots.filter(
        (slot) => slot.time !== archivedSlot.time
      ),
      successMessage: `${timeLabel} restored. Clients can book it again on any consultation date.`,
    });
  };

  const deleteArchivedTimeSlot = async (archivedSlot) => {
    setSlotError("");
    setSlotNotice("");

    const timeLabel = toConsultationTimeLabel(archivedSlot.time);
    const result = await Swal.fire({
      icon: "warning",
      title: `Delete ${timeLabel} for good?`,
      text: `${timeLabel} will be dropped from the archive. You can still add it again later as a new time.`,
      showCancelButton: true,
      confirmButtonText: "Delete",
      cancelButtonText: "Cancel",
      confirmButtonColor: "#dc2626",
      cancelButtonColor: "#64748b",
      reverseButtons: true,
    });

    if (!result.isConfirmed) {
      return;
    }

    void persistConsultationSlotSettings({
      slots: consultationSlots,
      blocked: blockedConsultationSlots.filter(
        (entry) => entry.time !== archivedSlot.time
      ),
      archived: archivedConsultationSlots.filter(
        (slot) => slot.time !== archivedSlot.time
      ),
      successMessage: `${timeLabel} deleted from the archive.`,
    });
  };

  const startEditingSlotTime = (slot) => {
    setSlotError("");
    setSlotNotice("");
    setSlotEditTarget(slot.time);
    setSlotEditValue(slot.time);
  };

  const cancelSlotTimeEdit = () => {
    setSlotError("");
    setSlotEditTarget("");
    setSlotEditValue("");
  };

  const saveSlotTimeEdit = async () => {
    setSlotError("");
    setSlotNotice("");

    const originalTime = slotEditTarget;
    const [nextSlot] = normalizeConsultationSlots([{ time: slotEditValue }]);
    if (!nextSlot) {
      setSlotError("Choose a valid consultation time.");
      return;
    }

    if (nextSlot.time === originalTime) {
      cancelSlotTimeEdit();
      return;
    }

    const baseSlots = materializeClientSchedule();
    if (baseSlots.some((slot) => slot.time === nextSlot.time)) {
      setSlotError("That consultation time is already in the list.");
      return;
    }

    const originalLabel = toConsultationTimeLabel(originalTime);
    const nextLabel = toConsultationTimeLabel(nextSlot.time);
    const bookingCount = countBookingsForTime(originalTime);
    const notes = [];

    if (!hasManagedConsultationSlots) {
      notes.push(
        `Clients currently see the default ${DEFAULT_CONSULTATION_TIME_SLOTS.length} consultation times. Changing ${originalLabel} to ${nextLabel} saves the whole schedule as your own list.`
      );
    }

    if (bookingCount > 0) {
      notes.push(
        `${originalLabel} has ${bookingCount} consultation${
          bookingCount === 1 ? "" : "s"
        } already booked. Those stay at ${originalLabel} - this only changes what clients can pick from now on.`
      );
    }

    if (notes.length > 0) {
      const result = await Swal.fire({
        icon: "question",
        title: `Change ${originalLabel} to ${nextLabel}?`,
        text: notes.join(" "),
        showCancelButton: true,
        confirmButtonText: "Save Time",
        cancelButtonText: "Cancel",
        confirmButtonColor: "#4f46e5",
        cancelButtonColor: "#64748b",
        reverseButtons: true,
      });

      if (!result.isConfirmed) {
        return;
      }
    }

    cancelSlotTimeEdit();
    void persistConsultationSlotSettings({
      slots: baseSlots.map((slot) =>
        slot.time === originalTime ? { time: nextSlot.time } : slot
      ),
      // The slot moved, so anything marked unavailable on it moves with it.
      blocked: blockedConsultationSlots.map((entry) =>
        entry.time === originalTime ? { ...entry, time: nextSlot.time } : entry
      ),
      successMessage: `${originalLabel} changed to ${nextLabel} for clients.`,
    });
  };

  return (
    <div className="space-y-4">
      <Card compact>
        <CardHeader
          action={canConfigureConsultationTimes ? (
            <Button type="button" size="sm" onClick={openConsultationTimeModal}>
              Consultation Time
            </Button>
          ) : null}
        >
          <CardTitle>Consultation Requests</CardTitle>
          <CardDescription>Review, approve, and reject consultation requests.</CardDescription>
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
                placeholder="Search consultation..."
                className="w-full rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-3 text-xs outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs outline-none focus:ring-2 focus:ring-indigo-500/20 sm:w-40"
              aria-label="Filter consultations by status"
            >
              {CONSULTATION_STATUS_FILTER_OPTIONS.map((option) => (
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
            emptyMessage={error ? "Unable to load consultation requests." : "No consultation requests."}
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
                    if (canPrev) setCurrentPage((page) => page - 1);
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
                    if (canNext) setCurrentPage((page) => page + 1);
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
        open={!!notesTarget}
        onClose={() => setNotesTarget(null)}
        title="Consultation Notes"
        size="sm"
        footer={
          <Button type="button" variant="secondary" onClick={() => setNotesTarget(null)}>
            Close
          </Button>
        }
      >
        {notesTarget ? (
          <div className="space-y-3">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
              <div>
                <dt className="font-semibold uppercase tracking-wide text-slate-500">Client</dt>
                <dd className="mt-0.5 text-slate-800">{notesTarget.client || "-"}</dd>
              </div>
              <div>
                <dt className="font-semibold uppercase tracking-wide text-slate-500">Service</dt>
                <dd className="mt-0.5 text-slate-800">{notesTarget.service || "-"}</dd>
              </div>
              <div>
                <dt className="font-semibold uppercase tracking-wide text-slate-500">Date</dt>
                <dd className="mt-0.5 text-slate-800">
                  {formatDate(notesTarget.date, undefined, notesTarget.date || "-")}
                </dd>
              </div>
              <div>
                <dt className="font-semibold uppercase tracking-wide text-slate-500">Time</dt>
                <dd className="mt-0.5 text-slate-800">{notesTarget.time || "-"}</dd>
              </div>
            </dl>

            <div>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Notes / Purpose
              </div>
              {/* pre-line so the purpose line and any appended reschedule reason stay
                  on separate lines instead of running together. */}
              <p className="whitespace-pre-line rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800">
                {notesTarget.notes}
              </p>
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={confirmOpen && !!confirmAction}
        onClose={closeConfirmModal}
        title={isRejectConfirmation ? "Reject Consultation" : "Confirm Action"}
        size="sm"
        footer={
          <>
            <Button type="button" variant="secondary" onClick={closeConfirmModal} disabled={!!updatingId}>
              Cancel
            </Button>
            <Button
              type="button"
              variant={isRejectConfirmation ? "danger" : "success"}
              disabled={
                !!updatingId ||
                !confirmAction ||
                !canConfirmDecision ||
                (isRejectConfirmation && rejectReason.trim() === "")
              }
              onClick={async () => {
                const action = confirmAction;
                if (!action || !canConfirmDecision) return;
                const reason = rejectReason.trim();
                if (isRejectConfirmation && reason === "") return;
                setConfirmOpen(false);
                setConfirmAction(null);
                setRejectReason("");
                await onUpdateStatus(action.id, action.status, reason);
              }}
            >
              {isRejectConfirmation ? "Reject and Email Client" : "Confirm"}
            </Button>
          </>
        }
      >
        {canConfirmDecision ? (
          isRejectConfirmation ? (
            <div className="space-y-3">
              <p className="text-sm text-slate-700">
                {confirmAction?.client
                  ? `Reject ${confirmAction.client}'s consultation request?`
                  : "Reject this consultation request?"}
              </p>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Reason for rejection <span className="text-rose-600">*</span>
                </label>
                <textarea
                  value={rejectReason}
                  onChange={(event) => setRejectReason(event.target.value)}
                  rows={4}
                  maxLength={500}
                  autoFocus
                  placeholder="Tell the client why this consultation request cannot proceed..."
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                  <span>
                    {rejectReason.trim() === ""
                      ? "A reason is required."
                      : "The client sees this reason in the email."}
                  </span>
                  <span>{rejectReason.length}/500</span>
                </div>
              </div>

              <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Rejecting emails the client with this reason.
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-700">Approve this consultation request?</p>
          )
        ) : (
          <p className="text-sm text-slate-700">
            {`This consultation request has already been ${String(
              normalizeStatus(confirmTargetRow?.status || "processed")
            ).toLowerCase()} and can no longer be updated.`}
          </p>
        )}
      </Modal>

      <Modal
        open={isRescheduleOpen}
        onClose={closeRescheduleModal}
        title="Reschedule Consultation"
        description="Choose a new date and consultation slot for this client."
        size="md"
      >
        <form onSubmit={onRescheduleSubmit} className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="grid grid-cols-1 gap-3 text-sm md:grid-cols-4">
              <div>
                <div className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Client
                </div>
                <div className="mt-1 text-slate-900">
                  {rescheduleTarget?.clientName || "-"}
                </div>
              </div>
              <div>
                <div className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Service
                </div>
                <div className="mt-1 text-slate-900">
                  {rescheduleTarget?.service || "Consultation"}
                </div>
              </div>
              <div>
                <div className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Current Date
                </div>
                <div className="mt-1 text-slate-900">
                  {rescheduleTarget?.date
                    ? formatDate(rescheduleTarget.date, undefined, rescheduleTarget.date)
                    : "-"}
                </div>
              </div>
              <div>
                <div className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Current Time
                </div>
                <div className="mt-1 text-slate-900">
                  {rescheduleTarget?.time
                    ? toConsultationTimeLabel(rescheduleTarget.time)
                    : "-"}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                New Date
              </label>
              <input
                type="date"
                value={rescheduleForm.date}
                onChange={(event) =>
                  setRescheduleForm((current) => ({
                    ...current,
                    date: event.target.value,
                  }))
                }
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                New Time
              </label>
              <ConsultationSlotPicker
                value={rescheduleForm.time}
                options={availableRescheduleSlots}
                disabled={!rescheduleForm.date}
                loading={slotsLoading}
                onSelect={(slot) =>
                  setRescheduleForm((current) => ({ ...current, time: slot }))
                }
              />
              <p className="mt-1 text-[11px] text-slate-500">
                {!rescheduleForm.date
                  ? "Choose a date to load the available consultation slots."
                  : availableRescheduleSlots.length > 0
                    ? `${availableRescheduleSlots.length} consultation slot${
                        availableRescheduleSlots.length === 1 ? "" : "s"
                      } available.`
                    : hasManagedConsultationSlots
                      ? "All configured consultation times are already booked for the selected date."
                      : "No consultation slots are available for the selected date."}
              </p>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Reason for Reschedule
            </label>
            <textarea
              value={rescheduleForm.reason}
              onChange={(event) =>
                setRescheduleForm((current) => ({
                  ...current,
                  reason: event.target.value,
                }))
              }
              rows={3}
              placeholder="Add the reason for moving this consultation..."
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Rescheduling updates the consultation time and sends it back to pending confirmation.
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={closeRescheduleModal}
              disabled={rescheduling}
              className="inline-flex items-center justify-center rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={rescheduling}
              className="inline-flex items-center justify-center rounded-md bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {rescheduling ? "Saving..." : "Save Schedule"}
            </button>
          </div>
        </form>
      </Modal>

      {canConfigureConsultationTimes ? (
        <Modal
          open={slotModalOpen}
          onClose={closeConsultationTimeModal}
          title="Consultation Time"
          description="Add the time slots clients can book for consultation requests on any date."
          size="lg"
          footer={
            <Button type="button" variant="secondary" onClick={closeConsultationTimeModal} disabled={slotsSaving}>
              {slotsSaving ? "Saving..." : "Close"}
            </Button>
          }
        >
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
              <p className="text-sm font-medium text-slate-800">Client consultation availability</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">
                Add the consultation times you want clients to choose from. These times apply to every consultation
                date. If you leave this list empty, clients keep seeing the default consultation schedule shown
                below. Pick a date to see which of those times are already booked, and use Mark Unavailable to tick
                times clients should not be able to book.
              </p>
              <p className="mt-2 text-xs font-medium text-slate-700">
                Every change here is saved right away and applies to clients immediately.
              </p>
            </div>

            <div className="grid gap-3 md:grid-cols-[minmax(0,1fr),auto]">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Available time</label>
                <input
                  type="time"
                  name="time"
                  value={slotForm.time}
                  onChange={(event) => {
                    setSlotError("");
                    setSlotNotice("");
                    setSlotForm((current) => ({ ...current, time: event.target.value }));
                  }}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex items-end">
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full md:w-auto"
                  onClick={addConsultationTimeSlot}
                  disabled={slotsLoading || slotsSaving}
                >
                  Add Time
                </Button>
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-200">
              <div className="flex flex-col gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3 md:flex-row md:items-end md:justify-between">
                <div>
                  <p className="text-sm font-semibold text-slate-800">
                    {hasManagedConsultationSlots
                      ? "Saved consultation times"
                      : "Default consultation times"}
                  </p>
                  <p className="text-xs text-slate-500">
                    {hasManagedConsultationSlots
                      ? "Clients can book these times on any consultation date. Use Edit to move a time or Archive to take it out and restore it later."
                      : "No custom times saved yet, so clients see this default schedule. Editing or archiving any time saves it as your own list."}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600">
                      {consultationSlotOverview.length} total
                    </span>
                    <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
                      {openSlotCount} open
                    </span>
                    <span className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700">
                      {bookedSlotCount} booked
                    </span>
                    <span className="rounded-full border border-slate-300 bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                      {blockedSlotCount} unavailable
                    </span>
                  </div>
                </div>

                <div className="flex w-full flex-col gap-2 md:w-auto md:flex-row md:items-end">
                  <div className="w-full md:w-44">
                    <label className="mb-1 block text-xs font-semibold text-slate-700">Bookings on</label>
                    <input
                      type="date"
                      value={slotPreviewDate}
                      onChange={(event) => setSlotPreviewDate(event.target.value)}
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>

                  <Button
                    type="button"
                    variant={slotSelectionMode ? "secondary" : "primary"}
                    className="w-full md:w-auto"
                    onClick={toggleSlotSelectionMode}
                    disabled={slotsLoading || slotsSaving}
                  >
                    {slotSelectionMode ? "Cancel Selection" : "Mark Unavailable"}
                  </Button>
                </div>
              </div>

              {slotSelectionMode ? (
                <div className="flex flex-col gap-3 border-b border-indigo-200 bg-indigo-50 px-4 py-3 md:flex-row md:items-end md:justify-between">
                  <div className="text-xs text-indigo-900">
                    <p className="text-sm font-semibold">
                      {selectedSlotTimes.length} time
                      {selectedSlotTimes.length === 1 ? "" : "s"} selected
                    </p>
                    <p className="mt-0.5">
                      Tick every time clients should not be able to book, then choose how far it applies.
                    </p>
                  </div>

                  <div className="flex flex-col gap-2 md:items-end">
                    <div className="flex flex-wrap items-center gap-3 text-xs text-indigo-900">
                      <label className="inline-flex items-center gap-1.5">
                        <input
                          type="radio"
                          name="slot-block-scope"
                          value="date"
                          checked={slotBlockScope === "date"}
                          onChange={() => setSlotBlockScope("date")}
                          className="h-3.5 w-3.5 border-indigo-300 text-indigo-600 focus:ring-indigo-500"
                        />
                        <span>
                          This date only
                          {slotPreviewDate ? ` (${formatDate(slotPreviewDate)})` : ""}
                        </span>
                      </label>
                      <label className="inline-flex items-center gap-1.5">
                        <input
                          type="radio"
                          name="slot-block-scope"
                          value="all"
                          checked={slotBlockScope === "all"}
                          onChange={() => setSlotBlockScope("all")}
                          className="h-3.5 w-3.5 border-indigo-300 text-indigo-600 focus:ring-indigo-500"
                        />
                        <span>All dates</span>
                      </label>
                    </div>

                    <Button
                      type="button"
                      onClick={markSelectedTimesUnavailable}
                      disabled={selectedSlotTimes.length === 0 || slotsSaving}
                    >
                      {slotBlockScope === "all"
                        ? "Mark Unavailable On All Dates"
                        : `Mark Unavailable On ${
                            slotPreviewDate ? formatDate(slotPreviewDate) : "This Date"
                          }`}
                    </Button>
                  </div>
                </div>
              ) : null}

              {slotsLoading ? (
                <div className="px-4 py-6 text-sm text-slate-500">Loading consultation times...</div>
              ) : consultationSlotOverview.length === 0 ? (
                <div className="px-4 py-6 text-sm text-slate-500">
                  No consultation times available yet. Add a time above to make it available to clients on any date.
                </div>
              ) : (
                <div className="max-h-[22rem] space-y-2 overflow-y-auto bg-slate-50/60 px-4 py-3">
                  {consultationSlotOverview.map((slot) => {
                    const booked = slot.bookings.length > 0;
                    const ticked = selectedSlotTimes.includes(slot.time);
                    const timeLabel = toConsultationTimeLabel(slot.time);
                    const editing = slotEditTarget === slot.time;
                    // Only times that are part of the client schedule can be
                    // edited or removed; rows that exist purely because of a
                    // booking or a block have no schedule entry behind them.
                    const canChangeSlot = slot.managed || slot.inClientSchedule;

                    if (editing) {
                      return (
                        <div
                          key={slot.time}
                          className="flex flex-col gap-2 rounded-lg border border-indigo-300 bg-indigo-50/60 px-3 py-2 md:flex-row md:items-center md:justify-between"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="time"
                              value={slotEditValue}
                              onChange={(event) => {
                                setSlotError("");
                                setSlotEditValue(event.target.value);
                              }}
                              className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                            <span className="text-xs text-slate-600">
                              was {timeLabel}
                            </span>
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={cancelSlotTimeEdit}
                              disabled={slotsSaving}
                            >
                              Cancel
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              onClick={saveSlotTimeEdit}
                              disabled={slotsSaving}
                            >
                              Save Time
                            </Button>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={slot.time}
                        className={`flex items-start justify-between gap-3 rounded-lg border px-3 py-2 ${
                          slot.blocked
                            ? "border-slate-300 bg-slate-100"
                            : booked
                              ? "border-rose-200 bg-rose-50/60"
                              : "border-slate-200 bg-white"
                        }`}
                      >
                        <div className="flex min-w-0 items-start gap-3">
                          {slotSelectionMode ? (
                            <input
                              type="checkbox"
                              checked={ticked}
                              onChange={() => toggleSlotSelection(slot.time)}
                              aria-label={`Select ${timeLabel}`}
                              className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                            />
                          ) : null}

                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p
                                className={`text-sm font-medium ${
                                  slot.blocked ? "text-slate-500 line-through" : "text-slate-800"
                                }`}
                              >
                                {timeLabel}
                              </p>
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                                  slot.blocked
                                    ? "border-slate-300 bg-white text-slate-600"
                                    : booked
                                      ? "border-rose-200 bg-white text-rose-700"
                                      : "border-emerald-200 bg-white text-emerald-700"
                                }`}
                              >
                                {slot.blocked
                                  ? slot.blockedForAllDates
                                    ? "Unavailable - all dates"
                                    : "Unavailable"
                                  : booked
                                    ? "Booked"
                                    : "Open"}
                              </span>
                              {!slot.inClientSchedule ? (
                                <span className="rounded-full border border-amber-200 bg-white px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700">
                                  Not in schedule
                                </span>
                              ) : null}
                            </div>
                            <p className="mt-1 text-xs text-slate-500">
                              {booked
                                ? slot.bookings
                                    .map(
                                      (booking) =>
                                        `${booking.clientName} - ${booking.service} (${booking.status})`
                                    )
                                    .join(", ")
                                : slot.blocked
                                  ? slot.blockedForAllDates
                                    ? "Clients cannot book this time on any date."
                                    : `Clients cannot book this time on ${formatDate(slotPreviewDate)}.`
                                  : !slotPreviewDate
                                    ? "Applies to all dates"
                                    : `Applies to all dates - open on ${formatDate(slotPreviewDate)}`}
                            </p>
                            {slot.blocked && booked ? (
                              <p className="mt-1 text-xs font-medium text-rose-700">
                                This time was booked before it was marked unavailable.
                              </p>
                            ) : null}
                          </div>
                        </div>

                        {slotSelectionMode ? null : (
                          <div className="flex shrink-0 items-center gap-2">
                            {slot.blocked ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                onClick={() => allowConsultationTime(slot)}
                                disabled={slotsSaving}
                              >
                                Allow
                              </Button>
                            ) : null}

                            {canChangeSlot ? (
                              <>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="secondary"
                                  title={`Change ${timeLabel}`}
                                  onClick={() => startEditingSlotTime(slot)}
                                  disabled={slotsSaving}
                                >
                                  Edit
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="secondary"
                                  title={`Archive ${timeLabel} so it can be restored later`}
                                  onClick={() => archiveConsultationTimeSlot(slot)}
                                  disabled={slotsSaving}
                                >
                                  Archive
                                </Button>
                              </>
                            ) : null}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {archivedConsultationSlots.length > 0 ? (
              <div className="overflow-hidden rounded-xl border border-slate-200">
                <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-800">Archived times</p>
                    <p className="text-xs text-slate-500">
                      Kept out of the client schedule. Restore a time to make it bookable again.
                    </p>
                  </div>
                  <span className="rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600">
                    {archivedConsultationSlots.length} archived
                  </span>
                </div>

                <div className="max-h-56 space-y-2 overflow-y-auto bg-slate-50/60 px-4 py-3">
                  {archivedConsultationSlots.map((slot) => (
                    <div
                      key={slot.time}
                      className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-600">
                          {toConsultationTimeLabel(slot.time)}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          Clients cannot book this time until you restore it.
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => restoreArchivedTimeSlot(slot)}
                          disabled={slotsSaving}
                        >
                          Restore
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="danger"
                          onClick={() => deleteArchivedTimeSlot(slot)}
                          disabled={slotsSaving}
                        >
                          Delete
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {blockedSlotSummary.length > 0 ? (
              <div className="overflow-hidden rounded-xl border border-slate-200">
                <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
                  <p className="text-sm font-semibold text-slate-800">Times marked unavailable</p>
                  <p className="text-xs text-slate-500">
                    Clients cannot book these times. A time blocked on one date stays bookable on
                    every other date.
                  </p>
                </div>

                <div className="max-h-56 space-y-2 overflow-y-auto bg-slate-50/60 px-4 py-3">
                  {blockedSlotSummary.map((group) => (
                    <div
                      key={group.date}
                      className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 md:flex-row md:items-start md:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-medium text-slate-800">{group.label}</p>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                              group.allDates
                                ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                                : "border-slate-200 bg-slate-50 text-slate-600"
                            }`}
                          >
                            {group.allDates ? "All dates" : "This date only"}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-600">
                          {group.times.map(toConsultationTimeLabel).join(", ")}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {group.allDates ? null : (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            onClick={() => setSlotPreviewDate(group.date)}
                            disabled={slotsSaving}
                          >
                            View Date
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => allowBlockedSlotGroup(group)}
                          disabled={slotsSaving}
                        >
                          Allow All
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

