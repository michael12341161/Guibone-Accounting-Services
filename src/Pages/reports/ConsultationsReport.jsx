import React, { useMemo, useState } from "react";
import { normalizeReportAppointmentStatus as normalizeAppointmentStatus } from "../../utils/appointment_status";
import { firstNonEmptyString, readBracketMetaValue } from "../../utils/descriptionMeta";
import {
  APPOINTMENT_STATUS_COLORS,
  createDefaultReportRange,
  formatReportDate as formatDate,
  formatReportTime as formatTime,
} from "../../utils/reports";
import ReportShell, { CONTROL_CLASS, LABEL_CLASS } from "./ReportShell";
import {
  ALL_APPOINTMENT_STATUSES,
  APPOINTMENT_STATUS_OPTIONS,
  toChartSeries,
} from "./report_helpers";
import { useReportDataset } from "./useReportDataset";

const COLUMNS = [
  { key: "client", header: "Client" },
  { key: "title", header: "Title / Service" },
  { key: "date", header: "Date" },
  { key: "time", header: "Time" },
  { key: "status", header: "Status" },
];

const EMPTY_MESSAGE = "No consultation records in the selected range.";

// The scheduling list spells the status column four different ways.
const resolveConsultationStatus = (record) =>
  normalizeAppointmentStatus(
    record?.Status ?? record?.status ?? record?.Status_name ?? record?.status_name ?? ""
  );

// Total Consultations, sourced from the scheduling list.
export default function ConsultationsReport() {
  const [range, setRange] = useState(createDefaultReportRange);
  const [statusFilter, setStatusFilter] = useState(ALL_APPOINTMENT_STATUSES);
  const { filteredConsultations } = useReportDataset({ range, withConsultations: true });

  const reportConsultations = useMemo(() => {
    if (statusFilter === ALL_APPOINTMENT_STATUSES) return filteredConsultations;
    return filteredConsultations.filter((row) => resolveConsultationStatus(row) === statusFilter);
  }, [filteredConsultations, statusFilter]);

  const statusBreakdown = useMemo(() => {
    const counts = { Approved: 0, Pending: 0, Declined: 0, Completed: 0, Other: 0 };

    reportConsultations.forEach((row) => {
      const label = resolveConsultationStatus(row);
      counts[label] = (counts[label] || 0) + 1;
    });

    return toChartSeries(counts);
  }, [reportConsultations]);

  const rows = useMemo(
    () =>
      reportConsultations.map((record, idx) => {
        const description = String(record?.Description ?? record?.description ?? "");
        const dateRaw = record?.Date ?? record?.date ?? "";
        const dateStr = dateRaw ? String(dateRaw).slice(0, 10) : "";
        const timeRaw = firstNonEmptyString(
          record?.Time,
          record?.time,
          readBracketMetaValue(description, "Time")
        );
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
          id: String(record?.Scheduling_ID ?? record?.scheduling_id ?? record?.id ?? `c-${idx}`),
          client: record?.Client_name ?? record?.client_name ?? "-",
          title: title || "Consultation",
          date: dateStr ? formatDate(dateStr) : "-",
          time: formatTime(timeRaw),
          status: resolveConsultationStatus(record),
        };
      }),
    [reportConsultations]
  );

  const filters = (
    <div className="flex min-w-0 flex-col gap-1 sm:w-44">
      <label className={LABEL_CLASS} htmlFor="consultations-report-status">
        Status
      </label>
      <select
        id="consultations-report-status"
        value={statusFilter}
        onChange={(event) => setStatusFilter(event.target.value)}
        className={CONTROL_CLASS}
      >
        {APPOINTMENT_STATUS_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <ReportShell
      reportKey={`consultations-${statusFilter}`}
      title="Total Consultations"
      description="Consultation status mix and scheduling list in the selected window."
      range={range}
      onRangeChange={setRange}
      filters={filters}
      exportPrefix={`consultations-report-${statusFilter}`}
      chart={{
        kind: "pie",
        data: statusBreakdown,
        colors: APPOINTMENT_STATUS_COLORS,
        emptyLabel: EMPTY_MESSAGE,
      }}
      table={{
        title: "Total Consultation",
        description: "Consultation status mix and scheduling list in the selected window.",
        columns: COLUMNS,
        rows,
        emptyMessage: EMPTY_MESSAGE,
      }}
    />
  );
}
