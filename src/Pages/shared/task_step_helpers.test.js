import {
  STEP_DONE_RE,
  STEP_PENDING_RE,
  extractProgress,
  formatStepNumberLabel,
  formatTaskStepLine,
  getNextOpenStepIndex,
  getTaskCreatorLabel,
  getTaskKey,
  isHistoryTask,
  isTaskCompleted,
  normalizeStepAssignee,
  parseTaggedStepNumbers,
  parseTaskSteps,
  priorityMeta,
  replaceTaskSteps,
  roleCanCompleteStep,
  setProgress,
  setTaggedStepNumbers,
  sortTasksNewestFirst,
  stepAssigneeLabel,
  upsertTaskMetaLine,
} from "./task_step_helpers";

// Task steps live as tagged lines inside the task description, so this parser is
// the contract between every page that renders or edits a task. These helpers
// were byte-identical copies across five page files before extraction; the tests
// pin the behaviour that was in production at that moment.

describe("normalizeStepAssignee", () => {
  it("maps admin onto owner", () => {
    expect(normalizeStepAssignee("admin")).toBe("owner");
    expect(normalizeStepAssignee("Owner")).toBe("owner");
  });

  it("recognises the three roles case-insensitively", () => {
    expect(normalizeStepAssignee("ACCOUNTANT")).toBe("accountant");
    expect(normalizeStepAssignee(" secretary ")).toBe("secretary");
  });

  it("falls back to accountant by default", () => {
    expect(normalizeStepAssignee("")).toBe("accountant");
    expect(normalizeStepAssignee(null)).toBe("accountant");
    expect(normalizeStepAssignee("nonsense")).toBe("accountant");
  });

  it("honours an explicit fallback", () => {
    expect(normalizeStepAssignee("", "owner")).toBe("owner");
    expect(normalizeStepAssignee("", "secretary")).toBe("secretary");
  });
});

describe("stepAssigneeLabel", () => {
  it("labels each role", () => {
    expect(stepAssigneeLabel("owner")).toBe("Owner");
    expect(stepAssigneeLabel("secretary")).toBe("Secretary");
    expect(stepAssigneeLabel("accountant")).toBe("Accountant");
    expect(stepAssigneeLabel(null)).toBe("Accountant");
  });
});

describe("parseTaskSteps", () => {
  it("reads numbered steps with an assignee", () => {
    const steps = parseTaskSteps("Step 1 (Secretary): Collect documents\nStep 2 (Accountant): File return");
    expect(steps).toEqual([
      { number: 1, assignee: "secretary", text: "Collect documents" },
      { number: 2, assignee: "accountant", text: "File return" },
    ]);
  });

  it("defaults the assignee when the tag is absent", () => {
    expect(parseTaskSteps("Step 1: Do the thing")).toEqual([
      { number: 1, assignee: "accountant", text: "Do the thing" },
    ]);
  });

  it("renumbers sequentially regardless of the written numbers", () => {
    const steps = parseTaskSteps("Step 5: five\nStep 9: nine");
    expect(steps.map((s) => s.number)).toEqual([1, 2]);
  });

  it("ignores non-step lines and empty step text", () => {
    expect(parseTaskSteps("just a description\nStep 1:   \n[Progress] 20")).toEqual([]);
  });

  it("tolerates empty input", () => {
    expect(parseTaskSteps("")).toEqual([]);
    expect(parseTaskSteps(null)).toEqual([]);
  });
});

describe("progress", () => {
  it("reads a progress tag", () => {
    expect(extractProgress("[Progress] 45")).toBe(45);
    expect(extractProgress("noise\n[Progress] 80\nmore")).toBe(80);
  });

  it("returns 0 when absent", () => {
    expect(extractProgress("")).toBe(0);
    expect(extractProgress("no tag here")).toBe(0);
  });

  it("clamps to 0-100 on read", () => {
    expect(extractProgress("[Progress] 150")).toBe(100);
  });

  it("writes a progress tag, replacing any existing one", () => {
    expect(setProgress("[Progress] 10\nbody", 60)).toBe("[Progress] 60\nbody");
  });

  it("prepends when there is no existing tag", () => {
    expect(setProgress("body", 30)).toBe("[Progress] 30\nbody");
  });

  it("clamps and coerces on write", () => {
    expect(setProgress("", 999)).toBe("[Progress] 100");
    expect(setProgress("", -5)).toBe("[Progress] 0");
    expect(setProgress("", "abc")).toBe("[Progress] 0");
  });

  it("round-trips", () => {
    expect(extractProgress(setProgress("body", 42))).toBe(42);
  });
});

describe("tagged step numbers", () => {
  it("parses a comma list", () => {
    expect(Array.from(parseTaggedStepNumbers("[StepDone] 1, 3, 5", STEP_DONE_RE)).sort()).toEqual([1, 3, 5]);
  });

  it("returns an empty set when the tag is absent", () => {
    expect(parseTaggedStepNumbers("nothing", STEP_DONE_RE).size).toBe(0);
  });

  it("writes the set back", () => {
    const out = setTaggedStepNumbers("body", STEP_DONE_RE, "StepDone", new Set([2, 1]));
    expect(out).toContain("[StepDone]");
    expect(Array.from(parseTaggedStepNumbers(out, STEP_DONE_RE)).sort()).toEqual([1, 2]);
  });

  it("round-trips through the pending tag too", () => {
    const out = setTaggedStepNumbers("", STEP_PENDING_RE, "StepPending", new Set([4]));
    expect(Array.from(parseTaggedStepNumbers(out, STEP_PENDING_RE))).toEqual([4]);
  });
});

describe("roleCanCompleteStep", () => {
  it("permits only the matching role", () => {
    expect(roleCanCompleteStep("accountant", "accountant")).toBe(true);
    expect(roleCanCompleteStep("secretary", "secretary")).toBe(true);
    expect(roleCanCompleteStep("secretary", "accountant")).toBe(false);
    expect(roleCanCompleteStep("owner", "admin")).toBe(true);
  });

  it("treats unknown values as accountant on both sides", () => {
    expect(roleCanCompleteStep(null, null)).toBe(true);
  });
});

describe("getNextOpenStepIndex", () => {
  const steps = [{}, {}, {}];

  it("returns the first step when nothing is done", () => {
    expect(getNextOpenStepIndex(steps, new Set(), new Set(), new Set())).toBe(0);
  });

  it("skips completed, pending, and remarked steps", () => {
    expect(getNextOpenStepIndex(steps, new Set([1]), new Set(), new Set())).toBe(1);
    expect(getNextOpenStepIndex(steps, new Set([1]), new Set([2]), new Set())).toBe(2);
    expect(getNextOpenStepIndex(steps, new Set([1]), new Set([2]), new Set([3]))).toBe(3);
  });

  it("accepts arrays and a remark object keyed by step number", () => {
    expect(getNextOpenStepIndex(steps, [1], [], {})).toBe(1);
    expect(getNextOpenStepIndex(steps, [], [], { 1: "note" })).toBe(1);
  });

  it("returns the length when every step is closed", () => {
    expect(getNextOpenStepIndex(steps, new Set([1, 2, 3]), new Set(), new Set())).toBe(3);
  });

  it("tolerates a missing step list", () => {
    expect(getNextOpenStepIndex(null, new Set(), new Set(), new Set())).toBe(0);
  });
});

describe("formatStepNumberLabel", () => {
  it("summarises one, two, and many steps", () => {
    expect(formatStepNumberLabel([{ number: 1 }])).toBe("Step 1");
    expect(formatStepNumberLabel([{ number: 1 }, { number: 2 }])).toBe("Steps 1 and 2");
    expect(formatStepNumberLabel([{ number: 1 }, { number: 2 }, { number: 3 }])).toBe("Steps 1, 2, 3");
  });

  it("truncates beyond three with a +n suffix", () => {
    expect(formatStepNumberLabel([1, 2, 3, 4, 5].map((number) => ({ number })))).toBe("Steps 1, 2, 3 +2");
  });

  it("returns an empty label for nothing", () => {
    expect(formatStepNumberLabel([])).toBe("");
    expect(formatStepNumberLabel(null)).toBe("");
  });
});

describe("priorityMeta", () => {
  it("maps the known priorities and their synonyms", () => {
    expect(priorityMeta("high").label).toBe("High");
    expect(priorityMeta("urgent").label).toBe("High");
    expect(priorityMeta("medium").label).toBe("Medium");
    expect(priorityMeta("normal").label).toBe("Medium");
    expect(priorityMeta("low").label).toBe("Low");
  });

  it("always returns a class string", () => {
    ["high", "medium", "low", "", "weird"].forEach((value) =>
      expect(typeof priorityMeta(value).cls).toBe("string")
    );
  });

  it("passes an unknown priority through, and shows a dash for none", () => {
    expect(priorityMeta("Blocker").label).toBe("Blocker");
    expect(priorityMeta("").label).toBe("—");
  });
});

describe("step line writing", () => {
  it("formats a step line with its assignee", () => {
    expect(formatTaskStepLine(2, "Do it", "secretary")).toBe("Step 2 (Secretary): Do it");
  });

  it("defaults an invalid step number to 1", () => {
    expect(formatTaskStepLine(0, "x", "accountant")).toBe("Step 1 (Accountant): x");
    expect(formatTaskStepLine("abc", "x", "accountant")).toBe("Step 1 (Accountant): x");
  });

  it("replaces the whole step block, keeping other lines", () => {
    const out = replaceTaskSteps("Intro line\nStep 1: old", [{ text: "new", assignee: "owner" }]);
    expect(out).toContain("Intro line");
    expect(out).toContain("Step 1 (Owner): new");
    expect(out).not.toContain("old");
  });

  it("round-trips through the parser", () => {
    const out = replaceTaskSteps("", [
      { text: "one", assignee: "secretary" },
      { text: "two", assignee: "accountant" },
    ]);
    expect(parseTaskSteps(out)).toEqual([
      { number: 1, assignee: "secretary", text: "one" },
      { number: 2, assignee: "accountant", text: "two" },
    ]);
  });
});

describe("upsertTaskMetaLine", () => {
  it("adds a tag that is not present", () => {
    expect(upsertTaskMetaLine("body", "Priority", "High")).toBe("body\n[Priority] High");
  });

  it("replaces an existing tag in place", () => {
    expect(upsertTaskMetaLine("[Priority] Low\nbody", "Priority", "High")).toBe("[Priority] High\nbody");
  });

  it("collapses duplicate tags to one", () => {
    const out = upsertTaskMetaLine("[Priority] Low\n[Priority] Medium", "Priority", "High");
    expect(out.match(/\[Priority\]/g)).toHaveLength(1);
  });
});

describe("task predicates", () => {
  it("identifies completed and history tasks", () => {
    expect(isTaskCompleted({ status: "Done" })).toBe(true);
    expect(isTaskCompleted({ status: "completed" })).toBe(true);
    expect(isTaskCompleted({ status: "In Progress" })).toBe(false);
    expect(isHistoryTask({ status: "done" })).toBe(true);
    expect(isHistoryTask({ status: "pending" })).toBe(false);
  });

  it("builds a stable task key", () => {
    expect(getTaskKey({ id: 5 })).toBe("5");
    expect(getTaskKey({ task_id: 7 })).toBe("7");
    expect(getTaskKey({})).toBe("");
  });

  it("labels the task creator with a fallback", () => {
    expect(getTaskCreatorLabel({ created_by_name: "Ada" })).toBe("Ada");
    expect(getTaskCreatorLabel({ created_by: 3 })).toBe("User #3");
    expect(getTaskCreatorLabel({})).toBe("-");
  });
});

describe("sortTasksNewestFirst", () => {
  it("orders by created_at descending", () => {
    const sorted = sortTasksNewestFirst([
      { id: 1, created_at: "2026-01-01T00:00:00" },
      { id: 2, created_at: "2026-06-01T00:00:00" },
    ]);
    expect(sorted.map((t) => t.id)).toEqual([2, 1]);
  });

  it("falls back to descending id when there is no timestamp", () => {
    expect(sortTasksNewestFirst([{ id: 1 }, { id: 9 }]).map((t) => t.id)).toEqual([9, 1]);
  });

  it("puts timestamped tasks ahead of untimestamped ones", () => {
    const sorted = sortTasksNewestFirst([{ id: 1 }, { id: 2, created_at: "2020-01-01T00:00:00" }]);
    expect(sorted[0].id).toBe(2);
  });

  it("does not mutate the input", () => {
    const input = [{ id: 1 }, { id: 9 }];
    sortTasksNewestFirst(input);
    expect(input.map((t) => t.id)).toEqual([1, 9]);
  });

  it("tolerates a non-array", () => {
    expect(sortTasksNewestFirst(null)).toEqual([]);
  });
});
