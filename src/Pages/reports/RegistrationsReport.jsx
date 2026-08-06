import React, { useMemo, useState } from "react";
import {
  CHART_PALETTE,
  createDefaultReportRange,
  formatReportDate as formatDate,
  parseDateValue,
} from "../../utils/reports";
import ReportShell, { CONTROL_CLASS, LABEL_CLASS } from "./ReportShell";
import {
  ALL_CLIENT_APPROVALS,
  CLIENT_APPROVAL_OPTIONS,
  MONTHLY_REGISTRATION_BAR_COLOR,
  normalizeApprovalLabel,
  resolveClientDisplayName,
  resolveClientEmail,
} from "./report_helpers";
import { useReportDataset } from "./useReportDataset";

const COLUMNS = [
  { key: "name", header: "Client" },
  { key: "email", header: "Email" },
  { key: "registered", header: "Registered" },
  { key: "approval", header: "Approval" },
];

const EMPTY_MESSAGE = "No client registrations in the selected range.";

const resolveRegisteredAt = (client) =>
  client?.registered_at || client?.registeredAt || client?.created_at || client?.createdAt;

// Total Client Registrations: clients whose registration date falls in the
// selected window, grouped by month in the chart.
export default function RegistrationsReport() {
  const [range, setRange] = useState(createDefaultReportRange);
  const [approvalFilter, setApprovalFilter] = useState(ALL_CLIENT_APPROVALS);
  const { clientsRegisteredInRange } = useReportDataset({ range, withClients: true });

  const reportRegistrations = useMemo(() => {
    if (approvalFilter === ALL_CLIENT_APPROVALS) return clientsRegisteredInRange;
    return clientsRegisteredInRange.filter(
      (client) => normalizeApprovalLabel(client) === approvalFilter
    );
  }, [approvalFilter, clientsRegisteredInRange]);

  const registrationByMonth = useMemo(() => {
    const byMonth = new Map();

    reportRegistrations.forEach((client) => {
      const parsed = parseDateValue(resolveRegisteredAt(client));
      if (!parsed) return;
      const key = `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, "0")}`;
      byMonth.set(key, (byMonth.get(key) || 0) + 1);
    });

    return Array.from(byMonth.entries())
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, value]) => {
        const labelDate = parseDateValue(`${key}-01`);
        return {
          name: labelDate
            ? labelDate.toLocaleDateString(undefined, { month: "short", year: "numeric" })
            : key,
          value,
        };
      });
  }, [reportRegistrations]);

  const registrationBarColors = useMemo(() => {
    const colors = {};
    registrationByMonth.forEach((item, index) => {
      colors[item.name] = CHART_PALETTE[index % CHART_PALETTE.length];
    });
    colors.Other = MONTHLY_REGISTRATION_BAR_COLOR;
    return colors;
  }, [registrationByMonth]);

  const rows = useMemo(
    () =>
      reportRegistrations.map((record, idx) => ({
        id: String(record?.id ?? record?.client_id ?? record?.Client_ID ?? `r-${idx}`),
        name: resolveClientDisplayName(record),
        email: resolveClientEmail(record),
        registered: formatDate(resolveRegisteredAt(record)),
        approval: normalizeApprovalLabel(record),
      })),
    [reportRegistrations]
  );

  const filters = (
    <div className="flex min-w-0 flex-col gap-1 sm:w-52">
      <label className={LABEL_CLASS} htmlFor="registrations-report-approval">
        Approval status
      </label>
      <select
        id="registrations-report-approval"
        value={approvalFilter}
        onChange={(event) => setApprovalFilter(event.target.value)}
        className={CONTROL_CLASS}
      >
        {CLIENT_APPROVAL_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <ReportShell
      reportKey={`registrations-${approvalFilter}`}
      title="Total Client Registrations"
      description="Clients whose registration date falls in the selected window, grouped by month."
      range={range}
      onRangeChange={setRange}
      filters={filters}
      exportPrefix={`client-registrations-report-${approvalFilter}`}
      chart={{
        kind: "bar",
        data: registrationByMonth,
        colors: registrationBarColors,
        emptyLabel: EMPTY_MESSAGE,
      }}
      table={{
        title: "Total Client Registrations",
        description:
          "Clients whose registration date falls in the selected window, grouped by month in the chart.",
        columns: COLUMNS,
        rows,
        emptyMessage: EMPTY_MESSAGE,
      }}
    />
  );
}
