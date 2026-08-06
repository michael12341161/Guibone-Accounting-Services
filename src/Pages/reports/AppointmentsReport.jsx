import React, { useMemo, useState } from "react";
import { normalizeReportAppointmentStatus as normalizeAppointmentStatus } from "../../utils/appointment_status";
import { firstNonEmptyString, readBracketMetaValue } from "../../utils/descriptionMeta";
import {
  APPOINTMENT_STATUS_COLORS,
  createDefaultReportRange,
  formatReportDate as formatDate,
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
  { key: "service", header: "Service" },
  { key: "date", header: "Date" },
  { key: "status", header: "Status" },
  { key: "notes", header: "Notes" },
];

const EMPTY_MESSAGE = "No appointment activity in the selected range.";

// Total Appointments. Service and notes fall back to the bracket metadata the
// appointment description carries when the dedicated columns are empty.
export default function AppointmentsReport() {
  const [range, setRange] = useState(createDefaultReportRange);
  const [statusFilter, setStatusFilter] = useState(ALL_APPOINTMENT_STATUSES);
  const { filteredAppointments } = useReportDataset({ range, withAppointments: true });

  const reportAppointments = useMemo(() => {
    if (statusFilter === ALL_APPOINTMENT_STATUSES) return filteredAppointments;
    return filteredAppointments.filter(
      (appointment) => normalizeAppointmentStatus(appointment?.status) === statusFilter
    );
  }, [filteredAppointments, statusFilter]);

  const statusBreakdown = useMemo(() => {
    const counts = { Approved: 0, Pending: 0, Declined: 0, Completed: 0, Other: 0 };

    reportAppointments.forEach((appointment) => {
      const label = normalizeAppointmentStatus(appointment?.status);
      counts[label] = (counts[label] || 0) + 1;
    });

    return toChartSeries(counts);
  }, [reportAppointments]);

  const rows = useMemo(
    () =>
      reportAppointments.map((record, idx) => {
        const description = String(record?.Description ?? record?.description ?? "");
        const service = firstNonEmptyString(
          record?.service_name,
          record?.service,
          readBracketMetaValue(description, "Service"),
          record?.Name
        );
        const notes = firstNonEmptyString(
          record?.notes,
          record?.Notes,
          readBracketMetaValue(description, "Notes")
        );

        return {
          id: String(record?.id ?? record?.appointment_id ?? `a-${idx}`),
          client: record?.client_name || record?.Client_name || "-",
          service: service || "-",
          date: formatDate(record?.date || record?.Date),
          status: normalizeAppointmentStatus(record?.status),
          notes: notes ? notes.slice(0, 200) : "-",
        };
      }),
    [reportAppointments]
  );

  const filters = (
    <div className="flex min-w-0 flex-col gap-1 sm:w-44">
      <label className={LABEL_CLASS} htmlFor="appointments-report-status">
        Status
      </label>
      <select
        id="appointments-report-status"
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
      reportKey={`appointments-${statusFilter}`}
      title="Total Appointments"
      description="Appointment status mix and appointment list in the selected window."
      range={range}
      onRangeChange={setRange}
      filters={filters}
      exportPrefix={`appointments-report-${statusFilter}`}
      chart={{
        kind: "pie",
        data: statusBreakdown,
        colors: APPOINTMENT_STATUS_COLORS,
        emptyLabel: EMPTY_MESSAGE,
      }}
      table={{
        title: "Total Appointment",
        description: "Appointment status mix and appointment list in the selected window.",
        columns: COLUMNS,
        rows,
        emptyMessage: EMPTY_MESSAGE,
      }}
    />
  );
}
