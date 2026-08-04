import {
  createAllTimeReportRange,
  createDefaultReportRange,
  formatReportRangeLabel,
  isTaskClosed,
  matchesRange,
  normalizeReportRange,
  normalizeTaskStatus,
  safeFilenamePart,
  csvEscape,
  startOfDay,
  TASK_STATUS_COLORS,
  CHART_PALETTE,
} from "./reports";

// The report pages all window their data through `matchesRange` and colour their
// charts through `normalizeTaskStatus`, so a regression in either silently
// changes what every report shows.

describe("normalizeReportRange", () => {
  it("returns an empty range for anything that is not a range object", () => {
    expect(normalizeReportRange(null)).toEqual({ start: "", end: "" });
    expect(normalizeReportRange(undefined)).toEqual({ start: "", end: "" });
    expect(normalizeReportRange("2026-01-01")).toEqual({ start: "", end: "" });
  });

  it("normalises both ends to YYYY-MM-DD", () => {
    expect(normalizeReportRange({ start: "2026-01-05", end: "2026-02-10" })).toEqual({
      start: "2026-01-05",
      end: "2026-02-10",
    });
  });

  it("keeps an open end as an empty string", () => {
    expect(normalizeReportRange({ start: "2026-01-05" })).toEqual({ start: "2026-01-05", end: "" });
    expect(normalizeReportRange({ end: "2026-01-05" })).toEqual({ start: "", end: "2026-01-05" });
  });

  it("drops values it cannot parse rather than passing them through", () => {
    expect(normalizeReportRange({ start: "not-a-date", end: "2026-01-05" })).toEqual({
      start: "",
      end: "2026-01-05",
    });
  });
});

describe("createDefaultReportRange", () => {
  it("spans the last 30 days inclusive with an open end", () => {
    const range = createDefaultReportRange();
    const start = new Date(`${range.start}T00:00:00`);
    const today = startOfDay(new Date());
    const dayLength = 24 * 60 * 60 * 1000;

    expect(range.end).toBe("");
    expect(Math.round((today - start) / dayLength)).toBe(29);
  });

  it("honours a custom window length", () => {
    const range = createDefaultReportRange(1);
    expect(range.start).toBe(normalizeReportRange({ start: new Date() }).start);
  });

  it("never produces a zero or negative window", () => {
    expect(createDefaultReportRange(0).start).toBe(createDefaultReportRange(1).start);
    expect(createDefaultReportRange(-5).start).toBe(createDefaultReportRange(1).start);
  });
});

describe("createAllTimeReportRange", () => {
  it("opens both ends so directory reports list everything by default", () => {
    expect(createAllTimeReportRange()).toEqual({ start: "", end: "" });
  });

  it("is a fresh object each call so callers cannot share state", () => {
    expect(createAllTimeReportRange()).not.toBe(createAllTimeReportRange());
  });
});

describe("matchesRange", () => {
  const range = { start: "2026-03-10", end: "2026-03-20" };

  it("accepts every value when both ends are open", () => {
    expect(matchesRange("2020-01-01", { start: "", end: "" })).toBe(true);
    expect(matchesRange(null, { start: "", end: "" })).toBe(true);
    expect(matchesRange("nonsense", null)).toBe(true);
  });

  it("includes both boundary days", () => {
    expect(matchesRange("2026-03-10", range)).toBe(true);
    expect(matchesRange("2026-03-20", range)).toBe(true);
  });

  it("excludes the days either side of the window", () => {
    expect(matchesRange("2026-03-09", range)).toBe(false);
    expect(matchesRange("2026-03-21", range)).toBe(false);
  });

  it("compares by calendar day, ignoring the time component", () => {
    expect(matchesRange("2026-03-20 23:59", range)).toBe(true);
    expect(matchesRange("2026-03-10 00:01", range)).toBe(true);
  });

  it("treats an open start as unbounded below", () => {
    expect(matchesRange("1999-01-01", { start: "", end: "2026-03-20" })).toBe(true);
    expect(matchesRange("2026-03-21", { start: "", end: "2026-03-20" })).toBe(false);
  });

  it("treats an open end as unbounded above", () => {
    expect(matchesRange("2099-01-01", { start: "2026-03-10", end: "" })).toBe(true);
    expect(matchesRange("2026-03-09", { start: "2026-03-10", end: "" })).toBe(false);
  });

  it("excludes records with no usable date once either end is set", () => {
    // Deliberate: a record that cannot be placed on the calendar cannot be shown
    // to sit inside the window the reader chose.
    expect(matchesRange(null, range)).toBe(false);
    expect(matchesRange("", range)).toBe(false);
    expect(matchesRange("-", range)).toBe(false);
    expect(matchesRange("not a date", range)).toBe(false);
  });

  it("accepts a Date instance", () => {
    expect(matchesRange(new Date(2026, 2, 15), range)).toBe(true);
    expect(matchesRange(new Date(2026, 4, 15), range)).toBe(false);
  });
});

describe("formatReportRangeLabel", () => {
  it("labels a fully open range as all time", () => {
    expect(formatReportRangeLabel({ start: "", end: "" })).toBe("All time");
    expect(formatReportRangeLabel(null)).toBe("All time");
  });

  it("labels a half-open range from the bounded side", () => {
    expect(formatReportRangeLabel({ start: "2026-03-10", end: "" })).toBe("From Mar 10, 2026");
    expect(formatReportRangeLabel({ start: "", end: "2026-03-10" })).toBe("Until Mar 10, 2026");
  });

  it("collapses a single-day range to one date", () => {
    expect(formatReportRangeLabel({ start: "2026-03-10", end: "2026-03-10" })).toBe("Mar 10, 2026");
  });

  it("labels a closed range with both ends", () => {
    expect(formatReportRangeLabel({ start: "2026-03-10", end: "2026-03-20" })).toBe(
      "Mar 10, 2026 to Mar 20, 2026"
    );
  });
});

describe("normalizeTaskStatus", () => {
  it("folds the synonyms the backend sends onto one label each", () => {
    expect(normalizeTaskStatus("completed")).toBe("Completed");
    expect(normalizeTaskStatus("Done")).toBe("Completed");
    expect(normalizeTaskStatus("in progress")).toBe("In Progress");
    expect(normalizeTaskStatus("started")).toBe("In Progress");
    expect(normalizeTaskStatus("cancelled")).toBe("Declined");
    expect(normalizeTaskStatus("canceled")).toBe("Declined");
    expect(normalizeTaskStatus("declined")).toBe("Declined");
  });

  it("is case and whitespace insensitive", () => {
    expect(normalizeTaskStatus("  COMPLETED  ")).toBe("Completed");
  });

  it("treats an absent status as not started", () => {
    expect(normalizeTaskStatus("")).toBe("Not Started");
    expect(normalizeTaskStatus(null)).toBe("Not Started");
    expect(normalizeTaskStatus(undefined)).toBe("Not Started");
    expect(normalizeTaskStatus("pending")).toBe("Not Started");
  });

  it("passes an unrecognised status through unchanged", () => {
    expect(normalizeTaskStatus("On Hold")).toBe("On Hold");
  });

  it("emits a label that the chart palette can colour", () => {
    ["completed", "in progress", "not started", "incomplete", "overdue", "declined"].forEach((raw) => {
      expect(TASK_STATUS_COLORS[normalizeTaskStatus(raw)]).toMatch(/^#[0-9a-f]{6}$/i);
    });
  });
});

describe("isTaskClosed", () => {
  it("counts only completed work as closed", () => {
    expect(isTaskClosed({ status: "Completed" })).toBe(true);
    expect(isTaskClosed({ status: "done" })).toBe(true);
    expect(isTaskClosed({ status: "In Progress" })).toBe(false);
    expect(isTaskClosed({ status: "Overdue" })).toBe(false);
    expect(isTaskClosed({})).toBe(false);
    expect(isTaskClosed(null)).toBe(false);
  });
});

describe("export helpers", () => {
  it("strips characters that are illegal in a filename", () => {
    expect(safeFilenamePart('a/b\\c?d%e*f:g|h"i<j>k')).not.toMatch(/[/\\?%*:|"<>]/);
  });

  it("falls back to a default filename part", () => {
    expect(safeFilenamePart("")).toBe("report");
    expect(safeFilenamePart(null)).toBe("report");
  });

  it("quotes CSV values that would otherwise break a row", () => {
    expect(csvEscape("plain")).toBe("plain");
    expect(csvEscape("has,comma")).toBe('"has,comma"');
    expect(csvEscape('has"quote')).toBe('"has""quote"');
    expect(csvEscape("has\nnewline")).toBe('"has\nnewline"');
  });

  it("renders null and undefined as empty cells", () => {
    expect(csvEscape(null)).toBe("");
    expect(csvEscape(undefined)).toBe("");
  });
});

describe("CHART_PALETTE", () => {
  it("holds only valid six-digit hex colours", () => {
    CHART_PALETTE.forEach((color) => expect(color).toMatch(/^#[0-9a-f]{6}$/i));
  });

  it("contains no duplicate colours", () => {
    expect(new Set(CHART_PALETTE).size).toBe(CHART_PALETTE.length);
  });
});

describe("startOfDay", () => {
  it("zeroes the time component", () => {
    const start = startOfDay(new Date(2026, 2, 15, 13, 45, 30, 500));
    expect(start.getHours()).toBe(0);
    expect(start.getMinutes()).toBe(0);
    expect(start.getSeconds()).toBe(0);
    expect(start.getMilliseconds()).toBe(0);
    expect(start.getDate()).toBe(15);
  });
});
