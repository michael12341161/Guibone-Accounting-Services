import React, { useMemo, useState } from "react";
import { createAllTimeReportRange, formatReportDate as formatDate } from "../../utils/reports";
import ReportShell, { CONTROL_CLASS, LABEL_CLASS } from "./ReportShell";
import {
  ALL_EMPLOYEE_STATUSES,
  EMPLOYEE_STATUS_OPTIONS,
  ROLE_COLORS,
  normalizeRoleLabel,
  resolveEmployeeCreatedAt,
  resolveEmployeeDisplayName,
  resolveEmployeeEmail,
  resolveEmployeeRole,
  resolveEmployeeStatus,
  resolveEmployeeUsername,
  toChartSeries,
} from "./report_helpers";
import { useReportDataset } from "./useReportDataset";

const COLUMNS = [
  { key: "name", header: "Name" },
  { key: "username", header: "Username" },
  { key: "email", header: "Email" },
  { key: "role", header: "Role" },
  { key: "status", header: "Status" },
  { key: "created", header: "Date Added" },
];

const EMPTY_MESSAGE = "No employee accounts found.";

// Total Employees: staff accounts only, excluding admin and client accounts.
// Like the client directory it lists everyone by default, with the calendar
// narrowing the list by the date each account was added.
export default function EmployeesReport() {
  const [range, setRange] = useState(createAllTimeReportRange);
  const [statusFilter, setStatusFilter] = useState(ALL_EMPLOYEE_STATUSES);
  const { teamMembersInRange } = useReportDataset({ range, withUsers: true });

  const reportMembers = useMemo(() => {
    if (statusFilter === ALL_EMPLOYEE_STATUSES) return teamMembersInRange;
    return teamMembersInRange.filter((user) => resolveEmployeeStatus(user) === statusFilter);
  }, [statusFilter, teamMembersInRange]);

  const roleBreakdown = useMemo(() => {
    const counts = { Admin: 0, Secretary: 0, Accountant: 0, Other: 0 };

    reportMembers.forEach((user) => {
      const label = normalizeRoleLabel(user);
      if (counts[label] === undefined) {
        counts.Other += 1;
      } else {
        counts[label] += 1;
      }
    });

    return toChartSeries(counts);
  }, [reportMembers]);

  const rows = useMemo(
    () =>
      reportMembers.map((record, idx) => ({
        id: String(record?.id ?? record?.user_id ?? record?.User_ID ?? `u-${idx}`),
        name: resolveEmployeeDisplayName(record),
        username: resolveEmployeeUsername(record),
        email: resolveEmployeeEmail(record),
        role: resolveEmployeeRole(record),
        status: resolveEmployeeStatus(record),
        created: formatDate(resolveEmployeeCreatedAt(record)),
      })),
    [reportMembers]
  );

  const filters = (
    <div className="flex min-w-0 flex-col gap-1 sm:w-44">
      <label className={LABEL_CLASS} htmlFor="employees-report-status">
        Status
      </label>
      <select
        id="employees-report-status"
        value={statusFilter}
        onChange={(event) => setStatusFilter(event.target.value)}
        className={CONTROL_CLASS}
      >
        {EMPLOYEE_STATUS_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <ReportShell
      reportKey={`employees-${statusFilter}`}
      title="Total Employees"
      description="Staff roles (excluding admin and client accounts) and the team directory."
      range={range}
      onRangeChange={setRange}
      defaultRange={createAllTimeReportRange()}
      filters={filters}
      listCaption={statusFilter === ALL_EMPLOYEE_STATUSES ? "All staff" : `${statusFilter} staff`}
      exportPrefix={`employees-report-${statusFilter}`}
      chart={{
        kind: "pie",
        data: roleBreakdown,
        colors: ROLE_COLORS,
        emptyLabel: EMPTY_MESSAGE,
      }}
      table={{
        title: "Total Employees",
        description: "Staff roles (excluding admin and client accounts) and team directory.",
        columns: COLUMNS,
        rows,
        emptyMessage: EMPTY_MESSAGE,
      }}
    />
  );
}
