import { act, renderHook } from "@testing-library/react";
import { DEFAULT_TASK_PAGE_SIZE, usePagination } from "./usePagination";

/**
 * The failure modes worth pinning are the ones that strand a viewer on a page
 * that no longer exists: the list shrinking underneath them, and a filter
 * narrowing the result while they are deep in the pages. Both show an empty
 * screen with rows still in the list, which reads as data loss.
 */
const makeItems = (count) => Array.from({ length: count }, (_, index) => ({ id: index + 1 }));

describe("usePagination", () => {
  test("splits a list into pages of the requested size", () => {
    const { result } = renderHook(() => usePagination(makeItems(24), { pageSize: 10 }));

    expect(result.current.total).toBe(24);
    expect(result.current.totalPages).toBe(3);
    expect(result.current.pageItems).toHaveLength(10);
    expect(result.current.pageItems[0].id).toBe(1);
    expect(result.current.rangeStart).toBe(1);
    expect(result.current.rangeEnd).toBe(10);
    expect(result.current.canPrev).toBe(false);
    expect(result.current.canNext).toBe(true);
  });

  test("the last page holds the remainder", () => {
    const { result } = renderHook(() => usePagination(makeItems(24), { pageSize: 10 }));

    act(() => result.current.setPage(3));

    expect(result.current.pageItems).toHaveLength(4);
    expect(result.current.pageItems[0].id).toBe(21);
    expect(result.current.rangeStart).toBe(21);
    expect(result.current.rangeEnd).toBe(24);
    expect(result.current.canNext).toBe(false);
  });

  test("defaults to ten per page when no size is given", () => {
    const { result } = renderHook(() => usePagination(makeItems(25)));

    expect(result.current.pageSize).toBe(DEFAULT_TASK_PAGE_SIZE);
    expect(DEFAULT_TASK_PAGE_SIZE).toBe(10);
    expect(result.current.totalPages).toBe(3);
    expect(result.current.pageItems).toHaveLength(10);
  });

  test("a list that shrinks under the viewer clamps instead of showing nothing", () => {
    const { result, rerender } = renderHook(
      ({ items }) => usePagination(items, { pageSize: 10 }),
      { initialProps: { items: makeItems(24) } }
    );

    act(() => result.current.setPage(3));
    expect(result.current.page).toBe(3);

    // An auto-refresh drops the list to a single page while page 3 is showing.
    rerender({ items: makeItems(5) });

    expect(result.current.page).toBe(1);
    expect(result.current.totalPages).toBe(1);
    expect(result.current.pageItems).toHaveLength(5);
  });

  test("changing the filters returns to page 1", () => {
    const { result, rerender } = renderHook(
      ({ items, resetKey }) => usePagination(items, { pageSize: 10, resetKey }),
      { initialProps: { items: makeItems(30), resetKey: "all" } }
    );

    act(() => result.current.setPage(3));
    expect(result.current.page).toBe(3);

    // Same number of results, different filter - page 3 would be a valid page,
    // so only the reset key can bring the viewer back to the top.
    rerender({ items: makeItems(30), resetKey: "high" });

    expect(result.current.page).toBe(1);
    expect(result.current.pageItems[0].id).toBe(1);
  });

  test("an empty list reports one page and no range", () => {
    const { result } = renderHook(() => usePagination([], { pageSize: 10 }));

    expect(result.current.total).toBe(0);
    expect(result.current.totalPages).toBe(1);
    expect(result.current.pageItems).toEqual([]);
    expect(result.current.rangeStart).toBe(0);
    expect(result.current.rangeEnd).toBe(0);
    expect(result.current.canPrev).toBe(false);
    expect(result.current.canNext).toBe(false);
  });

  test("tolerates a null list rather than throwing", () => {
    const { result } = renderHook(() => usePagination(null, { pageSize: 10 }));

    expect(result.current.total).toBe(0);
    expect(result.current.pageItems).toEqual([]);
  });

  test("next and previous cannot walk past either end", () => {
    const { result } = renderHook(() => usePagination(makeItems(12), { pageSize: 10 }));

    act(() => result.current.goToPrev());
    expect(result.current.page).toBe(1);

    act(() => result.current.goToNext());
    expect(result.current.page).toBe(2);

    act(() => result.current.goToNext());
    expect(result.current.page).toBe(2);
  });

  test("every item is reachable across pages, with none repeated or dropped", () => {
    const { result } = renderHook(() => usePagination(makeItems(23), { pageSize: 10 }));

    const seen = [];
    for (let page = 1; page <= result.current.totalPages; page += 1) {
      act(() => result.current.setPage(page));
      result.current.pageItems.forEach((item) => seen.push(item.id));
    }

    expect(seen).toEqual(makeItems(23).map((item) => item.id));
  });
});
