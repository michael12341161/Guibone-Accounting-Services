import { shouldCloseStepsPanel } from "./work_update_helpers";

/**
 * Regression cover for the "Work Update card shows a completed task" bug.
 *
 * The floating steps card kept its own copy of the task it was opened for.
 * Nothing closed it when that task left the active list, so marking a task done
 * left the card sitting on screen showing a finished task - still there after
 * the user went off, created a new task, and came back.
 *
 * All three work-update views (admin, secretary, accountant) shared the defect
 * and now share this predicate.
 */

const task = (id, extra = {}) => ({ id, title: `Task ${id}`, ...extra });

describe("panel is left open while its task is still active", () => {
  it("stays open when the task is in the active list", () => {
    expect(shouldCloseStepsPanel(true, task(17), [task(17), task(18)])).toBe(false);
  });

  it("stays open when the task object is a different instance with the same id", () => {
    // A refresh replaces every task object; identity must not decide this.
    expect(shouldCloseStepsPanel(true, { id: 17 }, [{ id: 17, title: "refetched" }])).toBe(false);
  });

  it("matches ids across string and number forms", () => {
    // The card is opened from a rendered row (string ids) while the refreshed
    // list comes from JSON (numbers).
    expect(shouldCloseStepsPanel(true, { id: "17" }, [{ id: 17 }])).toBe(false);
    expect(shouldCloseStepsPanel(true, { id: 17 }, [{ id: "17" }])).toBe(false);
  });

  it("tolerates surrounding whitespace in an id", () => {
    expect(shouldCloseStepsPanel(true, { id: " 17 " }, [{ id: "17" }])).toBe(false);
  });

  it("falls back to task_id when id is absent", () => {
    expect(shouldCloseStepsPanel(true, { task_id: 17 }, [{ task_id: 17 }])).toBe(false);
    expect(shouldCloseStepsPanel(true, { id: 17 }, [{ task_id: 17 }])).toBe(false);
  });
});

describe("panel closes when its task leaves the active list", () => {
  it("closes when the task was marked done", () => {
    // markDone drops the task out of activeTasks; this is the reported bug.
    expect(shouldCloseStepsPanel(true, task(16), [task(17)])).toBe(true);
  });

  it("closes when the task was cancelled", () => {
    expect(shouldCloseStepsPanel(true, task(16), [task(17), task(18)])).toBe(true);
  });

  it("closes when a background refresh empties the active list", () => {
    expect(shouldCloseStepsPanel(true, task(16), [])).toBe(true);
  });

  it("closes when the open task has no usable id", () => {
    // Nothing can be resolved against the list, so there is nothing to show.
    expect(shouldCloseStepsPanel(true, {}, [task(17)])).toBe(true);
    expect(shouldCloseStepsPanel(true, { id: "" }, [task(17)])).toBe(true);
    expect(shouldCloseStepsPanel(true, { id: "   " }, [task(17)])).toBe(true);
    expect(shouldCloseStepsPanel(true, null, [task(17)])).toBe(true);
  });

  it("does not confuse an id that is a prefix of another", () => {
    expect(shouldCloseStepsPanel(true, { id: 1 }, [{ id: 17 }, { id: 100 }])).toBe(true);
  });

  it("survives a malformed active list", () => {
    expect(shouldCloseStepsPanel(true, task(17), null)).toBe(true);
    expect(shouldCloseStepsPanel(true, task(17), undefined)).toBe(true);
    expect(shouldCloseStepsPanel(true, task(17), [null, undefined, {}])).toBe(true);
  });
});

describe("a closed panel is never asked to close again", () => {
  it("returns false whenever the panel is already shut", () => {
    // Guards against the effect looping on its own state updates.
    expect(shouldCloseStepsPanel(false, null, [])).toBe(false);
    expect(shouldCloseStepsPanel(false, task(16), [])).toBe(false);
    expect(shouldCloseStepsPanel(false, task(16), [task(17)])).toBe(false);
  });
});

describe("the reported scenario, end to end", () => {
  it("closes the card for the completed task and leaves the new one alone", () => {
    // 1. Card opened on task 16 while it was still active.
    const active = [task(16), task(17)];
    expect(shouldCloseStepsPanel(true, task(16), active)).toBe(false);

    // 2. Task 16 is marked done and drops out of the active list.
    const afterDone = [task(17)];
    expect(shouldCloseStepsPanel(true, task(16), afterDone)).toBe(true);

    // 3. A new task 18 is created; the card must not reopen on the old task.
    const afterCreate = [task(17), task(18)];
    expect(shouldCloseStepsPanel(true, task(16), afterCreate)).toBe(true);

    // 4. Opening the card on the new task works normally.
    expect(shouldCloseStepsPanel(true, task(18), afterCreate)).toBe(false);
  });
});
