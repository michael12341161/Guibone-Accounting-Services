import { useEffect, useMemo, useState } from "react";

export const DEFAULT_TASK_PAGE_SIZE = 10;

/**
 * Slices an already-filtered list into pages.
 *
 * Deliberately client-side: these task lists are filtered, searched and sorted
 * in the browser, so asking the server for "page 2" would page the unfiltered
 * table and hand back rows the active filter excludes. Paginating after the
 * filter keeps every existing control behaving exactly as it does today.
 *
 * Two things it guarantees, which are the ways a hand-rolled pager usually
 * breaks:
 *
 * - The page is clamped during render, not in an effect. A list that shrinks
 *   underneath the viewer - an auto-refresh drops a task, someone completes
 *   one, a filter narrows - would otherwise leave them on a page past the end
 *   staring at nothing. Clamping as the value is derived means that state is
 *   never rendered, not even for one frame.
 * - Changing the filters returns to page 1 via `resetKey`. Being left on page 5
 *   of a result that now has one page is the same empty screen by a different
 *   route.
 *
 * @param {Array} items      the fully filtered list to page over
 * @param {object} options
 * @param {number} options.pageSize how many items per page
 * @param {string} options.resetKey change this (e.g. the active filters joined)
 *                                  to send the viewer back to page 1
 */
export function usePagination(items, { pageSize = DEFAULT_TASK_PAGE_SIZE, resetKey = "" } = {}) {
  const [requestedPage, setRequestedPage] = useState(1);

  const list = useMemo(() => (Array.isArray(items) ? items : []), [items]);
  const total = list.length;
  const safePageSize = Math.max(1, Number(pageSize) || DEFAULT_TASK_PAGE_SIZE);
  const totalPages = Math.max(1, Math.ceil(total / safePageSize));

  // Clamped here rather than in an effect - see the note above.
  const page = Math.min(Math.max(1, requestedPage), totalPages);

  // Keeps the stored value in step once the clamp has already been applied to
  // what is on screen, so Previous/Next count from the page actually shown.
  useEffect(() => {
    if (requestedPage !== page) {
      setRequestedPage(page);
    }
  }, [requestedPage, page]);

  useEffect(() => {
    setRequestedPage(1);
  }, [resetKey]);

  const startIndex = (page - 1) * safePageSize;
  const pageItems = useMemo(
    () => list.slice(startIndex, startIndex + safePageSize),
    [list, startIndex, safePageSize]
  );

  return {
    page,
    totalPages,
    total,
    pageItems,
    pageSize: safePageSize,
    // 1-based inclusive range of what is on screen, for "Showing 1-9 of 24".
    rangeStart: total === 0 ? 0 : startIndex + 1,
    rangeEnd: Math.min(startIndex + safePageSize, total),
    canPrev: page > 1,
    canNext: page < totalPages,
    goToPrev: () => setRequestedPage((prev) => Math.max(1, prev - 1)),
    goToNext: () => setRequestedPage((prev) => prev + 1),
    setPage: setRequestedPage,
  };
}

export default usePagination;
