import React, { useMemo, useState } from "react";
import { createDefaultReportRange } from "../../utils/reports";
import ReportShell, { CONTROL_CLASS, LABEL_CLASS } from "./ReportShell";
import {
  ALL_PAYMENT_STATUSES,
  PAYMENT_STATUS_COLORS,
  PAYMENT_STATUS_OPTIONS,
  buildPaymentReportRows,
  resolvePaymentStatus,
  toChartSeries,
} from "./report_helpers";
import { useReportDataset } from "./useReportDataset";

const COLUMNS = [
  { key: "client", header: "Client" },
  { key: "service", header: "Service" },
  { key: "appointmentDate", header: "Appointment Date" },
  { key: "paymentDate", header: "Payment Date" },
  { key: "method", header: "Method" },
  { key: "reference", header: "Reference" },
  { key: "status", header: "Payment Status" },
];

const STATUS_COPY = {
  Pending: {
    title: "Total Pending Payment",
    description: "Payments still pending in the selected report window.",
    emptyMessage: "No pending payments in the selected range.",
  },
  Processing: {
    title: "Total Processing Payment",
    description: "Payments still processing in the selected report window.",
    emptyMessage: "No processing payments in the selected range.",
  },
  Paid: {
    title: "Total Paid",
    description: "Payments marked paid in the selected report window.",
    emptyMessage: "No paid payments in the selected range.",
  },
  Penalty: {
    title: "Total Penalty",
    description: "Payments currently marked as penalty in the selected report window.",
    emptyMessage: "No penalty payments in the selected range.",
  },
};

const ALL_COPY = {
  title: "Payment Report",
  description: "Payment status mix and payment records in the selected report window.",
  emptyMessage: "No payment records in the selected range.",
};

// Payment Report. The status selector reproduces the four separate payment
// reports the admin page used to expose, with an extra "all statuses" view.
export default function PaymentsReport() {
  const [range, setRange] = useState(createDefaultReportRange);
  const [statusFilter, setStatusFilter] = useState(ALL_PAYMENT_STATUSES);

  const { filteredPaymentAppointments } = useReportDataset({ range, withAppointments: true });

  const matchingPayments = useMemo(() => {
    if (statusFilter === ALL_PAYMENT_STATUSES) return filteredPaymentAppointments;
    return filteredPaymentAppointments.filter(
      (appointment) => resolvePaymentStatus(appointment) === statusFilter
    );
  }, [filteredPaymentAppointments, statusFilter]);

  const rows = useMemo(() => buildPaymentReportRows(matchingPayments), [matchingPayments]);

  const statusBreakdown = useMemo(() => {
    const counts = {};
    matchingPayments.forEach((appointment) => {
      const label = resolvePaymentStatus(appointment);
      counts[label] = (counts[label] || 0) + 1;
    });
    return toChartSeries(counts);
  }, [matchingPayments]);

  const copy = statusFilter === ALL_PAYMENT_STATUSES ? ALL_COPY : STATUS_COPY[statusFilter] ?? ALL_COPY;

  const filters = (
    <div className="flex min-w-0 flex-col gap-1 sm:w-52">
      <label className={LABEL_CLASS} htmlFor="payments-report-status">
        Payment status
      </label>
      <select
        id="payments-report-status"
        value={statusFilter}
        onChange={(event) => setStatusFilter(event.target.value)}
        className={CONTROL_CLASS}
      >
        {PAYMENT_STATUS_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <ReportShell
      reportKey={`payments-${statusFilter}`}
      title="Payment Report"
      description="Client payment records grouped by payment status for the selected window."
      range={range}
      onRangeChange={setRange}
      filters={filters}
      exportPrefix={`payments-report-${statusFilter}`}
      chart={{
        kind: "pie",
        data: statusBreakdown,
        colors: PAYMENT_STATUS_COLORS,
        emptyLabel: copy.emptyMessage,
      }}
      table={{
        title: copy.title,
        description: copy.description,
        columns: COLUMNS,
        rows,
        emptyMessage: copy.emptyMessage,
      }}
    />
  );
}
