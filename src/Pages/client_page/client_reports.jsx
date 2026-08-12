import React, { useEffect, useMemo, useState } from "react";
import { Download, Eye, FileText, Inbox } from "lucide-react";
import { AUTO_REFRESH_INTERVAL_MS, startAutoRefresh } from "../../components/auto/autoRefreshConfig";
import { Button } from "../../components/UI/buttons";
import { Card, CardContent, CardDescription, CardHeader } from "../../components/UI/card";
import { Modal } from "../../components/UI/modal";
import { api } from "../../services/api";
import {
  REPORT_TYPE_FILTER_OPTIONS,
  formatReportDateTime,
  formatReportFileSize,
  getReportCategoryBadgeClass,
  getReportCategoryLabel,
  resolveReportUrl,
} from "../../utils/client_reports";
import { useErrorToastState } from "../../utils/feedback";

const FILTER_CLASS =
  "h-9 rounded-md border border-slate-200 bg-white px-3 text-xs text-slate-900 shadow-sm transition-colors " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 " +
  "dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus-visible:ring-offset-slate-900";

/**
 * The client's own copy of every audit and tax report prepared for them.
 *
 * Read-only by design: reports arrive from an admin or secretary, and the same
 * PDF is also emailed. This page is the durable copy - the one place it can
 * always be found again after the email is buried.
 */
export default function ClientReportsPage() {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState("");
  const [viewerReport, setViewerReport] = useState(null);
  const [, setError] = useErrorToastState("");

  const loadReports = async ({ silent } = { silent: false }) => {
    try {
      if (!silent) setLoading(true);

      const response = await api.get("client_report_list.php");
      setReports(Array.isArray(response?.data?.reports) ? response.data.reports : []);
    } catch (requestError) {
      setError(requestError?.response?.data?.message || requestError?.message || "Unable to load your reports.");
      if (!silent) setReports([]);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;

    if (active) {
      void loadReports({ silent: false });
    }

    const interval = startAutoRefresh(() => {
      if (active) {
        void loadReports({ silent: true });
      }
    }, AUTO_REFRESH_INTERVAL_MS);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filteredReports = useMemo(() => {
    if (!typeFilter) {
      return reports;
    }

    return reports.filter((report) => String(report?.report_type || "") === typeFilter);
  }, [reports, typeFilter]);

  const summary = useMemo(() => {
    const taxCount = reports.filter((report) => String(report?.report_type || "") === "tax").length;
    const auditCount = reports.filter((report) => String(report?.report_type || "") === "audit").length;
    const latest = reports[0] || null;

    return { total: reports.length, taxCount, auditCount, latest };
  }, [reports]);

  const viewerUrl = resolveReportUrl(viewerReport?.filepath);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title="My Reports"
          description="Audit and tax reports prepared for you. Each report is also emailed to you when it is uploaded."
        />
        <CardContent>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            <Card compact>
              <CardContent className="space-y-1">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Total Reports</div>
                <div className="text-2xl font-semibold text-slate-900 dark:text-slate-100">{summary.total}</div>
              </CardContent>
            </Card>
            <Card compact>
              <CardContent className="space-y-1">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Tax Reports</div>
                <div className="text-2xl font-semibold text-slate-900 dark:text-slate-100">{summary.taxCount}</div>
                <CardDescription>VAT and Non-VAT filings.</CardDescription>
              </CardContent>
            </Card>
            <Card compact>
              <CardContent className="space-y-1">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Audit Reports</div>
                <div className="text-2xl font-semibold text-slate-900 dark:text-slate-100">{summary.auditCount}</div>
              </CardContent>
            </Card>
            <Card compact variant={summary.latest ? "success" : undefined}>
              <CardContent className="space-y-1">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Latest Report</div>
                <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {summary.latest ? getReportCategoryLabel(summary.latest) : "Nothing uploaded yet"}
                </div>
                <CardDescription>
                  {summary.latest ? formatReportDateTime(summary.latest.uploaded_at) : "New reports will appear here."}
                </CardDescription>
              </CardContent>
            </Card>
          </div>
        </CardContent>
      </Card>

      <Card className="min-w-0">
        <CardHeader
          title="Report History"
          description="Open a report to preview it, or download the PDF to keep your own copy."
          action={
            <select
              className={FILTER_CLASS}
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value)}
              aria-label="Filter by report type"
            >
              {REPORT_TYPE_FILTER_OPTIONS.map((option) => (
                <option key={option.value || "all"} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          }
        />
        <CardContent>
          {loading ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-8 text-sm text-slate-500">
              Loading your reports...
            </div>
          ) : !filteredReports.length ? (
            <div className="grid place-items-center rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-12 text-center">
              <div className="max-w-sm space-y-3">
                <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-slate-100 text-slate-500">
                  <Inbox className="h-6 w-6" />
                </div>
                <div className="text-lg font-semibold text-slate-900">
                  {reports.length ? "No reports of this type yet" : "No reports yet"}
                </div>
                <div className="text-sm text-slate-500">
                  {reports.length
                    ? "Try switching the filter back to all reports."
                    : "Once an audit or tax report is prepared for you, it will show up here and be emailed to you."}
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
              {filteredReports.map((report) => (
                <div
                  key={report.id}
                  className="rounded-xl border border-slate-200 bg-white px-4 py-4 dark:border-slate-700 dark:bg-slate-900"
                >
                  <div className="space-y-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <FileText className="h-4 w-4 text-slate-500" />
                          <div className="truncate font-semibold text-slate-900 dark:text-slate-100">
                            {report.title || getReportCategoryLabel(report)}
                          </div>
                        </div>
                        <div className="mt-2 truncate text-sm text-slate-600 dark:text-slate-300">
                          {report.filename || "report.pdf"}
                        </div>
                        <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                          {formatReportDateTime(report.uploaded_at)}
                          {formatReportFileSize(report.file_size) ? ` - ${formatReportFileSize(report.file_size)}` : ""}
                        </div>
                      </div>
                      <span
                        className={`inline-flex shrink-0 rounded-full border px-2.5 py-1 text-xs font-semibold ${getReportCategoryBadgeClass(report)}`}
                      >
                        {getReportCategoryLabel(report)}
                      </span>
                    </div>

                    {report.notes ? (
                      <div className="rounded-xl border border-sky-100 bg-sky-50 px-4 py-3 text-sm text-sky-800">
                        <div className="whitespace-pre-wrap">{report.notes}</div>
                      </div>
                    ) : null}

                    <div className="flex flex-wrap items-center gap-3">
                      <Button variant="secondary" size="sm" onClick={() => setViewerReport(report)}>
                        <Eye className="h-4 w-4" />
                        Preview
                      </Button>
                      <a
                        href={resolveReportUrl(report.filepath)}
                        download={report.filename || true}
                        className="inline-flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-700 transition hover:bg-emerald-100"
                      >
                        <Download className="h-4 w-4" />
                        Download
                      </a>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Modal
        open={Boolean(viewerReport)}
        onClose={() => setViewerReport(null)}
        title={viewerReport ? viewerReport.title || getReportCategoryLabel(viewerReport) : "Report"}
        description="Preview the report in this floating card, or download it to keep a copy."
        size="xl"
        footer={
          viewerUrl ? (
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={viewerUrl}
                download={viewerReport?.filename || true}
                className="inline-flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 transition hover:bg-emerald-100"
              >
                <Download className="h-4 w-4" />
                Download
              </a>
              <a
                href={viewerUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
              >
                <Eye className="h-4 w-4" />
                Open in new tab
              </a>
            </div>
          ) : null
        }
      >
        {viewerUrl ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span
                className={`inline-flex rounded-full border px-2.5 py-1 font-semibold ${getReportCategoryBadgeClass(viewerReport)}`}
              >
                {getReportCategoryLabel(viewerReport)}
              </span>
              <span>{viewerReport?.filename}</span>
              <span>{formatReportDateTime(viewerReport?.uploaded_at)}</span>
            </div>

            <iframe
              key={viewerUrl}
              src={viewerUrl}
              title={viewerReport?.title || "Report"}
              className="h-[70vh] w-full rounded-xl border border-slate-200 bg-slate-50"
            />
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">
            This report has no file attached.
          </div>
        )}
      </Modal>
    </div>
  );
}
