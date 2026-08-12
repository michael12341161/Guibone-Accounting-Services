import { api } from "../../services/api";
import { cloneBundleSteps as cloneServiceBundleSteps } from "../../utils/service_bundles";

// Task step parsing and progress helpers shared by the task-management and
// work-update pages (admin, secretary, and accountant views).
//
// Task steps are stored as tagged lines inside the task description, so every
// page that renders or edits a task needs the same parser. These declarations
// were byte-identical copies in each page file - extracted verbatim, no
// behaviour changed - so the views cannot drift apart in this layer.
//
// NOT extracted, because the copies genuinely differ between pages and merging
// them would be a behavioural change rather than a refactor:
//   - `isTaskArchived`   - each page recognises a different archive tag
//   - `cleanDescription` - the copies assemble their output differently (one
//                          joins surviving lines with a space, the others keep
//                          the line breaks), so the functions stay separate.
//                          WHICH tags count as metadata is not part of that
//                          difference and is shared below.
//   - `statusStyle`      - the status palettes differ per page
//   - `StatusBadge`      - byte-identical in three pages, but it CALLS
//                          `statusStyle`. Sharing it would silently repaint two
//                          of the three pages, so it stays local to each.
//
// `PriorityBadge` by contrast is safe: its `priorityMeta` dependency is itself
// identical everywhere and is exported below.

export const STEP_LINE_RE = /^\s*Step\s+(\d+)(?:\s*\((Owner|Accountant|Secretary)\))?\s*:\s*(.*)$/i;

export const STEP_DONE_RE = /^\s*\[StepDone\]\s*([^\r\n]*)\s*$/i;

export const STEP_PENDING_RE = /^\s*\[StepPending\]\s*([^\r\n]*)\s*$/i;

export const PROGRESS_RE = /^\s*\[Progress\]\s*(\d{1,3})\s*$/i;

export const SECRETARY_ARCHIVED_TAG_RE = /^\s*\[SecretaryArchived\]\s*(?:1|true|yes)?\s*$/i;

export const ADMIN_ARCHIVED_TAG_RE = /^\s*\[Archived\]\s*(?:1|true|yes)?\s*$/i;

/**
 * Every bracketed tag written into a task description as machine metadata
 * rather than as text a person should read.
 *
 * One list, because it used to be four. `[PartnerId]` and `[PartnerName]`
 * arrived with the partner-accountant feature and were added to only one of the
 * four copies, so the other three rendered
 * "[PartnerId] 36 [PartnerName] Roberth Namoc" straight into the UI. A tag added
 * here is now hidden on every screen at once.
 */
export const TASK_META_LINE_TAGS = Object.freeze([
  "Progress",
  "Priority",
  "Deadline",
  "Done",
  "Declined reason",
  "StepDone",
  "StepPending",
  "Archived",
  "SecretaryArchived",
  "CreatedAt",
  "Appointment_ID",
  "PartnerId",
  "PartnerName",
]);

/** Metadata tags that carry a step number, e.g. `[StepRemark 3] ...`. */
export const INDEXED_TASK_META_LINE_TAGS = Object.freeze([
  "StepCompletedAt",
  "StepRemark",
  "StepRemarkAt",
  "StepReadAt",
  "StepContinueAt",
  "StepActivity",
]);

const escapeForRegExp = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const META_LINE_SOURCE = `^\\s*\\[(?:${TASK_META_LINE_TAGS.map(escapeForRegExp).join("|")})\\]\\s*.*$`;

const INDEXED_META_LINE_SOURCE =
  `^\\s*\\[(?:${INDEXED_TASK_META_LINE_TAGS.map(escapeForRegExp).join("|")})\\s+\\d+\\]\\s*.*$`;

// The sources are shared; the compiled regexes are not. A /g/ regex carries
// `lastIndex` between calls, which `replace` resets but `test` does not - so a
// single shared instance would start returning false on every other call.

/** True when a single line is metadata rather than something to display. */
export const isTaskMetaLine = (line) => {
  const value = String(line || "").trim();
  if (!value) return false;

  return (
    new RegExp(META_LINE_SOURCE, "i").test(value) ||
    new RegExp(INDEXED_META_LINE_SOURCE, "i").test(value)
  );
};

/** Blanks every metadata line, leaving the human-written text in place. */
export const stripTaskMetaLines = (text) =>
  String(text || "")
    .replace(new RegExp(META_LINE_SOURCE, "gim"), "")
    .replace(new RegExp(INDEXED_META_LINE_SOURCE, "gim"), "");

export const normalizeStepAssignee = (value, fallback = "accountant") => {
  const v = String(value || "").trim().toLowerCase();
  if (v === "owner" || v === "admin") return "owner";
  if (v === "accountant") return "accountant";
  if (v === "secretary") return "secretary";
  if (fallback === "owner") return "owner";
  if (fallback === "secretary") return "secretary";
  return "accountant";
};

export const stepAssigneeLabel = (assignee) => {
  const normalized = normalizeStepAssignee(assignee);
  if (normalized === "owner") return "Owner";
  if (normalized === "secretary") return "Secretary";
  return "Accountant";
};

export const stepAssigneeTone = (assignee) => {
  const normalized = normalizeStepAssignee(assignee);
  if (normalized === "owner") {
    return {
      wrap: "border-sky-200 bg-sky-50 text-sky-700",
      icon: "bg-sky-100 text-sky-700",
    };
  }
  if (normalized === "secretary") {
    return {
      wrap: "border-amber-200 bg-amber-50 text-amber-700",
      icon: "bg-amber-100 text-amber-700",
    };
  }
  return {
    wrap: "border-emerald-200 bg-emerald-50 text-emerald-700",
    icon: "bg-emerald-100 text-emerald-700",
  };
};

export const getUserRole = (userLike) => String(userLike?.role || "").trim().toLowerCase();

export const isSecretaryUser = (userLike) => getUserRole(userLike) === "secretary";

export const isAccountantUser = (userLike) => getUserRole(userLike) === "accountant";

export const parseTaskSteps = (descriptionRaw) => {
  const lines = String(descriptionRaw || "").split(/\r?\n/);
  const extracted = [];

  for (const line of lines) {
    const match = String(line || "").match(STEP_LINE_RE);
    if (!match) continue;
    const text = String(match[3] || "").trim();
    if (!text) continue;
    extracted.push({
      assignee: normalizeStepAssignee(match[2], "accountant"),
      text,
    });
  }

  return extracted.map((step, index) => ({
    number: index + 1,
    assignee: step.assignee,
    text: step.text,
  }));
};

export const parseTaggedStepNumbers = (descriptionRaw, matcher) => {
  const lines = String(descriptionRaw || "").split(/\r?\n/);
  const set = new Set();

  for (const line of lines) {
    const match = String(line || "").match(matcher);
    if (!match) continue;
    const values = String(match[1] || "")
      .split(/[,\s]+/)
      .map((token) => parseInt(token, 10))
      .filter((n) => Number.isInteger(n) && n > 0);
    values.forEach((n) => set.add(n));
  }

  return set;
};

export const parseCompletedStepNumbers = (descriptionRaw) => parseTaggedStepNumbers(descriptionRaw, STEP_DONE_RE);

export const parsePendingStepNumbers = (descriptionRaw) => parseTaggedStepNumbers(descriptionRaw, STEP_PENDING_RE);

export const extractProgress = (descriptionRaw) => {
  const lines = String(descriptionRaw || "").split(/\r?\n/);
  for (const line of lines) {
    const match = String(line || "").match(PROGRESS_RE);
    if (!match) continue;
    const progress = parseInt(match[1], 10);
    if (!Number.isFinite(progress)) return 0;
    return Math.max(0, Math.min(100, progress));
  }
  return 0;
};

export const setTaggedStepNumbers = (descriptionRaw, matcher, tag, stepSet) => {
  const numbers = Array.from(stepSet || [])
    .map((n) => parseInt(n, 10))
    .filter((n) => Number.isInteger(n) && n > 0)
    .sort((a, b) => a - b);

  const lines = String(descriptionRaw || "").split(/\r?\n/);
  const nextLines = [];
  let written = false;

  for (const line of lines) {
    if (matcher.test(String(line || ""))) {
      if (!written && numbers.length > 0) {
        nextLines.push(`[${tag}] ${numbers.join(",")}`);
        written = true;
      }
      continue;
    }
    nextLines.push(line);
  }

  if (!written && numbers.length > 0) {
    while (nextLines.length && !String(nextLines[nextLines.length - 1] || "").trim()) {
      nextLines.pop();
    }
    nextLines.push(`[${tag}] ${numbers.join(",")}`);
  }

  return nextLines.join("\n").trim();
};

export const setCompletedStepNumbers = (descriptionRaw, completedSet) =>
  setTaggedStepNumbers(descriptionRaw, STEP_DONE_RE, "StepDone", completedSet);

export const setPendingStepNumbers = (descriptionRaw, pendingSet) =>
  setTaggedStepNumbers(descriptionRaw, STEP_PENDING_RE, "StepPending", pendingSet);

export const setProgress = (descriptionRaw, progressRaw) => {
  const progress = Math.max(0, Math.min(100, parseInt(progressRaw, 10) || 0));
  const lines = String(descriptionRaw || "").split(/\r?\n/);
  const nextLines = [];
  let replaced = false;

  for (const line of lines) {
    if (PROGRESS_RE.test(String(line || ""))) {
      if (!replaced) {
        nextLines.push(`[Progress] ${progress}`);
        replaced = true;
      }
      continue;
    }
    nextLines.push(line);
  }

  if (!replaced) {
    nextLines.unshift(`[Progress] ${progress}`);
  }

  return nextLines.join("\n").trim();
};

export const roleCanCompleteStep = (stepAssignee, actorRole) => {
  const stepRole = normalizeStepAssignee(stepAssignee, "accountant");
  const actor = normalizeStepAssignee(actorRole, "accountant");
  return stepRole === actor;
};

export const getAssignedStepsForRole = (steps, actorRole) =>
  (Array.isArray(steps) ? steps : []).filter((step) => roleCanCompleteStep(step?.assignee, actorRole));

export const getNextOpenStepIndex = (steps, doneSet, pendingSet, remarkSet) => {
  const taskSteps = Array.isArray(steps) ? steps : [];
  const completedSteps = doneSet instanceof Set ? doneSet : new Set(doneSet || []);
  const pendingSteps = pendingSet instanceof Set ? pendingSet : new Set(pendingSet || []);
  const remarkedSteps =
    remarkSet instanceof Set
      ? remarkSet
      : new Set(Object.keys(remarkSet || {}).map((stepNumber) => Number.parseInt(stepNumber, 10)).filter(Boolean));

  for (let i = 0; i < taskSteps.length; i++) {
    const stepNumber = i + 1;
    if (completedSteps.has(stepNumber)) continue;
    if (pendingSteps.has(stepNumber)) continue;
    if (remarkedSteps.has(stepNumber)) continue;
    return i;
  }

  return taskSteps.length;
};

export const formatStepNumberLabel = (steps) => {
  const numbers = (Array.isArray(steps) ? steps : [])
    .map((step) => Number(step?.number))
    .filter((value) => Number.isInteger(value) && value > 0);

  if (!numbers.length) return "";
  if (numbers.length === 1) return `Step ${numbers[0]}`;
  if (numbers.length === 2) return `Steps ${numbers[0]} and ${numbers[1]}`;

  const preview = numbers.slice(0, 3).join(", ");
  return `Steps ${preview}${numbers.length > 3 ? ` +${numbers.length - 3}` : ""}`;
};

export const priorityMeta = (priorityRaw) => {
  const p = String(priorityRaw || "").trim().toLowerCase();
  if (p === "high" || p === "urgent") {
    return { label: "High", cls: "bg-rose-50 text-rose-700 border-rose-200" };
  }
  if (p === "medium" || p === "normal") {
    return { label: "Medium", cls: "bg-amber-50 text-amber-800 border-amber-200" };
  }
  if (p === "low") {
    return { label: "Low", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" };
  }
  return {
    label: priorityRaw ? String(priorityRaw) : "—",
    cls: "bg-slate-50 text-slate-700 border-slate-200",
  };
};

export const PriorityBadge = ({ value }) => {
  const meta = priorityMeta(value);
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${meta.cls}`}>
      <span className="inline-block h-1.5 w-1.5 rounded-full bg-current" />
      {meta.label}
    </span>
  );
};

export const extractMetaFromDescription = (descRaw) => {
  const desc = String(descRaw || "");

  const get = (key) => {
    // Supports: [Priority] Medium
    //          [Deadline] 25/02/2026
    //          [Progress] 80
    const re = new RegExp(`^\\s*\\[${key}\\]\\s*(.+?)\\s*$`, "im");
    const m = desc.match(re);
    return m?.[1]?.trim() || "";
  };

  return {
    priority: get("Priority"),
    deadline: get("Deadline"),
    progress: get("Progress"),
  };
};

export const parseDate = (value) => {
  if (!value) return null;
  const v = String(value).trim();
  if (!v || v === "-") return null;

  // Day-first (dd/mm/yyyy) is resolved before the native parser, because
  // new Date("03/04/2026") reads it as US month-first. That disagreed with the
  // calendar's normalizeDueDate for every day <= 12, so the same task showed
  // two different deadlines depending on the page.
  const dayFirst = v.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dayFirst) {
    const day = Number(dayFirst[1]);
    const month = Number(dayFirst[2]);
    const year = Number(dayFirst[3]);
    const parsed = new Date(year, month - 1, day);
    // Date silently rolls impossible values over (month 13 became January of
    // the next year), so confirm every part survived the round trip.
    if (
      parsed.getFullYear() === year &&
      parsed.getMonth() === month - 1 &&
      parsed.getDate() === day
    ) {
      return parsed;
    }
    // Not a valid day-first date (e.g. 04/25/2026). Fall through so the native
    // parser can still read it month-first rather than losing the date.
  }

  // ISO strings like 2026-02-25, plus anything else the engine understands.
  const native = new Date(v);
  return Number.isNaN(native.getTime()) ? null : native;
};

export const formatDate = (value) => {
  const d = value instanceof Date ? value : parseDate(value);
  if (!d) return "—";
  return d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
};

export const getDeadline = (task) => {
  // Prefer explicit fields, otherwise fall back to bracket meta in description.
  return (
    task?.deadline ||
    task?.due_date ||
    task?.end_date ||
    extractMetaFromDescription(task?.description)?.deadline ||
    ""
  );
};

export const getProgress = (task) => {
  return extractProgress(task?.description);
};

export const isHistoryTask = (task) => {
  const status = String(task?.status || "").trim().toLowerCase();
  return status === "done" || status === "completed";
};

export const getTaskKey = (task) => String(task?.id ?? task?.task_id ?? "").trim();

export const isAdminArchivedTask = (task) => {
  const lines = String(task?.description || "").split(/\r?\n/);
  return lines.some((line) => ADMIN_ARCHIVED_TAG_RE.test(String(line || "")));
};

export const parseSteps = (descRaw) => {
  const desc = String(descRaw || "").trim();
  if (!desc) return [];

  // 1) "Step N: ..." lines
  const stepLines = desc
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const m = l.match(/^\s*Step\s*(\d+)\s*[:-]\s*(.+)\s*$/i);
      if (!m) return null;
      return m[2]?.trim() || "";
    })
    .filter(Boolean);

  if (stepLines.length) return stepLines;

  // 2) Numbered/bulleted lines
  const lines = desc
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const extracted = [];
  for (const l of lines) {
    const m = l.match(/^\s*(?:\d+\s*[.)]|[-*•])\s+(.*)$/);
    if (m && m[1]) extracted.push(m[1].trim());
  }
  if (extracted.length >= 2) return extracted;

  // 3) Inline "Step 1: ... Step 2: ..." in one paragraph
  const inline = [];
  const re = /\bStep\s*\d+\s*[:-]\s*([^]+?)(?=\bStep\s*\d+\s*[:-]|$)/gi;
  let match;
  while ((match = re.exec(desc))) {
    const v = String(match[1] || "").trim();
    if (v) inline.push(v);
  }
  if (inline.length) return inline;

  // 4) Fallback: split by semicolons
  if (desc.includes(";")) {
    const parts = desc
      .split(";")
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length >= 2) return parts;
  }

  return [];
};

export const ARCHIVED_TAG_RE = /^\s*\[Archived\]\s*(?:1|true|yes)?\s*$/i;

export const TASK_MANAGEMENT_LIST_PARAMS = Object.freeze({ view: "task_management" });

export const fetchTaskManagementTasks = (config = {}) =>
  api.get("task_list.php", {
    ...config,
    monitoringChangeResources: ["tasks"],
    params: {
      ...TASK_MANAGEMENT_LIST_PARAMS,
      ...(config?.params || {}),
    },
  });

export const hasBundleDraft = (drafts, bundleKey) =>
  Object.prototype.hasOwnProperty.call(drafts || {}, bundleKey);

export const getBundleDraftSteps = (drafts, bundleKey, fallbackSteps) =>
  cloneServiceBundleSteps(hasBundleDraft(drafts, bundleKey) ? drafts[bundleKey] : fallbackSteps);

export const getTaskCreatorLabel = (task) => {
  const direct = String(task?.created_by_name || task?.created_by_username || "").trim();
  if (direct) return direct;

  const creatorId = Number(task?.created_by || 0);
  return creatorId > 0 ? `User #${creatorId}` : "-";
};

export const isStepLine = (line) => STEP_LINE_RE.test(String(line || ""));

export const formatTaskStepLine = (stepNumber, text, assignee) => {
  const safeStep = Number.isFinite(Number(stepNumber)) && Number(stepNumber) > 0 ? Number(stepNumber) : 1;
  const safeText = String(text || "").trim();
  return `Step ${safeStep} (${stepAssigneeLabel(assignee)}): ${safeText}`;
};

export const replaceTaskSteps = (descriptionRaw, steps) => {
  const baseLines = String(descriptionRaw || "")
    .split(/\r?\n/)
    .filter((line) => !isStepLine(line));

  const stepLines = (Array.isArray(steps) ? steps : []).map((step, index) =>
    formatTaskStepLine(index + 1, step?.text || "", step?.assignee || "accountant")
  );

  const nextLines = [...baseLines];
  while (nextLines.length && !String(nextLines[nextLines.length - 1] || "").trim()) {
    nextLines.pop();
  }

  if (stepLines.length) {
    if (nextLines.length && String(nextLines[nextLines.length - 1] || "").trim()) {
      nextLines.push(...stepLines);
    } else {
      while (nextLines.length && !String(nextLines[nextLines.length - 1] || "").trim()) {
        nextLines.pop();
      }
      nextLines.push(...stepLines);
    }
  }

  return nextLines.join("\n").trim();
};

export const isTaskCompleted = (task) => {
  const status = String(task?.status || "").trim().toLowerCase();
  return ["done", "completed"].includes(status);
};

export const upsertTaskMetaLine = (descriptionRaw, tag, value) => {
  const lines = String(descriptionRaw || "").split(/\r?\n/);
  const nextLines = [];
  let replaced = false;
  const tagPattern = new RegExp(`^\\s*\\[${tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\]\\s*`, "i");

  for (const line of lines) {
    if (tagPattern.test(String(line || ""))) {
      if (!replaced) {
        nextLines.push(`[${tag}] ${String(value || "").trim()}`);
        replaced = true;
      }
      continue;
    }
    nextLines.push(line);
  }

  if (!replaced) {
    while (nextLines.length && !String(nextLines[nextLines.length - 1] || "").trim()) {
      nextLines.pop();
    }
    nextLines.push(`[${tag}] ${String(value || "").trim()}`);
  }

  return nextLines.join("\n").trim();
};

export const sortTasksNewestFirst = (list) => {
  return (Array.isArray(list) ? list : []).slice().sort((a, b) => {
    const aTime = Date.parse(a?.created_at || a?.createdAt || a?.date_created || a?.created_on || a?.timestamp || "");
    const bTime = Date.parse(b?.created_at || b?.createdAt || b?.date_created || b?.created_on || b?.timestamp || "");

    const aHasTime = !Number.isNaN(aTime) && aTime > 0;
    const bHasTime = !Number.isNaN(bTime) && bTime > 0;
    if (aHasTime && bHasTime) return bTime - aTime;
    if (aHasTime && !bHasTime) return -1;
    if (!aHasTime && bHasTime) return 1;

    const aId = Number(a?.id ?? a?.task_id);
    const bId = Number(b?.id ?? b?.task_id);
    const aHasId = Number.isFinite(aId);
    const bHasId = Number.isFinite(bId);
    if (aHasId && bHasId) return bId - aId;
    if (aHasId && !bHasId) return -1;
    if (!aHasId && bHasId) return 1;
    return 0;
  });
};

export const formatDueDate = (raw) => {
  if (!raw) return "-";

  const value = String(raw).trim();
  let dateValue;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    dateValue = new Date(`${value}T00:00:00`);
  } else if (/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}(?::\d{2})?$/.test(value)) {
    dateValue = new Date(value.replace(" ", "T"));
  } else if (/^\d{2}\/\d{2}\/\d{4}$/.test(value)) {
    const [dd, mm, yyyy] = value.split("/");
    dateValue = new Date(`${yyyy}-${mm}-${dd}T00:00:00`);
  } else {
    dateValue = new Date(value);
  }

  if (Number.isNaN(dateValue?.getTime?.())) {
    return String(raw);
  }

  return dateValue.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

export const parsePriority = (desc) => {
  const d = String(desc || "");
  const m = d.match(/^\s*\[Priority\]\s*(Low|Medium|High)\s*$/im);
  return m ? m[1] : "Low";
};

export const priorityStyle = (priorityRaw) => {
  const p = (priorityRaw || "Low").toLowerCase();
  if (p === "high") return "bg-rose-500 text-white";
  if (p === "medium") return "bg-amber-500 text-white";
  return "bg-emerald-500 text-white";
};
