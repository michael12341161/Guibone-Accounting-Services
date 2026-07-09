import { getClientId } from "./client_identity";
import { getTaskDeadlineState, isTaskClosedStatus, normalizeTaskStatusLabel, readTaskMetaLine } from "./task_deadline";

const STEP_LINE_RE = /^\s*Step\s+(\d+)(?:\s*\((Owner|Accountant|Secretary)\))?\s*:\s*(.*)$/i;
const STEP_DONE_RE = /^\s*\[StepDone\]\s*([^\r\n]*)\s*$/i;
const STEP_PENDING_RE = /^\s*\[StepPending\]\s*([^\r\n]*)\s*$/i;
const STEP_REMARK_RE = /^\s*\[StepRemark\s+(\d+)\]\s*(.*)$/i;

function normalizeText(value) {
  return String(value || "").trim();
}

export function isArchivedTask(task) {
  const description = String(task?.description || "");
  const archivedValue = String(readTaskMetaLine(description, "Archived") || "")
    .trim()
    .toLowerCase();
  const secretaryArchivedValue = String(readTaskMetaLine(description, "SecretaryArchived") || "")
    .trim()
    .toLowerCase();

  return ["1", "true", "yes"].includes(archivedValue) || ["1", "true", "yes"].includes(secretaryArchivedValue);
}

function resolveTaskAttentionKey(task) {
  const taskId = String(task?.Client_services_ID ?? task?.client_services_id ?? task?.task_id ?? task?.id ?? "").trim();
  if (taskId) {
    return taskId;
  }

  const fallbackDeadlineKey = String(task?.deadline ?? task?.due_date ?? task?.end_date ?? "").trim();
  const fallbackNameKey = String(task?.Name ?? task?.name ?? task?.task_name ?? "").trim();
  if (!fallbackDeadlineKey && !fallbackNameKey) {
    return "";
  }

  return `${fallbackNameKey}::${fallbackDeadlineKey}`;
}

export function summarizeTasksRequiringAttention(list) {
  const seen = new Set();
  const summary = { soon: 0, today: 0, overdue: 0 };

  (Array.isArray(list) ? list : []).forEach((task) => {
    if (!task || isArchivedTask(task)) return;

    const deadlineState = getTaskDeadlineState(task);
    if (!deadlineState || deadlineState.isClosed) return;

    const taskKey = resolveTaskAttentionKey(task);
    if (!taskKey || seen.has(taskKey)) return;
    seen.add(taskKey);

    if (deadlineState.isOverdue) {
      summary.overdue += 1;
      return;
    }

    if (deadlineState.isDueToday) {
      summary.today += 1;
      return;
    }

    if (deadlineState.isNearDeadline) {
      summary.soon += 1;
    }
  });

  return summary;
}

export function countTasksRequiringAttention(list) {
  const summary = summarizeTasksRequiringAttention(list);
  return summary.soon + summary.today + summary.overdue;
}

export function countOpenTasks(list) {
  const seen = new Set();
  let total = 0;

  (Array.isArray(list) ? list : []).forEach((task) => {
    if (!task || isArchivedTask(task)) return;

    const taskKey = resolveTaskAttentionKey(task);
    if (!taskKey || seen.has(taskKey)) return;
    seen.add(taskKey);

    const status = normalizeTaskStatusLabel(task?.status);
    if (isTaskClosedStatus(status)) return;

    total += 1;
  });

  return total;
}

function normalizeStepAssignee(value, fallback = "accountant") {
  const normalized = normalizeText(value).toLowerCase();
  if (normalized === "owner" || normalized === "admin") return "owner";
  if (normalized === "accountant") return "accountant";
  if (normalized === "secretary") return "secretary";
  if (fallback === "owner" || fallback === "secretary") return fallback;
  return "accountant";
}

function parseTaskSteps(descriptionRaw) {
  const steps = [];

  String(descriptionRaw || "")
    .split(/\r?\n/)
    .forEach((line) => {
      const match = String(line || "").match(STEP_LINE_RE);
      if (!match) return;

      const text = normalizeText(match[3]);
      if (!text) return;

      steps.push({
        number: steps.length + 1,
        assignee: normalizeStepAssignee(match[2], "accountant"),
        text,
      });
    });

  return steps;
}

function parseTaggedStepNumbers(descriptionRaw, matcher) {
  const stepNumbers = new Set();

  String(descriptionRaw || "")
    .split(/\r?\n/)
    .forEach((line) => {
      const match = String(line || "").match(matcher);
      if (!match) return;

      String(match[1] || "")
        .split(/[,\s]+/)
        .map((token) => Number.parseInt(token, 10))
        .filter((value) => Number.isInteger(value) && value > 0)
        .forEach((value) => stepNumbers.add(value));
    });

  return stepNumbers;
}

function parseStepRemarks(descriptionRaw) {
  const remarks = new Set();

  String(descriptionRaw || "")
    .split(/\r?\n/)
    .forEach((line) => {
      const match = String(line || "").match(STEP_REMARK_RE);
      if (!match) return;

      const stepNumber = Number.parseInt(match[1], 10);
      if (Number.isInteger(stepNumber) && stepNumber > 0 && normalizeText(match[2])) {
        remarks.add(stepNumber);
      }
    });

  return remarks;
}

function getNextOpenStep(steps, doneSet, pendingSet, remarkSet) {
  for (const step of Array.isArray(steps) ? steps : []) {
    const stepNumber = Number(step?.number || 0);
    if (!stepNumber) continue;
    if (doneSet.has(stepNumber)) continue;
    if (pendingSet.has(stepNumber)) continue;
    if (remarkSet.has(stepNumber)) continue;
    return step;
  }

  return null;
}

function roleCanCompleteStep(stepAssignee, actorRole) {
  return normalizeStepAssignee(stepAssignee, "accountant") === normalizeStepAssignee(actorRole, "accountant");
}

function resolveUserRoleKey(user) {
  const roleName = normalizeText(user?.role || user?.role_name || user?.Role_name).toLowerCase();
  if (roleName) return roleName;

  const roleId = Number(user?.role_id ?? user?.Role_id ?? user?.roleId ?? user?.RoleID ?? 0);
  if (roleId === 1) return "admin";
  if (roleId === 2) return "secretary";
  if (roleId === 3) return "accountant";
  return "accountant";
}

export function countMyTaskAttentionSteps(list, options = {}) {
  const canCheckSteps = Boolean(options.canCheckSteps);
  const canApproveSteps = Boolean(options.canApproveSteps);
  const actorRole = resolveUserRoleKey(options.user || {});
  let total = 0;

  if (!canCheckSteps && !canApproveSteps) {
    return 0;
  }

  (Array.isArray(list) ? list : []).forEach((task) => {
    if (!task || isArchivedTask(task)) return;

    const status = normalizeTaskStatusLabel(task?.status);
    if (isTaskClosedStatus(status)) return;

    const isNotStartedTask = status === "Not Started";
    if (isNotStartedTask && canCheckSteps) {
      total += 1;
    }

    const description = String(task?.description || "");
    const steps = parseTaskSteps(description);
    if (!steps.length) return;

    const doneSet = parseTaggedStepNumbers(description, STEP_DONE_RE);
    const pendingSet = parseTaggedStepNumbers(description, STEP_PENDING_RE);
    const remarkSet = parseStepRemarks(description);

    if (canApproveSteps) {
      pendingSet.forEach((stepNumber) => {
        if (!doneSet.has(stepNumber)) {
          total += 1;
        }
      });
    }

    if (!canCheckSteps || isNotStartedTask) return;

    const nextOpenStep = getNextOpenStep(steps, doneSet, pendingSet, remarkSet);
    if (nextOpenStep && roleCanCompleteStep(nextOpenStep.assignee, actorRole)) {
      total += 1;
    }
  });

  return total;
}

function isActiveClient(client) {
  const statusText = normalizeText(client?.status).toLowerCase();
  const statusId = Number(client?.status_id ?? client?.statusId ?? 0);
  return statusText === "active" || statusId === 1;
}

function normalizeAppointmentStatus(value) {
  const normalized = normalizeText(value).toLowerCase();
  if (!normalized) return "pending";
  if (["approved", "active", "in progress", "started"].includes(normalized)) return "approved";
  if (["completed", "done"].includes(normalized)) return "completed";
  if (["rejected", "reject", "declined", "cancelled", "canceled"].includes(normalized)) return "declined";
  return normalized;
}

function normalizeServiceMatchKey(value) {
  const compact = normalizeText(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");

  if (!compact) return "";
  if (compact === "booking" || compact.includes("bookkeep")) return "bookkeeping";
  if (compact.includes("taxfil")) {
    if (compact.includes("nonvat")) return "taxfilingnonvat";
    if (compact.includes("vat")) return "taxfilingvat";
    return "taxfiling";
  }
  if (compact.includes("audit")) return "auditing";
  if (compact.includes("taxcomp")) return "taxcomputation";
  return compact;
}

function normalizeDateKey(value) {
  const raw = normalizeText(value);
  if (!raw) return "";

  const match = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return parsed.toISOString().slice(0, 10);
}

function buildAppointmentMatchKey(clientId, serviceName, dateValue) {
  const normalizedClientId = normalizeText(clientId);
  const normalizedService = normalizeServiceMatchKey(serviceName);
  const normalizedDate = normalizeDateKey(dateValue);

  if (!normalizedClientId || !normalizedService || !normalizedDate) return "";
  return [normalizedClientId, normalizedService, normalizedDate].join("|");
}

function getTaskAppointmentId(task) {
  return normalizeText(task?.appointment_id ?? task?.Appointment_ID ?? readTaskMetaLine(task?.description, "Appointment_ID"));
}

function getTaskDeadline(task) {
  return normalizeText(task?.deadline ?? task?.due_date ?? task?.date ?? readTaskMetaLine(task?.description, "Deadline"));
}

export function countApprovedAppointmentsReadyForTasks({ appointments, tasks, clients } = {}) {
  const activeClientIds = new Set(
    (Array.isArray(clients) ? clients : [])
      .filter(isActiveClient)
      .map((client) => getClientId(client))
      .filter(Boolean)
  );
  const appointmentIdsWithTasks = new Set();
  const appointmentFallbackKeysWithTasks = new Set();

  (Array.isArray(tasks) ? tasks : []).forEach((task) => {
    const appointmentId = getTaskAppointmentId(task);
    if (appointmentId) {
      appointmentIdsWithTasks.add(String(appointmentId));
    }

    const fallbackKey = buildAppointmentMatchKey(
      getClientId(task),
      task?.service_name || task?.service || task?.title || task?.name,
      getTaskDeadline(task)
    );

    if (fallbackKey) {
      appointmentFallbackKeysWithTasks.add(fallbackKey);
    }
  });

  return (Array.isArray(appointments) ? appointments : []).reduce((total, row) => {
    const description = String(row?.Description ?? row?.description ?? "");
    const appointmentId = normalizeText(row?.id ?? row?.appointment_id ?? row?.Appointment_ID);
    const clientId = getClientId(row);
    const serviceName = normalizeText(
      row?.service_name ||
        row?.service ||
        row?.Service_name ||
        row?.Services ||
        row?.Name ||
        readTaskMetaLine(description, "Service")
    );
    const status = normalizeAppointmentStatus(row?.status || row?.Status || row?.appointment_status || row?.Status_name);
    const date = normalizeText(row?.date || row?.Date || row?.appointment_date);
    const fallbackKey = buildAppointmentMatchKey(clientId, serviceName, date);
    const hasTask =
      (appointmentId && appointmentIdsWithTasks.has(String(appointmentId))) ||
      (fallbackKey && appointmentFallbackKeysWithTasks.has(fallbackKey));

    if (appointmentId && clientId && activeClientIds.has(clientId) && serviceName && status === "approved" && !hasTask) {
      return total + 1;
    }

    return total;
  }, 0);
}

export function countUrgentUnfinishedTasks(list) {
  const summary = summarizeTasksRequiringAttention(list);
  return summary.today + summary.overdue;
}

export function buildPendingTaskAttentionMessage(count) {
  const normalizedCount = Math.max(0, Math.trunc(Number(count) || 0));
  const taskLabel = normalizedCount === 1 ? "task" : "tasks";
  return `You have ${normalizedCount} pending ${taskLabel} that require your attention.`;
}

export function buildPendingTaskListMessage(count) {
  const normalizedCount = Math.max(0, Math.trunc(Number(count) || 0));
  const taskLabel = normalizedCount === 1 ? "task" : "tasks";
  return `You have ${normalizedCount} active ${taskLabel} to review.`;
}

export function buildPendingClientAppointmentTaskMessage(count) {
  const normalizedCount = Math.max(0, Math.trunc(Number(count) || 0));
  const appointmentLabel = normalizedCount === 1 ? "client appointment" : "client appointments";
  return `You have ${normalizedCount} approved ${appointmentLabel} ready for task creation.`;
}

export function buildPendingMyTaskStepMessage(count) {
  const normalizedCount = Math.max(0, Math.trunc(Number(count) || 0));
  const itemLabel = normalizedCount === 1 ? "task item" : "task items";
  return `You have ${normalizedCount} pending ${itemLabel} that match your role access.`;
}