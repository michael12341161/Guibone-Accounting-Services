import React, { useEffect, useState } from "react";
import { Modal } from "../UI/modal";
import { Button } from "../UI/buttons";
import { IMAGE_EXT, PDF_EXT, fileExtension } from "../../utils/appointment_files";
import { resolveDocumentUrl } from "../../utils/document_management";

/**
 * In-page preview for a client document.
 *
 * Two things this exists to prevent. First, uploads are not reachable at their
 * stored path: backend/uploads/.htaccess is `Require all denied`, so linking
 * straight at "uploads/client_files/..." lands on an Apache 403 Forbidden page.
 * Everything has to go through api/file_view.php, which checks the session and
 * that the caller may see that particular file - resolveDocumentUrl builds that
 * URL. Second, opening the file in a new tab loses the record the reviewer was
 * looking at, so the file is rendered here instead of navigated to.
 */

// file_view.php reads both of these off the query string.
function withDownloadParams(url, filename) {
  if (!url) return "";

  const params = new URLSearchParams({ disposition: "attachment" });
  if (filename) params.set("name", filename);

  return `${url}${url.includes("?") ? "&" : "?"}${params.toString()}`;
}

export default function DocumentPreviewModal({
  open,
  onClose,
  title = "Document",
  filename = "",
  path = "",
}) {
  const [loadFailed, setLoadFailed] = useState(false);

  // Resolved only when there is something to resolve - this component stays
  // mounted alongside the record view, which re-renders often.
  const url = path ? resolveDocumentUrl(path) : "";
  const extension = fileExtension(filename || path);
  const isImage = IMAGE_EXT.has(extension);
  const isPdf = PDF_EXT.has(extension);
  const downloadUrl = withDownloadParams(url, filename);

  // A previous failure must not carry over to the next document opened.
  useEffect(() => {
    setLoadFailed(false);
  }, [open, url]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={filename || undefined}
      size="lg"
      footer={
        <>
          {downloadUrl ? (
            <a
              href={downloadUrl}
              download={filename || undefined}
              className="inline-flex h-9 items-center justify-center gap-2 whitespace-nowrap rounded-md border border-input bg-secondary px-4 text-sm font-medium text-secondary-foreground shadow-sm transition-colors hover:bg-secondary/80"
            >
              Download
            </a>
          ) : null}
          <Button type="button" variant="primary" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      {!url ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-700">
          This document has no stored file path, so there is nothing to preview.
        </div>
      ) : loadFailed ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          This file could not be loaded. It may have been removed from the server, or your
          account may not have permission to view it. Try Download, or ask an administrator
          to re-upload the document.
        </div>
      ) : isImage ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-3">
          <img
            src={url}
            alt={filename || title}
            onError={() => setLoadFailed(true)}
            className="max-h-[560px] w-full rounded-lg bg-white object-contain"
          />
        </div>
      ) : isPdf ? (
        <iframe
          src={url}
          title={filename || title}
          className="h-[560px] w-full rounded-lg border border-slate-200 bg-white"
        />
      ) : (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
          {extension ? `.${extension} files` : "This file type"} cannot be previewed in the
          browser. Use Download to open it on your computer.
        </div>
      )}
    </Modal>
  );
}
