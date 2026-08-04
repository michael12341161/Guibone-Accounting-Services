import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarRange, Download } from "lucide-react";
import { Button } from "../../components/UI/buttons";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../../components/UI/card";
import Barchart from "../../components/charts/Barchart";
import PieChart from "../../components/charts/PieChart";
import { DataTable } from "../../components/UI/table";
import { showSuccessToast } from "../../utils/feedback";
import {
  EXPORT_FORMATS,
  REPORT_PAGE_SIZE as PAGE_SIZE,
  createDefaultReportRange,
  exportRowsToCsv,
  exportRowsToExcel,
  exportRowsToPdf,
  formatReportRangeLabel,
  normalizeReportRange,
  safeFilenamePart,
} from "../../utils/reports";

const CONTROL_CLASS =
  "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-emerald-500/20";
const LABEL_CLASS = "text-[11px] font-medium uppercase tracking-wide text-slate-500";

// Shared frame for every report page: calendar range picker, per-report
// filters, the charts, and the paginated table with CSV/Excel/PDF export.
// Individual reports supply their data through `chart`/`charts` and `table` and
// stay free of layout code.
export default function ReportShell({
  reportKey,
  title,
  description,
  range,
  onRangeChange,
  showRangeFilter = true,
  defaultRange = null,
  filters = null,
  chart,
  charts,
  table,
  listCaption,
  exportPrefix = "report",
}) {
  const [exportFormat, setExportFormat] = useState("csv");
  const [currentPage, setCurrentPage] = useState(1);

  const rows = useMemo(() => (Array.isArray(table?.rows) ? table.rows : []), [table]);
  const columns = useMemo(() => (Array.isArray(table?.columns) ? table.columns : []), [table]);

  // A report may hand over a single chart or a list of them; both end up as a
  // list so the layout below only has one case to render.
  const chartList = useMemo(() => {
    const provided = Array.isArray(charts) ? charts.filter(Boolean) : [];
    if (provided.length > 0) return provided;
    return chart ? [chart] : [];
  }, [chart, charts]);

  const rowCount = rows.length;
  const totalPages = Math.max(1, Math.ceil(rowCount / PAGE_SIZE));

  const { start: rangeStart, end: rangeEnd } = useMemo(() => normalizeReportRange(range), [range]);
  const rangeLabel = useMemo(() => formatReportRangeLabel(range), [range]);

  // Each date input owns one end of the window; clearing one leaves that side
  // open, and clearing both widens the report back to every record.
  const handleRangeEdge = useCallback(
    (edge, value) => {
      onRangeChange?.({ start: rangeStart, end: rangeEnd, [edge]: value });
    },
    [onRangeChange, rangeEnd, rangeStart]
  );

  // Any change of report or filter should return the reader to the first page.
  useEffect(() => {
    setCurrentPage(1);
  }, [reportKey, range, rowCount]);

  useEffect(() => {
    setCurrentPage((page) => Math.min(Math.max(1, page), totalPages));
  }, [totalPages]);

  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const pagedRows = rows.slice(startIndex, startIndex + PAGE_SIZE);
  const canPrev = currentPage > 1;
  const canNext = currentPage < totalPages;

  // The row number is display-only: it counts through the whole report rather
  // than restarting each page, and stays out of `columns` so exports (which read
  // row[key] and would only find blanks) keep the report's own shape.
  const tableColumns = useMemo(
    () => [
      {
        key: "index",
        header: "#",
        width: "6%",
        render: (_value, _row, rowIndex) => startIndex + rowIndex + 1,
      },
      ...columns,
    ],
    [columns, startIndex]
  );

  const handleExport = useCallback(() => {
    const base = `${safeFilenamePart(exportPrefix)}-${safeFilenamePart(rangeLabel)}`;
    const docTitle = `${title} — ${rangeLabel}`;

    if (exportFormat === "csv") {
      const filename = `${base}.csv`;
      exportRowsToCsv(filename, columns, rows);
      showSuccessToast(`Download started: ${filename}`);
      return;
    }
    if (exportFormat === "excel") {
      const filename = `${base}.xlsx`;
      exportRowsToExcel(filename, columns, rows);
      showSuccessToast(`Download started: ${filename}`);
      return;
    }

    const filename = `${base}.pdf`;
    exportRowsToPdf(filename, docTitle, columns, rows);
    showSuccessToast(`Download started: ${filename}`);
  }, [columns, exportFormat, exportPrefix, rangeLabel, rows, title]);

  return (
    <div className="space-y-4">
      <Card compact>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-slate-50/80 p-3 sm:flex-row sm:flex-wrap sm:items-end sm:gap-3">
            {showRangeFilter ? (
              <>
                <div className="flex min-w-0 flex-col gap-1 sm:w-40">
                  <label className={LABEL_CLASS} htmlFor={`${reportKey}-range-start`}>
                    Date from
                  </label>
                  <input
                    id={`${reportKey}-range-start`}
                    type="date"
                    value={rangeStart}
                    max={rangeEnd || undefined}
                    onChange={(event) => handleRangeEdge("start", event.target.value)}
                    className={CONTROL_CLASS}
                  />
                </div>

                <div className="flex min-w-0 flex-col gap-1 sm:w-40">
                  <label className={LABEL_CLASS} htmlFor={`${reportKey}-range-end`}>
                    Date to
                  </label>
                  <input
                    id={`${reportKey}-range-end`}
                    type="date"
                    value={rangeEnd}
                    min={rangeStart || undefined}
                    onChange={(event) => handleRangeEdge("end", event.target.value)}
                    className={CONTROL_CLASS}
                  />
                </div>

                <Button
                  variant="secondary"
                  size="sm"
                  type="button"
                  className="w-full sm:mb-0.5 sm:w-auto"
                  onClick={() => onRangeChange?.(defaultRange ?? createDefaultReportRange())}
                >
                  <CalendarRange className="h-3.5 w-3.5" />
                  Reset dates
                </Button>
              </>
            ) : null}

            {filters}

            <div className="flex min-w-0 flex-col gap-1 sm:w-44">
              <label className={LABEL_CLASS} htmlFor={`${reportKey}-export-format`}>
                Export as
              </label>
              <select
                id={`${reportKey}-export-format`}
                value={exportFormat}
                onChange={(event) => setExportFormat(event.target.value)}
                className={CONTROL_CLASS}
              >
                {EXPORT_FORMATS.map((format) => (
                  <option key={format.value} value={format.value}>
                    {format.label}
                  </option>
                ))}
              </select>
            </div>

            <Button
              variant="success"
              size="sm"
              className="w-full sm:mb-0.5 sm:w-auto"
              onClick={handleExport}
              type="button"
            >
              <Download className="h-3.5 w-3.5" />
              Export
            </Button>
          </div>

          {chartList.map((item, index) => (
            <Card key={item.key ?? `chart-${index}`} compact className="shadow-none">
              <CardHeader>
                <CardTitle>{item.title || table?.title || title}</CardTitle>
                <CardDescription>{item.description || table?.description || description}</CardDescription>
              </CardHeader>
              <CardContent>
                {item.kind === "bar" ? (
                  <Barchart
                    data={item.data}
                    colors={item.colors}
                    barSize={34}
                    showLegend={item.showLegend}
                    emptyLabel={item.emptyLabel}
                  />
                ) : (
                  <PieChart data={item.data} colors={item.colors} emptyLabel={item.emptyLabel} />
                )}
              </CardContent>
            </Card>
          ))}

          <Card compact className="shadow-none">
            <CardHeader>
              <CardTitle>List</CardTitle>
              <CardDescription>
                {[
                  `${rowCount} row${rowCount === 1 ? "" : "s"}`,
                  listCaption,
                  showRangeFilter ? rangeLabel : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <DataTable
                columns={tableColumns}
                rows={pagedRows}
                keyField="id"
                compact
                striped={false}
                emptyMessage={table?.emptyMessage}
                className="shadow-none"
              />
              <div className="flex flex-col items-center justify-between gap-2 sm:flex-row">
                <div className="text-xs text-slate-600">
                  Showing <span className="font-medium">{rowCount === 0 ? 0 : startIndex + 1}</span>-
                  <span className="font-medium">{Math.min(startIndex + PAGE_SIZE, rowCount)}</span> of{" "}
                  <span className="font-medium">{rowCount}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    type="button"
                    onClick={() => {
                      if (canPrev) setCurrentPage((prev) => prev - 1);
                    }}
                    disabled={!canPrev}
                  >
                    Previous
                  </Button>
                  <div className="text-xs text-slate-600">
                    Page <span className="font-medium">{currentPage}</span> of{" "}
                    <span className="font-medium">{totalPages}</span>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    type="button"
                    onClick={() => {
                      if (canNext) setCurrentPage((prev) => prev + 1);
                    }}
                    disabled={!canNext}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </CardContent>
      </Card>
    </div>
  );
}

export { CONTROL_CLASS, LABEL_CLASS };
