import React, { useMemo, useState } from "react";
import { formatReportDate as formatDate } from "../../utils/reports";
import ReportShell, { CONTROL_CLASS, LABEL_CLASS } from "./ReportShell";
import {
  ALL_CLIENT_APPROVALS,
  CLIENT_APPROVAL_COLORS,
  CLIENT_APPROVAL_OPTIONS,
  normalizeApprovalLabel,
  resolveClientBusinessName,
  resolveClientDisplayName,
  resolveClientEmail,
  toChartSeries,
} from "./report_helpers";
import { useReportDataset } from "./useReportDataset";

const COLUMNS = [
  { key: "name", header: "Client" },
  { key: "email", header: "Email" },
  { key: "business", header: "Business" },
  { key: "approval", header: "Approval" },
  { key: "registered", header: "Registered" },
];

const EMPTY_MESSAGE = "No client records available.";

// Total Clients. This is a full directory rather than a windowed report, so the
// date range picker is hidden — the underlying list is never range-filtered.
export default function ClientsReport() {
  const [range, setRange] = useState("30d");
  const [approvalFilter, setApprovalFilter] = useState(ALL_CLIENT_APPROVALS);
  const { clients } = useReportDataset({ range, withClients: true });

  const reportClients = useMemo(() => {
    if (approvalFilter === ALL_CLIENT_APPROVALS) return clients;
    return clients.filter((client) => normalizeApprovalLabel(client) === approvalFilter);
  }, [approvalFilter, clients]);

  const approvalBreakdown = useMemo(() => {
    const counts = { Approved: 0, Pending: 0, Rejected: 0, Other: 0 };
    reportClients.forEach((client) => {
      const label = normalizeApprovalLabel(client);
      counts[label] = (counts[label] || 0) + 1;
    });
    return toChartSeries(counts);
  }, [reportClients]);

  const rows = useMemo(
    () =>
      reportClients.map((record, idx) => ({
        id: String(record?.id ?? record?.client_id ?? record?.Client_ID ?? `cl-${idx}`),
        name: resolveClientDisplayName(record),
        email: resolveClientEmail(record),
        business: resolveClientBusinessName(record),
        approval: normalizeApprovalLabel(record),
        registered: formatDate(
          record?.registered_at || record?.registeredAt || record?.created_at || record?.createdAt
        ),
      })),
    [reportClients]
  );

  const filters = (
    <div className="flex min-w-0 flex-col gap-1 sm:w-52">
      <label className={LABEL_CLASS} htmlFor="clients-report-approval">
        Approval status
      </label>
      <select
        id="clients-report-approval"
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
      reportKey={`clients-${approvalFilter}`}
      title="Total Clients"
      description="Approval status mix and the full client directory."
      range={range}
      onRangeChange={setRange}
      showRangeFilter={false}
      filters={filters}
      listCaption={
        approvalFilter === ALL_CLIENT_APPROVALS ? "All clients" : `${approvalFilter} clients`
      }
      exportPrefix={`clients-report-${approvalFilter}`}
      chart={{
        kind: "pie",
        data: approvalBreakdown,
        colors: CLIENT_APPROVAL_COLORS,
        emptyLabel: EMPTY_MESSAGE,
      }}
      table={{
        title: "Total Clients",
        description: "Approval status mix and full client directory.",
        columns: COLUMNS,
        rows,
        emptyMessage: EMPTY_MESSAGE,
      }}
    />
  );
}
