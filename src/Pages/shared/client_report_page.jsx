import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Download, Eye, FileText, Search, Upload } from "lucide-react";
import { AUTO_REFRESH_INTERVAL_MS, startAutoRefresh } from "../../components/auto/autoRefreshConfig";
import { Button } from "../../components/UI/buttons";
import { Card, CardContent, CardHeader } from "../../components/UI/card";
import InputField from "../../components/UI/InputField";
import { Modal } from "../../components/UI/modal";
import { Pagination } from "../../components/UI/pagination";
import { DataTable } from "../../components/UI/table";
import { useModulePermissions } from "../../context/ModulePermissionsContext";
import { useAuth } from "../../hooks/useAuth";
import { usePagination } from "../../hooks/usePagination";
import { api } from "../../services/api";
import {
  REPORT_ACCEPTED_FILE_TYPES,
  REPORT_CATEGORY_OPTIONS,
  REPORT_TYPE_FILTER_OPTIONS,
  findReportCategoryOption,
  formatReportDateTime,
  formatReportFileSize,
  getReportCategoryBadgeClass,
  getReportCategoryLabel,
  getReportEmailStatusBadge,
  getReportFileError,
  resolveReportUrl,
} from "../../utils/client_reports";
import {
  showConfirmDialog,
  showErrorToast,
  showLoadingToast,
  showSuccessToast,
  useErrorToastState,
} from "../../utils/feedback";
import { hasFeatureActionAccess } from "../../utils/module_permissions";
import { getClientFullName } from "../../utils/person_name";

const SELECT_CLASS =
  "h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-900 shadow-sm transition-colors " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 " +
  "disabled:bg-slate-100 disabled:text-slate-500 " +
  "dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus-visible:ring-offset-slate-900";

const EMPTY_FORM = {
  category: "",
  clientId: "",
  title: "",
  notes: "",
};

function getClientLabel(client) {
  const name = getClientFullName(client, "") || String(client?.username || "").trim() || "Unnamed client";
  const business = String(client?.business_trade_name || client?.business_brand || "").trim();

  return business ? `${name} - ${business}` : name;
}

/**
 * Staff board for the Client Reports module.
 *
 * One page for admin and secretary; `scope` only decides the wording, since both
 * roles do the same job here and the backend gates the action either way.
 */
export default function ClientReportPage({ scope = "admin" }) {
  const { user } = useAuth();
  const { permissions } = useModulePermissions();
  const fileInputRef = useRef(null);
  const clientPickerRef = useRef(null);

  const [clients, setClients] = useState([]);
  const [reports, setReports] = useState([]);
  const [loadingClients, setLoadingClients] = useState(true);
  const [loadingReports, setLoadingReports] = useState(true);
  const [form, setForm] = useState(EMPTY_FORM);
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [formError, setFormError] = useState("");
  const [clientPickerOpen, setClientPickerOpen] = useState(false);
  const [clientSearch, setClientSearch] = useState("");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [viewerReport, setViewerReport] = useState(null);
  const [, setError] = useErrorToastState("");

  const canUpload = hasFeatureActionAccess(user, "client-reports", "upload", permissions);
  const canView = canUpload || hasFeatureActionAccess(user, "client-reports", "view-only", permissions);
  const isViewOnly = canView && !canUpload;
  const roleLabel = scope === "secretary" ? "secretary" : "admin";

  const loadClients = async ({ silent } = { silent: false }) => {
    try {
      if (!silent) setLoadingClients(true);

      const response = await api.get("client_list.php");
      setClients(Array.isArray(response?.data?.clients) ? response.data.clients : []);
    } catch (requestError) {
      setError(requestError?.response?.data?.message || requestError?.message || "Unable to load clients.");
      if (!silent) setClients([]);
    } finally {
      if (!silent) setLoadingClients(false);
    }
  };

  const loadReports = async ({ silent } = { silent: false }) => {
    try {
      if (!silent) setLoadingReports(true);

      const response = await api.get("client_report_list.php");
      setReports(Array.isArray(response?.data?.reports) ? response.data.reports : []);
    } catch (requestError) {
      setError(requestError?.response?.data?.message || requestError?.message || "Unable to load uploaded reports.");
      if (!silent) setReports([]);
    } finally {
      if (!silent) setLoadingReports(false);
    }
  };

  useEffect(() => {
    let active = true;

    const bootstrap = async () => {
      if (!active) return;
      await Promise.all([loadClients({ silent: false }), loadReports({ silent: false })]);
    };

    void bootstrap();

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

  const clientOptions = useMemo(
    () =>
      clients
        .map((client) => ({
          id: String(client?.id ?? ""),
          label: getClientLabel(client),
          email: String(client?.email || client?.user_email || "").trim(),
        }))
        .filter((option) => option.id)
        .sort((left, right) => left.label.localeCompare(right.label)),
    [clients]
  );

  const selectedClient = useMemo(
    () => clientOptions.find((option) => option.id === String(form.clientId)) || null,
    [clientOptions, form.clientId]
  );

  // Matches on the client's name, business, and email so the list narrows on
  // whichever of the three the uploader happens to remember.
  const visibleClientOptions = useMemo(() => {
    const query = clientSearch.trim().toLowerCase();
    if (!query) {
      return clientOptions;
    }

    return clientOptions.filter((option) =>
      `${option.label} ${option.email}`.toLowerCase().includes(query)
    );
  }, [clientOptions, clientSearch]);

  useEffect(() => {
    if (!clientPickerOpen) {
      return undefined;
    }

    const handlePointerDown = (event) => {
      if (clientPickerRef.current?.contains(event.target)) return;
      setClientPickerOpen(false);
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") setClientPickerOpen(false);
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [clientPickerOpen]);

  const filteredReports = useMemo(() => {
    const term = search.trim().toLowerCase();

    return reports.filter((report) => {
      if (typeFilter && String(report?.report_type || "") !== typeFilter) {
        return false;
      }

      if (!term) {
        return true;
      }

      return [report?.client_name, report?.title, report?.category_label, report?.filename, report?.uploaded_by_name]
        .map((value) => String(value || "").toLowerCase())
        .some((value) => value.includes(term));
    });
  }, [reports, search, typeFilter]);

  const reportPagination = usePagination(filteredReports, { resetKey: `${search}|${typeFilter}` });

  const summary = useMemo(() => {
    const taxCount = reports.filter((report) => String(report?.report_type || "") === "tax").length;
    const auditCount = reports.filter((report) => String(report?.report_type || "") === "audit").length;
    const emailFailures = reports.filter((report) => String(report?.email_status || "") === "failed").length;

    return { total: reports.length, taxCount, auditCount, emailFailures };
  }, [reports]);

  const viewerUrl = resolveReportUrl(viewerReport?.filepath);

  const resetForm = () => {
    setForm(EMPTY_FORM);
    setFile(null);
    setFormError("");
    setClientSearch("");
    setClientPickerOpen(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const updateForm = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }));
    setFormError("");
  };

  const handleFileChange = (event) => {
    const nextFile = event?.target?.files?.[0] || null;
    setFile(nextFile);
    setFormError(nextFile ? getReportFileError(nextFile) : "");
  };

  const handleUpload = async (event) => {
    event?.preventDefault?.();

    if (!canUpload) {
      return;
    }

    const categoryOption = findReportCategoryOption(form.category);
    if (!categoryOption) {
      setFormError("Select whether this is a Tax (Non-VAT), Tax (VAT), or Audit report.");
      return;
    }

    if (!form.clientId) {
      setFormError("Select the client this report belongs to.");
      return;
    }

    const fileError = getReportFileError(file);
    if (fileError) {
      setFormError(fileError);
      return;
    }

    const confirmation = await showConfirmDialog({
      title: `Upload ${categoryOption.label} report?`,
      text: `${file.name} will be saved for ${selectedClient?.label || "this client"}, shown in their Reports page, and emailed to them.`,
      confirmButtonText: "Upload and send",
    });

    if (!confirmation?.isConfirmed) {
      return;
    }

    // Held open for the whole request and then swapped in place for the result,
    // so the upload never runs with nothing on screen saying it started.
    const progressToastId = showLoadingToast({
      title: `Uploading ${categoryOption.label}...`,
      description: `Sending to ${selectedClient?.label || "the client"}`,
      id: "client-report-upload",
    });

    try {
      setUploading(true);
      setFormError("");

      const formData = new FormData();
      formData.append("client_id", String(form.clientId));
      formData.append("report_type", categoryOption.reportType);
      if (categoryOption.taxType) {
        formData.append("tax_type", categoryOption.taxType);
      }
      if (form.title.trim()) {
        formData.append("title", form.title.trim());
      }
      if (form.notes.trim()) {
        formData.append("notes", form.notes.trim());
      }
      formData.append("file", file);

      const response = await api.post("client_report_upload.php", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      if (!response?.data?.success) {
        throw new Error(response?.data?.message || "Upload failed.");
      }

      showSuccessToast({
        title: response.data.message || "Report uploaded.",
        description: response?.data?.email?.sent ? "The client was notified and emailed." : "",
        id: progressToastId,
      });

      // The upload itself succeeded even when the mail did not, so a delivery
      // problem is reported separately instead of reading as a failed upload.
      if (!response?.data?.email?.sent && response?.data?.email?.message) {
        setError(response.data.email.message);
      }

      resetForm();
      await loadReports({ silent: true });
    } catch (requestError) {
      showErrorToast({
        title: requestError?.response?.data?.message || requestError?.message || "Unable to upload the report.",
        id: progressToastId,
      });
    } finally {
      // No dismiss here: both paths above reuse the same toast id, which swaps
      // the spinner for the result. Dismissing would take the result with it.
      setUploading(false);
    }
  };

  const columns = [
    {
      key: "row_number",
      header: "#",
      width: "3.5rem",
      align: "right",
      // Counts from the page's own offset, so row 1 of page 2 reads 11 rather
      // than restarting the numbering on every page.
      render: (_value, _row, rowIndex) => (
        <span className="tabular-nums text-slate-500 dark:text-slate-400">
          {reportPagination.rangeStart + rowIndex}
        </span>
      ),
    },
    {
      key: "client_name",
      header: "Client",
      render: (_value, row) => (
        <div className="min-w-0">
          <div className="truncate font-medium text-slate-900 dark:text-slate-100">{row?.client_name || "-"}</div>
          {row?.client_email ? (
            <div className="truncate text-xs text-slate-500 dark:text-slate-400">{row.client_email}</div>
          ) : null}
        </div>
      ),
    },
    {
      key: "category_label",
      header: "Report",
      render: (_value, row) => (
        <div className="min-w-0 space-y-1">
          <span
            className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${getReportCategoryBadgeClass(row)}`}
          >
            {getReportCategoryLabel(row)}
          </span>
          {row?.title && row.title !== row.category_label ? (
            <div className="truncate text-xs text-slate-600 dark:text-slate-300">{row.title}</div>
          ) : null}
        </div>
      ),
    },
    {
      key: "filename",
      header: "File",
      render: (_value, row) => (
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 shrink-0 text-slate-400" />
            <span className="truncate">{row?.filename || "report.pdf"}</span>
          </div>
          {formatReportFileSize(row?.file_size) ? (
            <div className="text-xs text-slate-500 dark:text-slate-400">{formatReportFileSize(row.file_size)}</div>
          ) : null}
        </div>
      ),
    },
    {
      key: "uploaded_at",
      header: "Uploaded",
      render: (_value, row) => (
        <div className="min-w-0">
          <div>{formatReportDateTime(row?.uploaded_at)}</div>
          {row?.uploaded_by_name ? (
            <div className="truncate text-xs text-slate-500 dark:text-slate-400">by {row.uploaded_by_name}</div>
          ) : null}
        </div>
      ),
    },
    {
      key: "email_status",
      header: "Email",
      render: (value, row) => {
        const badge = getReportEmailStatusBadge(value);
        return (
          <span
            className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${badge.className}`}
            title={row?.email_message || ""}
          >
            {badge.label}
          </span>
        );
      },
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      render: (_value, row) => (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={() => setViewerReport(row)}>
            <Eye className="h-4 w-4" />
            Preview
          </Button>
          <a
            href={resolveReportUrl(row?.filepath)}
            download={row?.filename || true}
            className="inline-flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 transition hover:bg-emerald-100"
          >
            <Download className="h-4 w-4" />
            Download
          </a>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title="Client Reports"
          description="Upload an audit or tax report as a PDF. The client sees it in their Reports page, gets a notification, and receives the file by email."
        />
        <CardContent className="space-y-4">
          {isViewOnly ? (
            <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-700">
              View Only access is enabled for this role. Uploaded reports can be reviewed here, but uploading is disabled.
            </div>
          ) : null}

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
              </CardContent>
            </Card>
            <Card compact>
              <CardContent className="space-y-1">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Audit Reports</div>
                <div className="text-2xl font-semibold text-slate-900 dark:text-slate-100">{summary.auditCount}</div>
              </CardContent>
            </Card>
            <Card compact variant={summary.emailFailures > 0 ? "danger" : undefined}>
              <CardContent className="space-y-1">
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Email Failures</div>
                <div className="text-2xl font-semibold text-slate-900 dark:text-slate-100">{summary.emailFailures}</div>
              </CardContent>
            </Card>
          </div>
        </CardContent>
      </Card>

      {canUpload ? (
        <Card>
          <CardHeader
            title="Upload a Report"
            description={`Choose the report type and the client, then attach the PDF. The ${roleLabel} account uploading is recorded with the report.`}
          />
          <CardContent>
            <form className="space-y-4" onSubmit={handleUpload}>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label
                    htmlFor="client-report-category"
                    className="mb-2 block text-sm font-medium text-slate-700 dark:text-slate-200"
                  >
                    Report Type<span className="ml-1 text-rose-600">*</span>
                  </label>
                  <select
                    id="client-report-category"
                    className={SELECT_CLASS}
                    value={form.category}
                    onChange={(event) => updateForm("category", event.target.value)}
                    disabled={uploading}
                  >
                    <option value="">Select report type</option>
                    {REPORT_CATEGORY_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* A plain <select> is unusable once the client list grows past a
                    screenful, so the picker carries its own search box. */}
                <div className="relative" ref={clientPickerRef}>
                  <label
                    htmlFor="client-report-client"
                    className="mb-2 block text-sm font-medium text-slate-700 dark:text-slate-200"
                  >
                    Client<span className="ml-1 text-rose-600">*</span>
                  </label>
                  <button
                    id="client-report-client"
                    type="button"
                    aria-haspopup="listbox"
                    aria-expanded={clientPickerOpen}
                    disabled={uploading || loadingClients}
                    onClick={() => {
                      setClientSearch("");
                      setClientPickerOpen((open) => !open);
                    }}
                    className={`${SELECT_CLASS} flex items-center justify-between gap-2 text-left`}
                  >
                    <span
                      className={`min-w-0 truncate ${selectedClient ? "" : "text-slate-400 dark:text-slate-500"}`}
                    >
                      {loadingClients
                        ? "Loading clients..."
                        : selectedClient?.label || "Select client"}
                    </span>
                    <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                  </button>

                  {clientPickerOpen ? (
                    <div className="absolute left-0 top-full z-30 mt-2 w-full rounded-md border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          type="search"
                          autoFocus
                          value={clientSearch}
                          onChange={(event) => setClientSearch(event.target.value)}
                          placeholder="Search client name, business, or email"
                          aria-label="Search clients"
                          className="w-full rounded-md border border-slate-200 bg-slate-50 py-2 pl-8 pr-3 text-sm outline-none focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                        />
                      </div>

                      <div role="listbox" aria-label="Clients" className="mt-2 max-h-64 overflow-y-auto py-1">
                        {visibleClientOptions.length > 0 ? (
                          visibleClientOptions.map((option) => {
                            const selected = option.id === String(form.clientId);

                            return (
                              <button
                                key={option.id}
                                type="button"
                                role="option"
                                aria-selected={selected}
                                onClick={() => {
                                  updateForm("clientId", option.id);
                                  setClientPickerOpen(false);
                                  setClientSearch("");
                                }}
                                className={`flex w-full flex-col items-start gap-0.5 rounded-md px-3 py-2 text-left text-sm transition-colors ${
                                  selected
                                    ? "bg-indigo-50 font-medium text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                                    : "text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800"
                                }`}
                              >
                                <span className="w-full min-w-0 truncate">{option.label}</span>
                                {option.email ? (
                                  <span className="w-full min-w-0 truncate text-xs text-slate-500 dark:text-slate-400">
                                    {option.email}
                                  </span>
                                ) : null}
                              </button>
                            );
                          })
                        ) : (
                          <div className="px-3 py-6 text-center text-sm text-slate-500">No clients found.</div>
                        )}
                      </div>
                    </div>
                  ) : null}

                  {selectedClient ? (
                    <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                      {selectedClient.email
                        ? `The report will be emailed to ${selectedClient.email}.`
                        : "This client has no email on file, so only the in-app notification will be sent."}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <InputField
                  id="client-report-title"
                  name="title"
                  label="Report Title"
                  placeholder="Optional, e.g. Q2 2026 VAT Return"
                  value={form.title}
                  onChange={(event) => updateForm("title", event.target.value)}
                  maxLength={191}
                  disabled={uploading}
                  helperText="Leave blank to use the report type as the title."
                />

                <div>
                  <label
                    htmlFor="client-report-file"
                    className="mb-2 block text-sm font-medium text-slate-700 dark:text-slate-200"
                  >
                    Report File (PDF)<span className="ml-1 text-rose-600">*</span>
                  </label>
                  <input
                    id="client-report-file"
                    ref={fileInputRef}
                    type="file"
                    accept={REPORT_ACCEPTED_FILE_TYPES}
                    onChange={handleFileChange}
                    disabled={uploading}
                    className="block w-full cursor-pointer rounded-md border border-slate-200 bg-white text-sm text-slate-600 shadow-sm file:mr-3 file:cursor-pointer file:rounded-l-md file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:text-sm file:font-medium file:text-slate-700 hover:file:bg-slate-200 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:file:bg-slate-800 dark:file:text-slate-200"
                  />
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    {file ? `${file.name} (${formatReportFileSize(file.size) || "unknown size"})` : "PDF only, up to 15MB."}
                  </p>
                </div>
              </div>

              <div>
                <label
                  htmlFor="client-report-notes"
                  className="mb-2 block text-sm font-medium text-slate-700 dark:text-slate-200"
                >
                  Notes for the client
                </label>
                <textarea
                  id="client-report-notes"
                  rows={3}
                  maxLength={2000}
                  value={form.notes}
                  onChange={(event) => updateForm("notes", event.target.value)}
                  disabled={uploading}
                  placeholder="Optional. Included in the report email and shown with the report."
                  className="w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm transition-colors placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus-visible:ring-offset-slate-900"
                />
              </div>

              {formError ? (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                  {formError}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" disabled={uploading}>
                  <Upload className="h-4 w-4" />
                  {uploading ? "Uploading..." : "Upload and notify client"}
                </Button>
                <Button type="button" variant="secondary" onClick={resetForm} disabled={uploading}>
                  Clear
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <Card className="min-w-0">
        <CardHeader
          title="Uploaded Reports"
          description="Every audit and tax report sent to a client, newest first."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <select
                className={`${SELECT_CLASS} h-9 w-auto text-xs`}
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
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search client, title, or file"
                  aria-label="Search uploaded reports"
                  className="h-9 w-56 rounded-md border border-slate-200 bg-white pl-9 pr-3 text-xs text-slate-900 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus-visible:ring-offset-slate-900"
                />
              </div>
            </div>
          }
        />
        <CardContent className="space-y-3">
          <DataTable
            columns={columns}
            rows={reportPagination.pageItems}
            keyField="id"
            loading={loadingReports}
            emptyMessage={
              reports.length === 0
                ? "No reports have been uploaded yet."
                : "No reports match the current filters."
            }
          />

          <Pagination
            page={reportPagination.page}
            totalPages={reportPagination.totalPages}
            total={reportPagination.total}
            rangeStart={reportPagination.rangeStart}
            rangeEnd={reportPagination.rangeEnd}
            canPrev={reportPagination.canPrev}
            canNext={reportPagination.canNext}
            onPrev={reportPagination.goToPrev}
            onNext={reportPagination.goToNext}
            itemLabel="reports"
            disabled={loadingReports}
          />
        </CardContent>
      </Card>

      <Modal
        open={Boolean(viewerReport)}
        onClose={() => setViewerReport(null)}
        title={viewerReport ? getReportCategoryLabel(viewerReport) : "Report"}
        description={viewerReport?.client_name ? `Uploaded for ${viewerReport.client_name}.` : ""}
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

            {viewerReport?.notes ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Notes</div>
                <div className="whitespace-pre-wrap">{viewerReport.notes}</div>
              </div>
            ) : null}

            <iframe
              key={viewerUrl}
              src={viewerUrl}
              title={getReportCategoryLabel(viewerReport)}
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
