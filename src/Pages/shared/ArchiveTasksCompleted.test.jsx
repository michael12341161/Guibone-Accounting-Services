import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom";

import ArchiveTasksCompleted from "./ArchiveTasksCompleted";

/**
 * The admin and secretary archive panels were byte-identical apart from one
 * word in the caption. These tests pin the rendered behaviour of the merged
 * component so the two role variants cannot drift back apart, and so the next
 * (much larger) page merge has a pattern to follow.
 */

const task = (overrides = {}) => ({
  id: "1",
  title: "File 2551Q",
  clientName: "Dela Cruz Trading",
  serviceName: "Tax Filing",
  statusLabel: "Completed",
  priority: "High",
  dueDateLabel: "Mar 15, 2026",
  accountantName: "Juan Cruz",
  stepCount: 3,
  description: "Quarterly percentage tax return.",
  ...overrides,
});

describe("empty state", () => {
  it("shows the placeholder when there are no tasks", () => {
    render(<ArchiveTasksCompleted tasks={[]} />);
    expect(screen.getByText("No tasks in archive.")).toBeInTheDocument();
  });

  it("shows the placeholder when tasks is not an array", () => {
    // The original guarded with Array.isArray, so a null or object payload
    // from a failed fetch renders the placeholder rather than throwing.
    render(<ArchiveTasksCompleted tasks={null} />);
    expect(screen.getByText("No tasks in archive.")).toBeInTheDocument();

    render(<ArchiveTasksCompleted tasks={undefined} />);
    expect(screen.getAllByText("No tasks in archive.")).toHaveLength(2);
  });

  it("does not render the header when empty", () => {
    render(<ArchiveTasksCompleted tasks={[]} />);
    expect(screen.queryByText("Task Archive")).not.toBeInTheDocument();
  });
});

describe("scope caption", () => {
  // The single difference between the two original files. Both strings are
  // asserted verbatim, including the "current" that appears only in the admin
  // wording, so the merge cannot quietly reword either screen.
  it("uses the admin wording by default", () => {
    render(<ArchiveTasksCompleted tasks={[task()]} />);
    expect(
      screen.getByText("These are the tasks moved out of the current admin to-do list.")
    ).toBeInTheDocument();
  });

  it("uses the admin wording when scope is admin", () => {
    render(<ArchiveTasksCompleted scope="admin" tasks={[task()]} />);
    expect(
      screen.getByText("These are the tasks moved out of the current admin to-do list.")
    ).toBeInTheDocument();
  });

  it("uses the secretary wording when scope is secretary", () => {
    render(<ArchiveTasksCompleted scope="secretary" tasks={[task()]} />);
    expect(
      screen.getByText("These are the tasks moved out of the secretary to-do list.")
    ).toBeInTheDocument();
  });

  it("falls back to the admin wording for an unknown scope", () => {
    render(<ArchiveTasksCompleted scope="accountant" tasks={[task()]} />);
    expect(
      screen.getByText("These are the tasks moved out of the current admin to-do list.")
    ).toBeInTheDocument();
  });
});

describe("task count", () => {
  it("renders the singular noun for one task", () => {
    render(<ArchiveTasksCompleted tasks={[task()]} />);
    expect(screen.getByText("1 task")).toBeInTheDocument();
  });

  it("renders the plural noun for several tasks", () => {
    render(<ArchiveTasksCompleted tasks={[task(), task({ id: "2" })]} />);
    expect(screen.getByText("2 tasks")).toBeInTheDocument();
  });
});

describe("task details", () => {
  it("renders every field of a task", () => {
    render(<ArchiveTasksCompleted tasks={[task()]} />);

    expect(screen.getByText("File 2551Q")).toBeInTheDocument();
    expect(screen.getByText("Dela Cruz Trading | Tax Filing")).toBeInTheDocument();
    expect(screen.getByText("Completed")).toBeInTheDocument();
    expect(screen.getByText("High")).toBeInTheDocument();
    expect(screen.getByText("Due: Mar 15, 2026")).toBeInTheDocument();
    expect(screen.getByText("Juan Cruz")).toBeInTheDocument();
    expect(screen.getByText("3 steps")).toBeInTheDocument();
    expect(screen.getByText("Quarterly percentage tax return.")).toBeInTheDocument();
    expect(screen.getByText("Archived")).toBeInTheDocument();
  });

  it("falls back to Pending when the task has no status label", () => {
    render(<ArchiveTasksCompleted tasks={[task({ statusLabel: "" })]} />);
    expect(screen.getByText("Pending")).toBeInTheDocument();
  });

  it("falls back to a placeholder when the task has no description", () => {
    render(<ArchiveTasksCompleted tasks={[task({ description: "" })]} />);
    expect(screen.getByText("No additional description.")).toBeInTheDocument();
  });

  it("renders the singular noun for a one-step task", () => {
    render(<ArchiveTasksCompleted tasks={[task({ stepCount: 1 })]} />);
    expect(screen.getByText("1 step")).toBeInTheDocument();
  });

  it("renders one card per task", () => {
    render(
      <ArchiveTasksCompleted
        tasks={[task({ title: "First" }), task({ id: "2", title: "Second" })]}
      />
    );
    expect(screen.getByText("First")).toBeInTheDocument();
    expect(screen.getByText("Second")).toBeInTheDocument();
  });
});

describe("priority colour", () => {
  // The palette is role-independent and was identical in both files. The badge
  // is located by the text the user actually sees, so these assert "the label
  // High is the one wearing rose" rather than probing the DOM by class.
  // `label` is what the user sees after the DOM's own whitespace handling,
  // which is not always the raw prop - see the case-insensitivity test.
  const priorityOf = (value, label = value) => {
    render(<ArchiveTasksCompleted tasks={[task({ priority: value })]} />);
    return screen.getByText(label).className;
  };

  it("paints high priority rose", () => {
    expect(priorityOf("High")).toContain("bg-rose-500");
  });

  it("paints medium priority amber", () => {
    expect(priorityOf("Medium")).toContain("bg-amber-500");
  });

  it("paints low priority emerald", () => {
    expect(priorityOf("Low")).toContain("bg-emerald-500");
  });

  it("is case and whitespace insensitive", () => {
    expect(priorityOf("  hIgH  ", "hIgH")).toContain("bg-rose-500");
  });

  it("treats an unrecognised priority as low", () => {
    expect(priorityOf("Critical")).toContain("bg-emerald-500");
  });

  it("renders without a priority at all", () => {
    // The badge is empty in this case, so there is no visible label to colour;
    // what matters is that the fallback in priorityClass does not throw.
    render(<ArchiveTasksCompleted tasks={[task({ priority: null })]} />);
    expect(screen.getByText("File 2551Q")).toBeInTheDocument();
  });
});

describe("restore action", () => {
  it("is hidden when no handler is supplied", () => {
    render(<ArchiveTasksCompleted tasks={[task()]} />);
    expect(screen.queryByRole("button", { name: /restore/i })).not.toBeInTheDocument();
  });

  it("calls the handler with the task id", async () => {
    const onRestore = jest.fn();
    render(<ArchiveTasksCompleted tasks={[task({ id: "42" })]} onRestore={onRestore} />);

    await userEvent.click(screen.getByRole("button", { name: "Restore" }));
    expect(onRestore).toHaveBeenCalledWith("42");
  });

  it("disables only the task currently being restored", () => {
    render(
      <ArchiveTasksCompleted
        tasks={[task({ id: "1", title: "First" }), task({ id: "2", title: "Second" })]}
        onRestore={jest.fn()}
        restoringTaskId="2"
      />
    );

    expect(screen.getByRole("button", { name: "Restore" })).toBeEnabled();
    const pending = screen.getByRole("button", { name: "Restoring..." });
    expect(pending).toBeDisabled();
  });

  it("matches the restoring id after trimming, and ignores a blank one", () => {
    const { rerender } = render(
      <ArchiveTasksCompleted tasks={[task({ id: "7" })]} onRestore={jest.fn()} restoringTaskId="  7  " />
    );
    expect(screen.getByRole("button", { name: "Restoring..." })).toBeInTheDocument();

    // A blank id must not put every row into the restoring state.
    rerender(
      <ArchiveTasksCompleted tasks={[task({ id: "7" })]} onRestore={jest.fn()} restoringTaskId="   " />
    );
    expect(screen.getByRole("button", { name: "Restore" })).toBeInTheDocument();
  });

  it("compares ids as strings so a numeric id still matches", () => {
    render(
      <ArchiveTasksCompleted tasks={[task({ id: 7 })]} onRestore={jest.fn()} restoringTaskId="7" />
    );
    expect(screen.getByRole("button", { name: "Restoring..." })).toBeDisabled();
  });

  it("renders a restore button per task", () => {
    render(
      <ArchiveTasksCompleted
        tasks={[task({ id: "1" }), task({ id: "2" }), task({ id: "3" })]}
        onRestore={jest.fn()}
      />
    );
    expect(screen.getAllByRole("button", { name: "Restore" })).toHaveLength(3);
  });
});

describe("both role variants render identically apart from the caption", () => {
  /**
   * The guarantee the whole merge rests on: two 109-line files collapsed into
   * one because their output differed in exactly one string. If a future edit
   * makes the scopes diverge anywhere else, this fails.
   *
   * This is a whole-markup comparison, which no Testing Library query can
   * express - queries answer "is X present", not "is the entire tree equal".
   * asFragment() is the sanctioned way to get the rendered output; serialising
   * it needs one detached element.
   */
  const markup = (element) => {
    const { asFragment } = render(element);
    const holder = document.createElement("div");
    holder.appendChild(asFragment());
    // Comparing the whole tree is the point of this test; no query expresses it.
    // eslint-disable-next-line testing-library/no-node-access
    return holder.innerHTML;
  };

  it("produces the same markup once the captions are normalised", () => {
    const rows = [task(), task({ id: "2", priority: "Medium", stepCount: 1 })];
    const noop = jest.fn();

    const adminHtml = markup(<ArchiveTasksCompleted scope="admin" tasks={rows} onRestore={noop} />);
    const secretaryHtml = markup(
      <ArchiveTasksCompleted scope="secretary" tasks={rows} onRestore={noop} />
    );

    const strip = (html) => html.replace(/These are the tasks moved out of the [^<]+/, "CAPTION");

    expect(strip(secretaryHtml)).toBe(strip(adminHtml));
    expect(secretaryHtml).not.toBe(adminHtml);
  });
});

describe("header", () => {
  it("labels the panel and captions it", () => {
    render(<ArchiveTasksCompleted tasks={[task()]} />);
    expect(screen.getByText("Task Archive")).toBeInTheDocument();
    expect(screen.getByText(/These are the tasks moved out/)).toBeInTheDocument();
  });
});
