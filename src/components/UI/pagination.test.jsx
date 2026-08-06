import React from "react";
import { render, screen } from "@testing-library/react";
import { Pagination } from "./pagination";

/**
 * The control used to hide itself whenever everything fit on one page, which
 * made a short list look identical to a pager that was never wired up. These
 * pin the visible-by-default behaviour so that cannot come back by accident.
 */
const baseProps = {
  page: 1,
  totalPages: 1,
  total: 5,
  rangeStart: 1,
  rangeEnd: 5,
  canPrev: false,
  canNext: false,
  onPrev: () => {},
  onNext: () => {},
  itemLabel: "tasks",
};

describe("Pagination", () => {
  test("is visible even when everything fits on one page", () => {
    render(<Pagination {...baseProps} />);

    expect(screen.getByText("Previous")).toBeInTheDocument();
    expect(screen.getByText("Next")).toBeInTheDocument();
    // "Page 1 of 1" is split across elements, so match the container.
    expect(screen.getByText(/Page/)).toBeInTheDocument();
    expect(screen.getByText(/tasks/)).toBeInTheDocument();
  });

  test("both buttons are disabled on a single page", () => {
    render(<Pagination {...baseProps} />);

    expect(screen.getByText("Previous").closest("button")).toBeDisabled();
    expect(screen.getByText("Next").closest("button")).toBeDisabled();
  });

  test("enables Next when there is another page", () => {
    render(<Pagination {...baseProps} totalPages={2} total={15} rangeEnd={10} canNext />);

    expect(screen.getByText("Next").closest("button")).toBeEnabled();
    expect(screen.getByText("Previous").closest("button")).toBeDisabled();
  });

  test("still hides when a caller explicitly opts in", () => {
    const { container } = render(<Pagination {...baseProps} hideWhenSinglePage />);

    expect(container).toBeEmptyDOMElement();
  });

  test("falls back to one page when totalPages is missing", () => {
    render(<Pagination {...baseProps} totalPages={undefined} />);

    expect(screen.getByText("Previous")).toBeInTheDocument();
  });
});
