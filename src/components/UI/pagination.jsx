import React from "react";
import { Button } from "./buttons";

/**
 * Pager control for a client-side paginated list.
 *
 * Markup and wording follow the pager already on user management so the two
 * read as the same control; that one is driven by server meta, this one by
 * usePagination, but nothing about that difference should be visible.
 *
 * Shown even when everything fits on one page. Hiding it below a row threshold
 * saves a line of screen and costs far more than it saves: the control appears
 * and vanishes as rows come and go, there is no way to confirm paging works
 * without first manufacturing enough data, and a short list becomes
 * indistinguishable from a broken pager. Both buttons simply sit disabled, and
 * the count stays useful on its own ("Showing 1-5 of 5 tasks"). Pass
 * `hideWhenSinglePage` where the row count is known to be small and the line
 * genuinely is noise.
 */
export function Pagination({
  page,
  totalPages,
  total,
  rangeStart,
  rangeEnd,
  canPrev,
  canNext,
  onPrev,
  onNext,
  itemLabel = "items",
  disabled = false,
  hideWhenSinglePage = false,
  className = "",
}) {
  const safeTotalPages = Number.isFinite(totalPages) && totalPages > 0 ? totalPages : 1;

  if (hideWhenSinglePage && safeTotalPages <= 1) {
    return null;
  }

  return (
    <div
      className={`mt-4 flex flex-col items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm sm:flex-row ${className}`}
    >
      <div className="text-xs text-slate-600">
        Showing <span className="font-medium">{rangeStart}</span>-
        <span className="font-medium">{rangeEnd}</span> of{" "}
        <span className="font-medium">{total}</span> {itemLabel}
      </div>

      <div className="flex items-center gap-2">
        <Button variant="secondary" size="sm" onClick={onPrev} disabled={!canPrev || disabled}>
          Previous
        </Button>

        <div className="text-xs text-slate-600">
          Page <span className="font-medium">{page}</span> of{" "}
          <span className="font-medium">{safeTotalPages}</span>
        </div>

        <Button variant="secondary" size="sm" onClick={onNext} disabled={!canNext || disabled}>
          Next
        </Button>
      </div>
    </div>
  );
}

export default Pagination;
