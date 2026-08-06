import React, { useMemo, useState } from "react";
import {
  CHART_PALETTE,
  createDefaultReportRange,
  formatReportDate as formatDate,
  normalizeTaskStatus,
} from "../../utils/reports";
import ReportShell, { CONTROL_CLASS, LABEL_CLASS } from "./ReportShell";
import { ALL_WORK_STATUSES, OPEN_WORK_STATUS_OPTIONS } from "./report_helpers";
import { useReportDataset } from "./useReportDataset";

const COLUMNS = [
  { key: "task", header: "Task" },
  { key: "client", header: "Client" },
  { key: "assignee", header: "Assigned To" },
  { key: "status", header: "Status" },
  { key: "due", header: "Due Date" },
  { key: "service", header: "Service" },
];

const EMPTY_MESSAGE = "No open tasks in the selected range.";
const MAX_WORKLOAD_BARS = 12;

// Accountant Workload: open (not yet completed) tasks counted per accountant.
export default function WorkloadReport() {
  const [range, setRange] = useState(createDefaultReportRange);
  const [statusFilter, setStatusFilter] = useState(ALL_WORK_STATUSES);
  const { openTasks } = useReportDataset({ range, withTasks: true });

  const reportTasks = useMemo(() => {
    if (statusFilter === ALL_WORK_STATUSES) return openTasks;
    return openTasks.filter((task) => normalizeTaskStatus(task?.status) === statusFilter);
  }, [openTasks, statusFilter]);

  const accountantWorkload = useMemo(() => {
    const counts = new Map();
    reportTasks.forEach((task) => {
      const assignee =
        String(task?.accountant_name || "").trim() || `Accountant #${task?.accountant_id || "?"}`;
      counts.set(assignee, (counts.get(assignee) || 0) + 1);
    });

    return Array.from(counts.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((left, right) => right.value - left.value)
      .slice(0, MAX_WORKLOAD_BARS);
  }, [reportTasks]);

  const workloadColors = useMemo(() => {
    const colors = {};
    accountantWorkload.forEach((item, index) => {
      colors[item.name] = CHART_PALETTE[index % CHART_PALETTE.length];
    });
    colors.Other = "#94a3b8";
    return colors;
  }, [accountantWorkload]);

  const rows = useMemo(() => {
    const sortedOpen = [...reportTasks].sort((left, right) => {
      const byAssignee = String(left?.accountant_name || "").localeCompare(
        String(right?.accountant_name || "")
      );
      if (byAssignee !== 0) return byAssignee;
      return String(left?.title || left?.name || "").localeCompare(String(right?.title || right?.name || ""));
    });

    return sortedOpen.map((task, idx) => ({
      id: String(task?.id ?? task?.task_id ?? `o-${idx}`),
      task: task?.title || task?.name || "—",
      client: task?.client_name || "—",
      assignee: task?.accountant_name || "Unassigned",
      status: normalizeTaskStatus(task?.status),
      due: formatDate(task?.due_date || task?.deadline),
      service: task?.service_name || task?.service || "—",
    }));
  }, [reportTasks]);

  const filters = (
    <div className="flex min-w-0 flex-col gap-1 sm:w-44">
      <label className={LABEL_CLASS} htmlFor="workload-report-status">
        Status
      </label>
      <select
        id="workload-report-status"
        value={statusFilter}
        onChange={(event) => setStatusFilter(event.target.value)}
        className={CONTROL_CLASS}
      >
        {OPEN_WORK_STATUS_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <ReportShell
      reportKey={`workload-${statusFilter}`}
      title="Accountant Workload"
      description="Open tasks per accountant and the open-task list for the selected window."
      range={range}
      onRangeChange={setRange}
      filters={filters}
      exportPrefix={`accountant-workload-report-${statusFilter}`}
      chart={{
        kind: "bar",
        data: accountantWorkload,
        colors: workloadColors,
        emptyLabel: "No active accountant workload found.",
      }}
      table={{
        title: "Accountant Workload",
        description: "Open tasks per accountant (chart) and open-task list for the selected window.",
        columns: COLUMNS,
        rows,
        emptyMessage: EMPTY_MESSAGE,
      }}
    />
  );
}
