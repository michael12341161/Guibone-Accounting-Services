import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Download, Search } from "lucide-react";
import { jsPDF } from "jspdf";
import * as XLSX from "xlsx";
import { AUTO_REFRESH_INTERVAL_MS } from "../../components/auto/autoRefreshConfig";
import { Button } from "../../components/UI/buttons";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/UI/card";
import PieChart from "../../components/charts/PieChart";
import Barchart from "../../components/charts/Barchart";
import { DataTable } from "../../components/UI/table";
import { api } from "../../services/api";
import { firstNonEmptyString, readBracketMetaValue } from "../../utils/descriptionMeta";
import { showSuccessToast, useErrorToastState } from "../../utils/feedback";

const CLIENT_APPROVAL_COLORS = {
  Approved: "#10b981",
  Pending: "#f59e0b",
  Rejected: "#f43f5e",
  Other: "#94a3b8",
};

const TASK_STATUS_COLORS = {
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

const ALL_WORK_EMPLOYEES = "all";
const ALL_WORK_STATUSES = "all";

const ROLE_COLORS = {
  Admin: "#6366f1",
  Secretary: "#0ea5e9",
  Accountant: "#10b981",
  Other: "#94a3b8",
};

const APPOINTMENT_STATUS_COLORS = {
  Approved: "#10b981",
  Pending: "#f59e0b",
  Declined: "#f43f5e",
  Completed: "#0ea5e9",
  Other: "#94a3b8",
};

const PAYMENT_STATUS_COLORS = {
  Paid: "#10b981",
  Processing: "#0ea5e9",
  Penalty: "#f43f5e",
  Pending: "#f59e0b",
  Other: "#94a3b8",
};

const MONTHLY_REGISTRATION_BAR_COLORS = {
  Other: "#4f46e5",
};

const RANGE_OPTIONS = [
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "90d", label: "Last 90 days" },
  { value: "all", label: "All time" },
];

const REPORT_VIEWS = [
  { value: "works", label: "Total Works" },
  { value: "doneTasks", label: "Total Done Tasks" },
  { value: "pendingTasks", label: "Total Pending Tasks" },
  { value: "appointments", label: "Total Appointment" },
  { value: "consultations", label: "Total Consultation" },
  { value: "workload", label: "Accountant Workload" },
  { value: "pendingPayments", label: "Total Pending Payment" },
  { value: "penaltyPayments", label: "Total Penalty" },
  { value: "paidPayments", label: "Total Paid" },
  { value: "processingPayments", label: "Total Processing Payment" },
  { value: "clients", label: "Total Clients" },
  { value: "employees", label: "Total Employees" },
  { value: "registrations", label: "Total Client Registrations" },
];

const TASK_STATUS_REPORTS = {
  doneTasks: {
    status: "Completed",
    displayStatus: "Done",
    title: "Total Done Tasks",
    description: "Tasks marked done in the selected report window.",
    emptyMessage: "No done tasks in the selected range.",
  },
  pendingTasks: {
    status: "Not Started",
    displayStatus: "Pending",
    title: "Total Pending Tasks",
    description: "Tasks still pending in the selected report window.",
    emptyMessage: "No pending tasks in the selected range.",
  },
};

const PAYMENT_STATUS_REPORTS = {
  pendingPayments: {
    status: "Pending",
    title: "Total Pending Payment",
    description: "Payments still pending in the selected report window.",
    emptyMessage: "No pending payments in the selected range.",
  },
  penaltyPayments: {
    status: "Penalty",
    title: "Total Penalty",
    description: "Payments currently marked as penalty in the selected report window.",
    emptyMessage: "No penalty payments in the selected range.",
  },
  paidPayments: {
    status: "Paid",
    title: "Total Paid",
    description: "Payments marked paid in the selected report window.",
    emptyMessage: "No paid payments in the selected range.",
  },
  processingPayments: {
    status: "Processing",
    title: "Total Processing Payment",
    description: "Payments still processing in the selected report window.",
    emptyMessage: "No processing payments in the selected range.",
  },
};

const WORK_STATUS_OPTIONS = [
  { value: ALL_WORK_STATUSES, label: "All statuses" },
  { value: "Completed", label: "Completed" },
  { value: "In Progress", label: "In Progress" },
  { value: "Not Started", label: "Not Started" },
  { value: "Incomplete", label: "Incomplete" },
  { value: "Overdue", label: "Overdue" },
  { value: "Declined", label: "Declined" },
];

const EXPORT_FORMATS = [
  { value: "csv", label: "CSV" },
  { value: "excel", label: "Excel (.xlsx)" },
  { value: "pdf", label: "PDF" },
];

const CHART_PALETTE = [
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

const PAGE_SIZE = 10;

function parseDateValue(value) {
  const raw = String(value || "").trim();
  if (!raw) return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const parsed = new Date(`${raw}T00:00:00`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatDate(value) {
  const parsed = value instanceof Date ? value : parseDateValue(value);
  if (!parsed) return "-";

  return parsed.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function formatTime(value) {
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

function startOfDay(dateValue) {
  return new Date(dateValue.getFullYear(), dateValue.getMonth(), dateValue.getDate());
}

function getRangeStart(range) {
  if (range === "all") return null;

  const today = startOfDay(new Date());
  const next = new Date(today);
  if (range === "7d") {
    next.setDate(next.getDate() - 7);
    return next;
  }
  if (range === "90d") {
    next.setDate(next.getDate() - 90);
    return next;
  }

  next.setDate(next.getDate() - 30);
  return next;
}

function matchesRange(value, range) {
  if (range === "all") return true;
  const parsed = parseDateValue(value);
  const rangeStart = getRangeStart(range);
  if (!parsed || !rangeStart) return false;
  return parsed >= rangeStart;
}

function normalizeTaskStatus(statusRaw) {
  const status = String(statusRaw || "").trim().toLowerCase();

  if (status === "completed" || status === "done") return "Completed";
  if (status === "in progress" || status === "started") return "In Progress";
  if (status === "incomplete") return "Incomplete";
  if (status === "overdue") return "Overdue";
  if (status === "declined" || status === "cancelled" || status === "canceled") return "Declined";
  if (status === "not started" || status === "pending" || status === "") return "Not Started";

  return statusRaw ? String(statusRaw) : "Other";
}

function normalizeAppointmentStatus(statusRaw) {
  const status = String(statusRaw || "").trim().toLowerCase();

  if (status === "approved" || status === "active" || status === "in progress" || status === "confirmed") {
    return "Approved";
  }
  if (status === "reject" || status === "rejected" || status === "declined" || status === "cancelled" || status === "canceled") {
    return "Declined";
  }
  if (status === "completed" || status === "done") return "Completed";
  if (status === "pending" || status === "") return "Pending";

  return statusRaw ? String(statusRaw) : "Other";
}

function normalizePaymentStatus(statusRaw) {
  const raw = String(statusRaw || "").trim();
  const status = raw.toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");

  if (status === "paid") return "Paid";
  if (status === "processing") return "Processing";
  if (status === "penalty") return "Penalty";
  if (status === "due today" || status === "duetoday") return "Due Today";
  if (status === "last day extension" || status === "lastdayextension") return "Last Day Extension";
  if (status === "reject" || status === "rejected" || status === "declined") return "Reject";
  if (status === "pending" || status === "not started" || status === "") return "Pending";

  return raw || "Other";
}

function isTaskClosed(task) {
  return normalizeTaskStatus(task?.status) === "Completed";
}

function normalizeRoleLabel(user) {
  const role = firstNonEmptyString(user?.role, user?.Role, user?.role_name, user?.Role_name).toLowerCase();
  const roleId = Number(user?.role_id ?? user?.Role_id ?? user?.Role_ID ?? user?.roleId ?? 0);
  if (role.includes("admin") || roleId === 1) return "Admin";
  if (role.includes("secretary") || roleId === 2) return "Secretary";
  if (role.includes("accountant") || roleId === 3) return "Accountant";
  if (role.includes("client") || roleId === 4) return "Client";
  return "Other";
}

function normalizeApprovalLabel(client) {
  const status = String(client?.approval_status || client?.status || "").trim().toLowerCase();
  if (status.includes("approved") || status === "active") return "Approved";
  if (status.includes("reject") || status.includes("declined")) return "Rejected";
  if (status.includes("pending") || status === "") return "Pending";
  return "Other";
}

function joinPersonName(parts) {
  return parts.filter(Boolean).join(" ").trim() || "—";
}

function composePersonName(parts) {
  return parts
    .map((part) => String(part ?? "").trim())
    .filter(Boolean)
    .join(" ")
    .trim();
}

function normalizeReportValue(value, fallback = "-") {
  const normalized = String(value ?? "").trim();
  if (!normalized || normalized === "--" || normalized === "—" || normalized === "â€”") {
    return fallback;
  }
  return normalized;
}

function resolveClientDisplayName(client) {
  const composedName = composePersonName([
    client?.first_name || client?.First_name || client?.First_Name,
    client?.middle_name || client?.Middle_name || client?.Middle_Name,
    client?.last_name || client?.Last_name || client?.Last_Name,
  ]);

  return normalizeReportValue(
    firstNonEmptyString(
      client?.client_name,
      client?.Client_name,
      composedName,
      client?.username,
      client?.email,
      client?.user_email,
      client?.Email
    ),
    `Client #${client?.id ?? client?.client_id ?? client?.Client_ID ?? "?"}`
  );
}

function resolveClientEmail(client) {
  return normalizeReportValue(
    firstNonEmptyString(client?.email, client?.Email, client?.user_email, client?.User_email)
  );
}

function resolveClientBusinessName(client) {
  return normalizeReportValue(
    firstNonEmptyString(
      client?.business_name,
      client?.Business_Name,
      client?.business_trade_name,
      client?.business_brand,
      client?.business_type,
      client?.Business_type
    )
  );
}

function resolveEmployeeDisplayName(user) {
  const profileName = composePersonName([
    user?.first_name || user?.First_name || user?.First_Name,
    user?.middle_name || user?.Middle_name || user?.Middle_Name,
    user?.last_name || user?.Last_name || user?.Last_Name,
  ]);
  const employeeName = composePersonName([
    user?.employee_first_name,
    user?.employee_middle_name,
    user?.employee_last_name,
  ]);

  return normalizeReportValue(
    firstNonEmptyString(profileName, employeeName, user?.username, user?.email, user?.Email),
    `User #${user?.id ?? user?.user_id ?? user?.User_ID ?? "?"}`
  );
}

function resolveEmployeeUsername(user) {
  return normalizeReportValue(firstNonEmptyString(user?.username, user?.Username));
}

function resolveEmployeeEmail(user) {
  return normalizeReportValue(firstNonEmptyString(user?.email, user?.Email, user?.user_email, user?.User_email));
}

function resolveEmployeeRole(user) {
  const normalizedRole = normalizeRoleLabel(user);
  if (normalizedRole !== "Other") {
    return normalizedRole;
  }

  return normalizeReportValue(firstNonEmptyString(user?.role, user?.Role, user?.role_name, user?.Role_name), "Other");
}

function resolveUserId(user) {
  const id = Number(user?.id ?? user?.user_id ?? user?.User_ID ?? user?.User_id ?? 0);
  return Number.isFinite(id) && id > 0 ? String(id) : "";
}

function resolveTaskAssigneeId(task) {
  const id = Number(task?.accountant_id ?? task?.User_ID ?? task?.user_id ?? 0);
  return Number.isFinite(id) && id > 0 ? String(id) : "";
}

function resolveTaskAssigneeName(task, employeeNameById = new Map()) {
  const id = resolveTaskAssigneeId(task);
  const employeeName = id ? employeeNameById.get(id) : "";
  return normalizeReportValue(
    firstNonEmptyString(employeeName, task?.accountant_name, task?.assigned_to, task?.assignee_name),
    "Unassigned"
  );
}

function resolveTaskEmployeeFilterValue(task) {
  const id = resolveTaskAssigneeId(task);
  if (id) return `id:${id}`;

  const name = resolveTaskAssigneeName(task);
  if (name === "Unassigned") return "unassigned";
  return `name:${name.toLowerCase()}`;
}

function buildTaskReportRows(taskList, employeeNameById = new Map(), statusLabelByTask = null) {
  return taskList.map((task, idx) => ({
    id: String(task?.id ?? task?.task_id ?? `task-${idx}`),
    task: task?.title || task?.name || "-",
    client: task?.client_name || "-",
    service: task?.service_name || task?.service || "-",
    status: typeof statusLabelByTask === "function" ? statusLabelByTask(task) : normalizeTaskStatus(task?.status),
    due: formatDate(task?.due_date || task?.deadline),
    assignee: resolveTaskAssigneeName(task, employeeNameById),
  }));
}

function resolvePaymentStatus(appointment) {
  const payment = appointment?.payment && typeof appointment.payment === "object" ? appointment.payment : {};
  return normalizePaymentStatus(
    firstNonEmptyString(
      appointment?.payment_status_name,
      appointment?.payment_status,
      payment?.status_name,
      payment?.status
    )
  );
}

function resolvePaymentDate(appointment) {
  const payment = appointment?.payment && typeof appointment.payment === "object" ? appointment.payment : {};
  return firstNonEmptyString(
    appointment?.payment_date,
    payment?.date,
    appointment?.date,
    appointment?.Date,
    appointment?.created_at,
    appointment?.createdAt
  );
}

function buildPaymentReportRows(appointmentsForReport) {
  return appointmentsForReport.map((appointment, idx) => {
    const payment = appointment?.payment && typeof appointment.payment === "object" ? appointment.payment : {};
    const appointmentId = appointment?.Appointment_ID ?? appointment?.appointment_id ?? appointment?.id ?? idx;

    return {
      id: String(payment?.id ?? `payment-${appointmentId}-${idx}`),
      client: appointment?.client_name || appointment?.Client_name || "-",
      service: appointment?.service_name || appointment?.service || appointment?.Name || "Appointment",
      appointmentDate: formatDate(appointment?.date || appointment?.Date),
      paymentDate: formatDate(resolvePaymentDate(appointment)),
      method: normalizeReportValue(
        firstNonEmptyString(appointment?.payment_method_name, payment?.payment_method_name),
        "-"
      ),
      reference: normalizeReportValue(
        firstNonEmptyString(appointment?.payment_reference_number, payment?.reference_number),
        "-"
      ),
      status: resolvePaymentStatus(appointment),
    };
  });
}

function safeFilenamePart(value) {
  return String(value || "report")
    .replace(/[/\\?%*:|"<>]/g, "-")
    .replace(/\s+/g, "-")
    .slice(0, 72);
}

function csvEscape(value) {
  const normalized = String(value ?? "");
  if (/[",\n]/.test(normalized)) {
    return `"${normalized.replace(/"/g, "\"\"")}"`;
  }
  return normalized;
}

function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function exportRowsToCsv(filename, columnDefs, rows) {
  const header = columnDefs.map((c) => csvEscape(c.header)).join(",");
  const body = rows
    .map((row) => columnDefs.map((c) => csvEscape(row[c.key])).join(","))
    .join("\n");
  const csv = `${header}\n${body}`;
  downloadBlob(filename, new Blob([csv], { type: "text/csv;charset=utf-8;" }));
}

function exportRowsToExcel(filename, columnDefs, rows) {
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

function exportRowsToPdf(filename, title, columnDefs, rows) {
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

export default function AdminReports() {
  const [range, setRange] = useState("30d");
  const [reportView, setReportView] = useState("works");
  const [workEmployeeFilter, setWorkEmployeeFilter] = useState(ALL_WORK_EMPLOYEES);
  const [workStatusFilter, setWorkStatusFilter] = useState(ALL_WORK_STATUSES);
  const [isWorkEmployeePickerOpen, setIsWorkEmployeePickerOpen] = useState(false);
  const [workEmployeeSearch, setWorkEmployeeSearch] = useState("");
  const [exportFormat, setExportFormat] = useState("csv");
  const [tasks, setTasks] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [consultations, setConsultations] = useState([]);
  const [users, setUsers] = useState([]);
  const [clients, setClients] = useState([]);
  const [, setError] = useErrorToastState("");
  const [currentPage, setCurrentPage] = useState(1);
  const workEmployeePickerRef = useRef(null);

  const loadReports = useCallback(async ({ silent } = { silent: false }) => {
    try {
      setError("");

      const [tasksRes, appointmentsRes, schedulingRes, usersRes, clientsRes] = await Promise.all([
        api.get("task_list.php"),
        api.get("appointment_list.php"),
        api.get("scheduling_list.php").catch(() => null),
        api.get("user_list.php"),
        api.get("client_list.php", { params: { exclude_unapproved_self_signup: 1 } }).catch(() => null),
      ]);

      setTasks(Array.isArray(tasksRes?.data?.tasks) ? tasksRes.data.tasks : []);
      setAppointments(Array.isArray(appointmentsRes?.data?.appointments) ? appointmentsRes.data.appointments : []);
      const schedulingList = schedulingRes?.data?.rows ?? schedulingRes?.data?.scheduling ?? schedulingRes?.data ?? [];
      setConsultations(Array.isArray(schedulingList) ? schedulingList : []);
      setUsers(Array.isArray(usersRes?.data?.users) ? usersRes.data.users : []);
      setClients(Array.isArray(clientsRes?.data?.clients) ? clientsRes.data.clients : []);
    } catch (requestError) {
      setError(requestError?.response?.data?.message || requestError?.message || "Unable to load admin reports.");
      if (!silent) {
        setTasks([]);
        setAppointments([]);
        setConsultations([]);
        setUsers([]);
        setClients([]);
      }
    }
  }, [setError]);

  useEffect(() => {
    void loadReports({ silent: false });

    const intervalId = window.setInterval(() => {
      void loadReports({ silent: true });
    }, AUTO_REFRESH_INTERVAL_MS);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [loadReports]);

  useEffect(() => {
    if (!isWorkEmployeePickerOpen) return undefined;

    const handlePointerDown = (event) => {
      if (workEmployeePickerRef.current?.contains(event.target)) return;
      setIsWorkEmployeePickerOpen(false);
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setIsWorkEmployeePickerOpen(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isWorkEmployeePickerOpen]);

  useEffect(() => {
    if (reportView !== "works") {
      setIsWorkEmployeePickerOpen(false);
      setWorkEmployeeSearch("");
    }
  }, [reportView]);

  const filteredTasks = useMemo(() => {
    return (Array.isArray(tasks) ? tasks : []).filter((task) =>
      matchesRange(task?.due_date || task?.deadline || task?.created_at || task?.createdAt, range)
    );
  }, [range, tasks]);

  const filteredAppointments = useMemo(() => {
    return (Array.isArray(appointments) ? appointments : []).filter((appointment) =>
      matchesRange(appointment?.date || appointment?.Date, range)
    );
  }, [appointments, range]);

  const filteredPaymentAppointments = useMemo(() => {
    return (Array.isArray(appointments) ? appointments : []).filter((appointment) =>
      matchesRange(resolvePaymentDate(appointment), range)
    );
  }, [appointments, range]);

  const filteredConsultations = useMemo(() => {
    return (Array.isArray(consultations) ? consultations : []).filter((row) => {
      const dateRaw = row?.Date ?? row?.date ?? "";
      const dateStr = dateRaw ? String(dateRaw).slice(0, 10) : "";
      return matchesRange(dateStr, range);
    });
  }, [consultations, range]);

  const openTasks = useMemo(
    () => filteredTasks.filter((task) => !isTaskClosed(task)),
    [filteredTasks]
  );

  const teamMembers = useMemo(
    () =>
      (Array.isArray(users) ? users : []).filter((user) => {
        const roleLabel = normalizeRoleLabel(user);
        return roleLabel !== "Client" && roleLabel !== "Admin";
      }),
    [users]
  );

  const employeeNameById = useMemo(() => {
    const names = new Map();
    teamMembers.forEach((user) => {
      const id = resolveUserId(user);
      if (id) {
        names.set(id, resolveEmployeeDisplayName(user));
      }
    });
    return names;
  }, [teamMembers]);

  const workEmployeeOptions = useMemo(() => {
    const optionsByValue = new Map();

    teamMembers.forEach((user) => {
      const id = resolveUserId(user);
      if (!id) return;
      optionsByValue.set(`id:${id}`, {
        value: `id:${id}`,
        label: resolveEmployeeDisplayName(user),
      });
    });

    filteredTasks.forEach((task) => {
      const value = resolveTaskEmployeeFilterValue(task);
      if (!optionsByValue.has(value)) {
        optionsByValue.set(value, {
          value,
          label: resolveTaskAssigneeName(task, employeeNameById),
        });
      }
    });

    return [
      { value: ALL_WORK_EMPLOYEES, label: "All employees" },
      ...Array.from(optionsByValue.values()).sort((left, right) => left.label.localeCompare(right.label)),
    ];
  }, [employeeNameById, filteredTasks, teamMembers]);

  const selectedWorkEmployeeLabel = useMemo(() => {
    return workEmployeeOptions.find((option) => option.value === workEmployeeFilter)?.label ?? "All employees";
  }, [workEmployeeFilter, workEmployeeOptions]);

  const visibleWorkEmployeeOptions = useMemo(() => {
    const query = workEmployeeSearch.trim().toLowerCase();
    if (!query) return workEmployeeOptions;
    return workEmployeeOptions.filter((option) => option.label.toLowerCase().includes(query));
  }, [workEmployeeOptions, workEmployeeSearch]);

  const workReportTasks = useMemo(() => {
    return filteredTasks.filter((task) => {
      const matchesEmployee =
        workEmployeeFilter === ALL_WORK_EMPLOYEES ||
        resolveTaskEmployeeFilterValue(task) === workEmployeeFilter;
      const matchesStatus =
        workStatusFilter === ALL_WORK_STATUSES ||
        normalizeTaskStatus(task?.status) === workStatusFilter;
      return matchesEmployee && matchesStatus;
    });
  }, [filteredTasks, workEmployeeFilter, workStatusFilter]);

  const clientsRegisteredInRange = useMemo(() => {
    return (Array.isArray(clients) ? clients : []).filter((client) =>
      matchesRange(client?.registered_at || client?.registeredAt || client?.created_at || client?.createdAt, range)
    );
  }, [clients, range]);

  const taskStatusBreakdown = useMemo(() => {
    const counts = {
      Completed: 0,
      "In Progress": 0,
      "Not Started": 0,
      Incomplete: 0,
      Overdue: 0,
      Declined: 0,
      Other: 0,
    };

    workReportTasks.forEach((task) => {
      const label = normalizeTaskStatus(task?.status);
      counts[label] = (counts[label] || 0) + 1;
    });

    return Object.entries(counts)
      .filter(([, value]) => value > 0)
      .map(([name, value]) => ({ name, value }));
  }, [workReportTasks]);

  const appointmentStatusBreakdown = useMemo(() => {
    const counts = { Approved: 0, Pending: 0, Declined: 0, Completed: 0, Other: 0 };

    filteredAppointments.forEach((appointment) => {
      const label = normalizeAppointmentStatus(appointment?.status);
      counts[label] = (counts[label] || 0) + 1;
    });

    return Object.entries(counts)
      .filter(([, value]) => value > 0)
      .map(([name, value]) => ({ name, value }));
  }, [filteredAppointments]);

  const consultationStatusBreakdown = useMemo(() => {
    const counts = { Approved: 0, Pending: 0, Declined: 0, Completed: 0, Other: 0 };

    filteredConsultations.forEach((row) => {
      const statusRaw = row?.Status ?? row?.status ?? row?.Status_name ?? row?.status_name ?? "";
      const label = normalizeAppointmentStatus(statusRaw);
      counts[label] = (counts[label] || 0) + 1;
    });

    return Object.entries(counts)
      .filter(([, value]) => value > 0)
      .map(([name, value]) => ({ name, value }));
  }, [filteredConsultations]);

  const accountantWorkload = useMemo(() => {
    const counts = new Map();
    openTasks.forEach((task) => {
      const assignee = String(task?.accountant_name || "").trim() || `Accountant #${task?.accountant_id || "?"}`;
      counts.set(assignee, (counts.get(assignee) || 0) + 1);
    });

    return Array.from(counts.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((left, right) => right.value - left.value)
      .slice(0, 12);
  }, [openTasks]);

  const clientApprovalBreakdown = useMemo(() => {
    const counts = { Approved: 0, Pending: 0, Rejected: 0, Other: 0 };

    (Array.isArray(clients) ? clients : []).forEach((client) => {
      const label = normalizeApprovalLabel(client);
      counts[label] = (counts[label] || 0) + 1;
    });

    return Object.entries(counts)
      .filter(([, value]) => value > 0)
      .map(([name, value]) => ({ name, value }));
  }, [clients]);

  const employeeRoleBreakdown = useMemo(() => {
    const counts = { Admin: 0, Secretary: 0, Accountant: 0, Other: 0 };

    teamMembers.forEach((user) => {
      const label = normalizeRoleLabel(user);
      if (counts[label] === undefined) {
        counts.Other += 1;
      } else {
        counts[label] += 1;
      }
    });

    return Object.entries(counts)
      .filter(([, value]) => value > 0)
      .map(([name, value]) => ({ name, value }));
  }, [teamMembers]);

  const registrationByMonthInRange = useMemo(() => {
    const map = new Map();
    clientsRegisteredInRange.forEach((client) => {
      const parsed = parseDateValue(client?.registered_at || client?.registeredAt || client?.created_at || client?.createdAt);
      if (!parsed) return;
      const key = `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, "0")}`;
      map.set(key, (map.get(key) || 0) + 1);
    });

    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, value]) => {
        const labelDate = parseDateValue(`${key}-01`);
        return {
          name: labelDate
            ? labelDate.toLocaleDateString(undefined, { month: "short", year: "numeric" })
            : key,
          value,
        };
      });
  }, [clientsRegisteredInRange]);

  const workloadColors = useMemo(() => {
    const colors = {};
    accountantWorkload.forEach((item, index) => {
      colors[item.name] = CHART_PALETTE[index % CHART_PALETTE.length];
    });
    colors.Other = "#94a3b8";
    return colors;
  }, [accountantWorkload]);

  const registrationBarColors = useMemo(() => {
    const colors = {};
    registrationByMonthInRange.forEach((item, index) => {
      colors[item.name] = CHART_PALETTE[index % CHART_PALETTE.length];
    });
    colors.Other = MONTHLY_REGISTRATION_BAR_COLORS.Other;
    return colors;
  }, [registrationByMonthInRange]);

  const reportTable = useMemo(() => {
    const taskStatusReport = TASK_STATUS_REPORTS[reportView];
    if (taskStatusReport) {
      const columns = [
        { key: "task", header: "Task" },
        { key: "client", header: "Client" },
        { key: "service", header: "Service" },
        { key: "status", header: "Status" },
        { key: "due", header: "Due Date" },
        { key: "assignee", header: "Assigned To" },
      ];
      const matchingTasks = filteredTasks.filter(
        (task) => normalizeTaskStatus(task?.status) === taskStatusReport.status
      );
      return {
        title: taskStatusReport.title,
        description: taskStatusReport.description,
        columns,
        rows: buildTaskReportRows(matchingTasks, employeeNameById, () => taskStatusReport.displayStatus),
        emptyMessage: taskStatusReport.emptyMessage,
      };
    }

    const paymentStatusReport = PAYMENT_STATUS_REPORTS[reportView];
    if (paymentStatusReport) {
      const columns = [
        { key: "client", header: "Client" },
        { key: "service", header: "Service" },
        { key: "appointmentDate", header: "Appointment Date" },
        { key: "paymentDate", header: "Payment Date" },
        { key: "method", header: "Method" },
        { key: "reference", header: "Reference" },
        { key: "status", header: "Payment Status" },
      ];
      const matchingPayments = filteredPaymentAppointments.filter(
        (appointment) => resolvePaymentStatus(appointment) === paymentStatusReport.status
      );
      return {
        title: paymentStatusReport.title,
        description: paymentStatusReport.description,
        columns,
        rows: buildPaymentReportRows(matchingPayments),
        emptyMessage: paymentStatusReport.emptyMessage,
      };
    }

    if (reportView === "works") {
      const columns = [
        { key: "task", header: "Task" },
        { key: "client", header: "Client" },
        { key: "service", header: "Service" },
        { key: "status", header: "Status" },
        { key: "due", header: "Due Date" },
        { key: "assignee", header: "Assigned To" },
      ];
      const rows = workReportTasks.map((task, idx) => ({
        id: String(task?.id ?? task?.task_id ?? `w-${idx}`),
        task: task?.title || task?.name || "—",
        client: task?.client_name || "—",
        service: task?.service_name || task?.service || "—",
        status: normalizeTaskStatus(task?.status),
        due: formatDate(task?.due_date || task?.deadline),
        assignee: resolveTaskAssigneeName(task, employeeNameById),
      }));
      return {
        title: "Total Works",
        description: "Task status mix and employee work records in the selected report window.",
        columns,
        rows,
        emptyMessage: "No work records match the selected filters.",
      };
    }

    if (reportView === "appointments") {
      const columns = [
        { key: "client", header: "Client" },
        { key: "service", header: "Service" },
        { key: "date", header: "Date" },
        { key: "status", header: "Status" },
        { key: "notes", header: "Notes" },
      ];
      const rows = filteredAppointments.map((a, idx) => ({
        id: String(a?.id ?? a?.appointment_id ?? `a-${idx}`),
        client: a?.client_name || a?.Client_name || "—",
        service: a?.service_name || a?.service || a?.Name || "—",
        date: formatDate(a?.date || a?.Date),
        status: normalizeAppointmentStatus(a?.status),
        notes: String(a?.notes || a?.description || "").slice(0, 200) || "—",
      }));
      return {
        title: "Total Appointment",
        description: "Appointment status mix and appointment list in the selected window.",
        columns,
        rows: rows.map((currentRow, idx) => {
          const record = filteredAppointments[idx] ?? {};
          const description = String(record?.Description ?? record?.description ?? "");
          const service = firstNonEmptyString(
            record?.service_name,
            record?.service,
            readBracketMetaValue(description, "Service"),
            record?.Name
          );
          const notes = firstNonEmptyString(record?.notes, record?.Notes, readBracketMetaValue(description, "Notes"));

          return {
            ...currentRow,
            client: record?.client_name || record?.Client_name || "-",
            service: service || "-",
            notes: notes ? notes.slice(0, 200) : "-",
          };
        }),
        emptyMessage: "No appointment activity in the selected range.",
      };
    }

    if (reportView === "consultations") {
      const columns = [
        { key: "client", header: "Client" },
        { key: "title", header: "Title / Service" },
        { key: "date", header: "Date" },
        { key: "time", header: "Time" },
        { key: "status", header: "Status" },
      ];
      const rows = filteredConsultations.map((row, idx) => {
        const dateRaw = row?.Date ?? row?.date ?? "";
        const dateStr = dateRaw ? String(dateRaw).slice(0, 10) : "";
        const timeRaw = row?.Time ?? row?.time ?? "";
        const timeStr = timeRaw ? String(timeRaw).slice(0, 8) : "—";
        const statusRaw = row?.Status ?? row?.status ?? "";
        return {
          id: String(row?.Scheduling_ID ?? row?.scheduling_id ?? row?.id ?? `c-${idx}`),
          client: row?.Client_name ?? row?.client_name ?? "—",
          title: row?.Name ?? row?.title ?? row?.Title ?? "Consultation",
          date: dateStr ? formatDate(dateStr) : "—",
          time: timeStr,
          status: normalizeAppointmentStatus(statusRaw),
        };
      });
      return {
        title: "Total Consultation",
        description: "Consultation status mix and scheduling list in the selected window.",
        columns,
        rows: rows.map((currentRow, idx) => {
          const record = filteredConsultations[idx] ?? {};
          const description = String(record?.Description ?? record?.description ?? "");
          const dateRaw = record?.Date ?? record?.date ?? "";
          const dateStr = dateRaw ? String(dateRaw).slice(0, 10) : "";
          const timeRaw = firstNonEmptyString(record?.Time, record?.time, readBracketMetaValue(description, "Time"));
          const title = firstNonEmptyString(
            record?.Consultation_Service,
            record?.consultation_service,
            record?.service_name,
            record?.service,
            readBracketMetaValue(description, "Service"),
            record?.Name,
            record?.title,
            record?.Title,
            readBracketMetaValue(description, "Type")
          );

          return {
            ...currentRow,
            client: record?.Client_name ?? record?.client_name ?? "-",
            title: title || "Consultation",
            date: dateStr ? formatDate(dateStr) : "-",
            time: formatTime(timeRaw),
          };
        }),
        emptyMessage: "No consultation records in the selected range.",
      };
    }

    if (reportView === "workload") {
      const columns = [
        { key: "task", header: "Task" },
        { key: "client", header: "Client" },
        { key: "assignee", header: "Assigned To" },
        { key: "status", header: "Status" },
        { key: "due", header: "Due Date" },
        { key: "service", header: "Service" },
      ];
      const sortedOpen = [...openTasks].sort((a, b) => {
        const na = String(a?.accountant_name || "").localeCompare(String(b?.accountant_name || ""));
        if (na !== 0) return na;
        return String(a?.title || a?.name || "").localeCompare(String(b?.title || b?.name || ""));
      });
      const rows = sortedOpen.map((task, idx) => ({
        id: String(task?.id ?? task?.task_id ?? `o-${idx}`),
        task: task?.title || task?.name || "—",
        client: task?.client_name || "—",
        assignee: task?.accountant_name || "Unassigned",
        status: normalizeTaskStatus(task?.status),
        due: formatDate(task?.due_date || task?.deadline),
        service: task?.service_name || task?.service || "—",
      }));
      return {
        title: "Accountant Workload",
        description: "Open tasks per accountant (chart) and open-task list for the selected window.",
        columns,
        rows,
        emptyMessage: "No open tasks in the selected range.",
      };
    }

    if (reportView === "clients") {
      const columns = [
        { key: "name", header: "Client" },
        { key: "email", header: "Email" },
        { key: "business", header: "Business" },
        { key: "approval", header: "Approval" },
        { key: "registered", header: "Registered" },
      ];
      const rows = (Array.isArray(clients) ? clients : []).map((c, idx) => ({
        id: String(c?.id ?? c?.client_id ?? c?.Client_ID ?? `cl-${idx}`),
        name:
          c?.client_name ||
          joinPersonName([c?.first_name || c?.First_Name, c?.middle_name || c?.Middle_Name, c?.last_name || c?.Last_Name]) ||
          "—",
        email: c?.email || c?.Email || "—",
        business: c?.business_name || c?.Business_Name || "—",
        approval: normalizeApprovalLabel(c),
        registered: formatDate(c?.registered_at || c?.registeredAt || c?.created_at || c?.createdAt),
      }));
      return {
        title: "Total Clients",
        description: "Approval status mix and full client directory.",
        columns,
        rows: rows.map((currentRow, idx) => {
          const record = (Array.isArray(clients) ? clients : [])[idx] ?? {};
          return {
            ...currentRow,
            name: resolveClientDisplayName(record),
            email: resolveClientEmail(record),
            business: resolveClientBusinessName(record),
          };
        }),
        emptyMessage: "No client records available.",
      };
    }

    if (reportView === "employees") {
      const columns = [
        { key: "name", header: "Name" },
        { key: "username", header: "Username" },
        { key: "email", header: "Email" },
        { key: "role", header: "Role" },
      ];
      const rows = teamMembers.map((u, idx) => ({
        id: String(u?.id ?? u?.user_id ?? u?.User_ID ?? `u-${idx}`),
        name: joinPersonName([
          u?.first_name || u?.First_Name,
          u?.middle_name || u?.Middle_Name,
          u?.last_name || u?.Last_Name,
        ]),
        username: u?.username || u?.Username || "—",
        email: u?.email || u?.Email || "—",
        role: normalizeRoleLabel(u),
      }));
      return {
        title: "Total Employees",
        description: "Staff roles (excluding admin and client accounts) and team directory.",
        columns,
        rows: rows.map((currentRow, idx) => {
          const record = teamMembers[idx] ?? {};
          return {
            ...currentRow,
            name: resolveEmployeeDisplayName(record),
            username: resolveEmployeeUsername(record),
            email: resolveEmployeeEmail(record),
            role: resolveEmployeeRole(record),
          };
        }),
        emptyMessage: "No employee accounts found.",
      };
    }

    const columns = [
      { key: "name", header: "Client" },
      { key: "email", header: "Email" },
      { key: "registered", header: "Registered" },
      { key: "approval", header: "Approval" },
    ];
    const rows = clientsRegisteredInRange.map((c, idx) => ({
      id: String(c?.id ?? c?.client_id ?? c?.Client_ID ?? `r-${idx}`),
      name:
        c?.client_name ||
        joinPersonName([c?.first_name || c?.First_Name, c?.middle_name || c?.Middle_Name, c?.last_name || c?.Last_Name]) ||
        "—",
      email: c?.email || c?.Email || "—",
      registered: formatDate(c?.registered_at || c?.registeredAt || c?.created_at || c?.createdAt),
      approval: normalizeApprovalLabel(c),
    }));
    return {
      title: "Total Client Registrations",
      description: "Clients whose registration date falls in the selected window, grouped by month in the chart.",
      columns,
      rows: rows.map((currentRow, idx) => {
        const record = clientsRegisteredInRange[idx] ?? {};
        return {
          ...currentRow,
          name: resolveClientDisplayName(record),
          email: resolveClientEmail(record),
        };
      }),
      emptyMessage: "No client registrations in the selected range.",
    };
  }, [
    reportView,
    workReportTasks,
    employeeNameById,
    filteredTasks,
    filteredAppointments,
    filteredPaymentAppointments,
    filteredConsultations,
    openTasks,
    clients,
    teamMembers,
    clientsRegisteredInRange,
  ]);

  const reportRowCount = reportTable.rows.length;
  const totalPages = Math.max(1, Math.ceil(reportRowCount / PAGE_SIZE));

  useEffect(() => {
    setCurrentPage(1);
  }, [reportView, range, workEmployeeFilter, workStatusFilter]);

  useEffect(() => {
    if (
      reportView === "works" &&
      workEmployeeFilter !== ALL_WORK_EMPLOYEES &&
      !workEmployeeOptions.some((option) => option.value === workEmployeeFilter)
    ) {
      setWorkEmployeeFilter(ALL_WORK_EMPLOYEES);
    }
  }, [reportView, workEmployeeFilter, workEmployeeOptions]);

  useEffect(() => {
    if (
      reportView === "works" &&
      !WORK_STATUS_OPTIONS.some((option) => option.value === workStatusFilter)
    ) {
      setWorkStatusFilter(ALL_WORK_STATUSES);
    }
  }, [reportView, workStatusFilter]);

  useEffect(() => {
    setCurrentPage((page) => Math.min(Math.max(1, page), totalPages));
  }, [totalPages]);

  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const pagedReportRows = reportTable.rows.slice(startIndex, startIndex + PAGE_SIZE);
  const canPrev = currentPage > 1;
  const canNext = currentPage < totalPages;

  const chartConfig = useMemo(() => {
    const taskStatusReport = TASK_STATUS_REPORTS[reportView];
    if (taskStatusReport) {
      return {
        kind: "pie",
        data: [{ name: taskStatusReport.displayStatus, value: reportRowCount }],
        colors: TASK_STATUS_COLORS,
        emptyLabel: taskStatusReport.emptyMessage,
      };
    }

    const paymentStatusReport = PAYMENT_STATUS_REPORTS[reportView];
    if (paymentStatusReport) {
      return {
        kind: "pie",
        data: [{ name: paymentStatusReport.status, value: reportRowCount }],
        colors: PAYMENT_STATUS_COLORS,
        emptyLabel: paymentStatusReport.emptyMessage,
      };
    }

    if (reportView === "works") {
      return {
        kind: "pie",
        data: taskStatusBreakdown,
        colors: TASK_STATUS_COLORS,
        emptyLabel: "No work records match the selected filters.",
      };
    }
    if (reportView === "appointments") {
      return {
        kind: "pie",
        data: appointmentStatusBreakdown,
        colors: APPOINTMENT_STATUS_COLORS,
        emptyLabel: "No appointment activity in the selected range.",
      };
    }
    if (reportView === "consultations") {
      return {
        kind: "pie",
        data: consultationStatusBreakdown,
        colors: APPOINTMENT_STATUS_COLORS,
        emptyLabel: "No consultation records in the selected range.",
      };
    }
    if (reportView === "workload") {
      return {
        kind: "bar",
        data: accountantWorkload,
        colors: workloadColors,
        emptyLabel: "No active accountant workload found.",
      };
    }
    if (reportView === "clients") {
      return {
        kind: "pie",
        data: clientApprovalBreakdown,
        colors: CLIENT_APPROVAL_COLORS,
        emptyLabel: "No client records available.",
      };
    }
    if (reportView === "employees") {
      return {
        kind: "pie",
        data: employeeRoleBreakdown,
        colors: ROLE_COLORS,
        emptyLabel: "No employee accounts found.",
      };
    }
    return {
      kind: "bar",
      data: registrationByMonthInRange,
      colors: registrationBarColors,
      emptyLabel: "No client registrations in the selected range.",
    };
  }, [
    reportView,
    reportRowCount,
    taskStatusBreakdown,
    appointmentStatusBreakdown,
    consultationStatusBreakdown,
    accountantWorkload,
    workloadColors,
    clientApprovalBreakdown,
    employeeRoleBreakdown,
    registrationByMonthInRange,
    registrationBarColors,
  ]);

  const rangeLabel = useMemo(() => RANGE_OPTIONS.find((o) => o.value === range)?.label ?? range, [range]);

  const handleExport = useCallback(() => {
    const viewSlug = safeFilenamePart(REPORT_VIEWS.find((v) => v.value === reportView)?.label ?? "report");
    const rangeSlug = safeFilenamePart(rangeLabel);
    const base = `admin-${viewSlug}-${rangeSlug}`;

    const docTitle = `${reportTable.title} — ${rangeLabel}`;

    if (exportFormat === "csv") {
      const filename = `${base}.csv`;
      exportRowsToCsv(filename, reportTable.columns, reportTable.rows);
      showSuccessToast(`Download started: ${filename}`);
      return;
    }
    if (exportFormat === "excel") {
      const filename = `${base}.xlsx`;
      exportRowsToExcel(filename, reportTable.columns, reportTable.rows);
      showSuccessToast(`Download started: ${filename}`);
      return;
    }
    const filename = `${base}.pdf`;
    exportRowsToPdf(filename, docTitle, reportTable.columns, reportTable.rows);
    showSuccessToast(`Download started: ${filename}`);
  }, [exportFormat, rangeLabel, reportTable, reportView]);

  return (
    <div className="space-y-4">
      <Card compact>
        <CardHeader>
          <CardTitle>Reports</CardTitle>
          <CardDescription>
            Review system-wide clients, staff, tasks, appointments, and consultations from the admin dashboard.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-slate-50/80 p-3 sm:flex-row sm:flex-wrap sm:items-end sm:gap-3">
            <div className="flex min-w-0 flex-col gap-1 sm:w-40">
              <label className="text-[11px] font-medium uppercase tracking-wide text-slate-500" htmlFor="admin-report-range">
                Date range
              </label>
              <select
                id="admin-report-range"
                value={range}
                onChange={(event) => setRange(event.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500/20"
              >
                {RANGE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex min-w-0 flex-col gap-1 sm:min-w-[12rem] sm:max-w-xs">
              <label className="text-[11px] font-medium uppercase tracking-wide text-slate-500" htmlFor="admin-report-view">
                Report
              </label>
              <select
                id="admin-report-view"
                value={reportView}
                onChange={(e) => {
                  const nextReportView = e.target.value;
                  setReportView(nextReportView);
                  if (nextReportView === "works") {
                    setWorkEmployeeFilter(ALL_WORK_EMPLOYEES);
                    setWorkStatusFilter(ALL_WORK_STATUSES);
                  }
                }}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500/20"
              >
                {REPORT_VIEWS.map((v) => (
                  <option key={v.value} value={v.value}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
            {reportView === "works" ? (
              <>
                <div ref={workEmployeePickerRef} className="relative flex min-w-0 flex-col gap-1 sm:min-w-[12rem] sm:max-w-xs">
                  <label className="text-[11px] font-medium uppercase tracking-wide text-slate-500" htmlFor="admin-work-employee-button">
                    Employee
                  </label>
                  <button
                    id="admin-work-employee-button"
                    type="button"
                    aria-haspopup="listbox"
                    aria-expanded={isWorkEmployeePickerOpen}
                    onClick={() => {
                      setWorkEmployeeSearch("");
                      setIsWorkEmployeePickerOpen((open) => !open);
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-left text-sm text-slate-700 outline-none transition-colors hover:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20"
                  >
                    <span className="min-w-0 truncate">{selectedWorkEmployeeLabel}</span>
                    <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
                  </button>
                  {isWorkEmployeePickerOpen ? (
                    <div className="absolute left-0 top-full z-30 mt-2 w-full min-w-[16rem] rounded-md border border-slate-200 bg-white p-2 shadow-xl">
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          type="search"
                          autoFocus
                          value={workEmployeeSearch}
                          onChange={(e) => setWorkEmployeeSearch(e.target.value)}
                          placeholder="Search employee"
                          className="w-full rounded-md border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-sm outline-none focus:border-emerald-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/20"
                        />
                      </div>
                      <div role="listbox" aria-label="Employees" className="mt-2 max-h-64 overflow-y-auto py-1">
                        {visibleWorkEmployeeOptions.length > 0 ? (
                          visibleWorkEmployeeOptions.map((option) => {
                            const selected = option.value === workEmployeeFilter;
                            return (
                              <button
                                key={option.value}
                                type="button"
                                role="option"
                                aria-selected={selected}
                                onClick={() => {
                                  setWorkEmployeeFilter(option.value);
                                  setIsWorkEmployeePickerOpen(false);
                                  setWorkEmployeeSearch("");
                                }}
                                className={`flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm transition-colors ${
                                  selected
                                    ? "bg-emerald-50 font-medium text-emerald-700"
                                    : "text-slate-700 hover:bg-slate-50"
                                }`}
                              >
                                <span className="min-w-0 truncate">{option.label}</span>
                              </button>
                            );
                          })
                        ) : (
                          <div className="px-3 py-6 text-center text-sm text-slate-500">No employees found.</div>
                        )}
                      </div>
                    </div>
                  ) : null}
                </div>
                <div className="flex min-w-0 flex-col gap-1 sm:w-44">
                  <label className="text-[11px] font-medium uppercase tracking-wide text-slate-500" htmlFor="admin-work-status">
                    Status
                  </label>
                  <select
                    id="admin-work-status"
                    value={workStatusFilter}
                    onChange={(e) => setWorkStatusFilter(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500/20"
                  >
                    {WORK_STATUS_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            ) : null}
            <div className="flex min-w-0 flex-col gap-1 sm:w-44">
              <label className="text-[11px] font-medium uppercase tracking-wide text-slate-500" htmlFor="admin-export-format">
                Export as
              </label>
              <select
                id="admin-export-format"
                value={exportFormat}
                onChange={(e) => setExportFormat(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500/20"
              >
                {EXPORT_FORMATS.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>
            <Button variant="success" size="sm" className="w-full sm:mb-0.5 sm:w-auto" onClick={handleExport} type="button">
              <Download className="h-3.5 w-3.5" />
              Export
            </Button>
          </div>

          <Card compact className="shadow-none">
            <CardHeader>
              <CardTitle>{reportTable.title}</CardTitle>
              <CardDescription>{reportTable.description}</CardDescription>
            </CardHeader>
            <CardContent>
              {chartConfig.kind === "pie" ? (
                <PieChart data={chartConfig.data} colors={chartConfig.colors} emptyLabel={chartConfig.emptyLabel} />
              ) : (
                <Barchart
                  data={chartConfig.data}
                  colors={chartConfig.colors}
                  barSize={34}
                  emptyLabel={chartConfig.emptyLabel}
                />
              )}
            </CardContent>
          </Card>

          <Card compact className="shadow-none">
            <CardHeader>
              <CardTitle>List</CardTitle>
              <CardDescription>
                {reportTable.rows.length} row{reportTable.rows.length === 1 ? "" : "s"}
                {reportView === "clients"
                  ? " · All clients"
                  : reportView === "employees"
                    ? " · All staff"
                    : ` · ${rangeLabel}`}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <DataTable
                columns={reportTable.columns}
                rows={pagedReportRows}
                keyField="id"
                compact
                striped={false}
                emptyMessage={reportTable.emptyMessage}
                className="shadow-none"
              />
              <div className="flex flex-col items-center justify-between gap-2 sm:flex-row">
                <div className="text-xs text-slate-600">
                  Showing <span className="font-medium">{reportRowCount === 0 ? 0 : startIndex + 1}</span>-
                  <span className="font-medium">{Math.min(startIndex + PAGE_SIZE, reportRowCount)}</span> of{" "}
                  <span className="font-medium">{reportRowCount}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    type="button"
                    onClick={() => {
                      if (canPrev) setCurrentPage((prev) => prev - 1);
                    }}
                    disabled={!canPrev}
                  >
                    Previous
                  </Button>
                  <div className="text-xs text-slate-600">
                    Page <span className="font-medium">{currentPage}</span> of{" "}
                    <span className="font-medium">{totalPages}</span>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    type="button"
                    onClick={() => {
                      if (canNext) setCurrentPage((prev) => prev + 1);
                    }}
                    disabled={!canNext}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </CardContent>
      </Card>
    </div>
  );
}
