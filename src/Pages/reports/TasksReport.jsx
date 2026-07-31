import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import {
  CHART_PALETTE,
  TASK_STATUS_COLORS,
  createDefaultReportRange,
  formatReportDate as formatDate,
  normalizeTaskStatus,
} from "../../utils/reports";
import ReportShell, { CONTROL_CLASS, LABEL_CLASS } from "./ReportShell";
import {
  ALL_WORK_EMPLOYEES,
  ALL_WORK_SERVICES,
  ALL_WORK_STATUSES,
  WORK_STATUS_OPTIONS,
  resolveEmployeeDisplayName,
  resolveTaskAssigneeName,
  resolveTaskEmployeeFilterValue,
  resolveTaskServiceFilterValue,
  resolveTaskServiceName,
  resolveUserId,
  toChartSeries,
} from "./report_helpers";
import { useReportDataset } from "./useReportDataset";

const COLUMNS = [
  { key: "task", header: "Task" },
  { key: "client", header: "Client" },
  { key: "service", header: "Service" },
  { key: "status", header: "Status" },
  { key: "due", header: "Due Date" },
  { key: "assignee", header: "Assigned To" },
];

// Beyond this the bars stop being readable, so the rest is folded into a single
// bucket rather than dropped from the totals.
const MAX_SERVICE_BARS = 8;
const OTHER_SERVICES_LABEL = "Other services";

// Total Tasks. `withEmployeeFilter` is what separates the admin view (which can
// break work down per staff member, using the user directory) from the
// secretary/accountant view, which never loaded that directory.
export default function TasksReport({ withEmployeeFilter = false }) {
  const [range, setRange] = useState(createDefaultReportRange);
  const [employeeFilter, setEmployeeFilter] = useState(ALL_WORK_EMPLOYEES);
  const [serviceFilter, setServiceFilter] = useState(ALL_WORK_SERVICES);
  const [statusFilter, setStatusFilter] = useState(ALL_WORK_STATUSES);
  const [isEmployeePickerOpen, setIsEmployeePickerOpen] = useState(false);
  const [employeeSearch, setEmployeeSearch] = useState("");
  const employeePickerRef = useRef(null);

  const { filteredTasks, teamMembers, employeeNameById } = useReportDataset({
    range,
    withTasks: true,
    withUsers: withEmployeeFilter,
  });

  useEffect(() => {
    if (!isEmployeePickerOpen) return undefined;

    const handlePointerDown = (event) => {
      if (employeePickerRef.current?.contains(event.target)) return;
      setIsEmployeePickerOpen(false);
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") setIsEmployeePickerOpen(false);
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isEmployeePickerOpen]);

  const employeeOptions = useMemo(() => {
    if (!withEmployeeFilter) return [];

    const optionsByValue = new Map();

    teamMembers.forEach((user) => {
      const id = resolveUserId(user);
      if (!id) return;
      optionsByValue.set(`id:${id}`, { value: `id:${id}`, label: resolveEmployeeDisplayName(user) });
    });

    filteredTasks.forEach((task) => {
      const value = resolveTaskEmployeeFilterValue(task);
      if (!optionsByValue.has(value)) {
        optionsByValue.set(value, { value, label: resolveTaskAssigneeName(task, employeeNameById) });
      }
    });

    return [
      { value: ALL_WORK_EMPLOYEES, label: "All employees" },
      ...Array.from(optionsByValue.values()).sort((left, right) => left.label.localeCompare(right.label)),
    ];
  }, [employeeNameById, filteredTasks, teamMembers, withEmployeeFilter]);

  // Drop a stale selection when the employee disappears from the current range.
  useEffect(() => {
    if (
      employeeFilter !== ALL_WORK_EMPLOYEES &&
      !employeeOptions.some((option) => option.value === employeeFilter)
    ) {
      setEmployeeFilter(ALL_WORK_EMPLOYEES);
    }
  }, [employeeFilter, employeeOptions]);

  const selectedEmployeeLabel = useMemo(
    () => employeeOptions.find((option) => option.value === employeeFilter)?.label ?? "All employees",
    [employeeFilter, employeeOptions]
  );

  // Services come from the tasks themselves: the report never needs the full
  // catalogue, only the services actually worked on inside the window.
  const serviceOptions = useMemo(() => {
    const optionsByValue = new Map();

    filteredTasks.forEach((task) => {
      const value = resolveTaskServiceFilterValue(task);
      if (!optionsByValue.has(value)) {
        optionsByValue.set(value, { value, label: resolveTaskServiceName(task) });
      }
    });

    return [
      { value: ALL_WORK_SERVICES, label: "All services" },
      ...Array.from(optionsByValue.values()).sort((left, right) => left.label.localeCompare(right.label)),
    ];
  }, [filteredTasks]);

  // Drop a stale selection when the service disappears from the current range.
  useEffect(() => {
    if (
      serviceFilter !== ALL_WORK_SERVICES &&
      !serviceOptions.some((option) => option.value === serviceFilter)
    ) {
      setServiceFilter(ALL_WORK_SERVICES);
    }
  }, [serviceFilter, serviceOptions]);

  const visibleEmployeeOptions = useMemo(() => {
    const query = employeeSearch.trim().toLowerCase();
    if (!query) return employeeOptions;
    return employeeOptions.filter((option) => option.label.toLowerCase().includes(query));
  }, [employeeOptions, employeeSearch]);

  const reportTasks = useMemo(
    () =>
      filteredTasks.filter((task) => {
        const matchesEmployee =
          !withEmployeeFilter ||
          employeeFilter === ALL_WORK_EMPLOYEES ||
          resolveTaskEmployeeFilterValue(task) === employeeFilter;
        const matchesService =
          serviceFilter === ALL_WORK_SERVICES || resolveTaskServiceFilterValue(task) === serviceFilter;
        const matchesStatus =
          statusFilter === ALL_WORK_STATUSES || normalizeTaskStatus(task?.status) === statusFilter;
        return matchesEmployee && matchesService && matchesStatus;
      }),
    [employeeFilter, filteredTasks, serviceFilter, statusFilter, withEmployeeFilter]
  );

  const statusBreakdown = useMemo(() => {
    const counts = {
      Completed: 0,
      "In Progress": 0,
      "Not Started": 0,
      Incomplete: 0,
      Overdue: 0,
      Declined: 0,
      Other: 0,
    };

    reportTasks.forEach((task) => {
      const label = normalizeTaskStatus(task?.status);
      counts[label] = (counts[label] || 0) + 1;
    });

    return toChartSeries(counts);
  }, [reportTasks]);

  const serviceBreakdown = useMemo(() => {
    const counts = new Map();
    reportTasks.forEach((task) => {
      const label = resolveTaskServiceName(task);
      counts.set(label, (counts.get(label) || 0) + 1);
    });

    const ranked = Array.from(counts.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((left, right) => right.value - left.value || left.name.localeCompare(right.name));

    if (ranked.length <= MAX_SERVICE_BARS) return ranked;

    const remainder = ranked
      .slice(MAX_SERVICE_BARS)
      .reduce((total, item) => total + item.value, 0);

    return [...ranked.slice(0, MAX_SERVICE_BARS), { name: OTHER_SERVICES_LABEL, value: remainder }];
  }, [reportTasks]);

  const serviceColors = useMemo(() => {
    const colors = {};
    serviceBreakdown.forEach((item, index) => {
      colors[item.name] = CHART_PALETTE[index % CHART_PALETTE.length];
    });
    colors[OTHER_SERVICES_LABEL] = "#94a3b8";
    colors.Other = "#94a3b8";
    return colors;
  }, [serviceBreakdown]);

  const rows = useMemo(
    () =>
      reportTasks.map((task, idx) => ({
        id: String(task?.id ?? task?.task_id ?? `w-${idx}`),
        task: task?.title || task?.name || "—",
        client: task?.client_name || "—",
        // Same label the service filter and the service chart use, so a row
        // always reads back the bucket it was counted under.
        service: resolveTaskServiceName(task),
        status: normalizeTaskStatus(task?.status),
        due: formatDate(task?.due_date || task?.deadline),
        assignee: withEmployeeFilter
          ? resolveTaskAssigneeName(task, employeeNameById)
          : task?.accountant_name || "Unassigned",
      })),
    [employeeNameById, reportTasks, withEmployeeFilter]
  );

  const filters = (
    <>
      {withEmployeeFilter ? (
        <div
          ref={employeePickerRef}
          className="relative flex min-w-0 flex-col gap-1 sm:min-w-[12rem] sm:max-w-xs"
        >
          <label className={LABEL_CLASS} htmlFor="tasks-report-employee-button">
            Employee
          </label>
          <button
            id="tasks-report-employee-button"
            type="button"
            aria-haspopup="listbox"
            aria-expanded={isEmployeePickerOpen}
            onClick={() => {
              setEmployeeSearch("");
              setIsEmployeePickerOpen((open) => !open);
            }}
            className="flex w-full items-center justify-between gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-left text-sm text-slate-700 outline-none transition-colors hover:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20"
          >
            <span className="min-w-0 truncate">{selectedEmployeeLabel}</span>
            <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
          </button>
          {isEmployeePickerOpen ? (
            <div className="absolute left-0 top-full z-30 mt-2 w-full min-w-[16rem] rounded-md border border-slate-200 bg-white p-2 shadow-xl">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  autoFocus
                  value={employeeSearch}
                  onChange={(event) => setEmployeeSearch(event.target.value)}
                  placeholder="Search employee"
                  className="w-full rounded-md border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-sm outline-none focus:border-emerald-400 focus:bg-white focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>
              <div role="listbox" aria-label="Employees" className="mt-2 max-h-64 overflow-y-auto py-1">
                {visibleEmployeeOptions.length > 0 ? (
                  visibleEmployeeOptions.map((option) => {
                    const selected = option.value === employeeFilter;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        onClick={() => {
                          setEmployeeFilter(option.value);
                          setIsEmployeePickerOpen(false);
                          setEmployeeSearch("");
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
      ) : null}

      <div className="flex min-w-0 flex-col gap-1 sm:w-52">
        <label className={LABEL_CLASS} htmlFor="tasks-report-service">
          Service
        </label>
        <select
          id="tasks-report-service"
          value={serviceFilter}
          onChange={(event) => setServiceFilter(event.target.value)}
          className={CONTROL_CLASS}
        >
          {serviceOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      <div className="flex min-w-0 flex-col gap-1 sm:w-44">
        <label className={LABEL_CLASS} htmlFor="tasks-report-status">
          Status
        </label>
        <select
          id="tasks-report-status"
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
          className={CONTROL_CLASS}
        >
          {WORK_STATUS_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
    </>
  );

  return (
    <ReportShell
      reportKey={`tasks-${employeeFilter}-${serviceFilter}-${statusFilter}`}
      title="Total Tasks"
      description="Task status mix and work records in the selected report window."
      range={range}
      onRangeChange={setRange}
      filters={filters}
      exportPrefix="tasks-report"
      charts={[
        {
          key: "status",
          kind: "pie",
          title: "Tasks by Status",
          description: "Task status mix in the selected report window.",
          data: statusBreakdown,
          colors: TASK_STATUS_COLORS,
          emptyLabel: "No work records match the selected filters.",
        },
        {
          key: "service",
          kind: "bar",
          title: "Tasks by Service",
          description: "Tasks per service in the selected report window.",
          data: serviceBreakdown,
          colors: serviceColors,
          showLegend: true,
          emptyLabel: "No services match the selected filters.",
        },
      ]}
      table={{
        title: "Total Tasks",
        description: "Task status mix and employee work records in the selected report window.",
        columns: COLUMNS,
        rows,
        emptyMessage: "No work records match the selected filters.",
      }}
    />
  );
}
