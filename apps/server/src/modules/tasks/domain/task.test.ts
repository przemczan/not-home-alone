import { describe, expect, it } from "vitest";
import {
  AssigneeNotAllowed,
  ChecklistStepNotFound,
  DueTimeNeedsDate,
  InvalidTaskText,
} from "./errors.ts";
import {
  edit,
  give,
  inOpenOrder,
  isUnchangedCopy,
  markDone,
  newTask,
  nextCopyOf,
  share,
  tickStep,
  undoDone,
  untickStep,
  type NewTaskDetails,
  type Task,
} from "./task.ts";

const madeAt = new Date("2026-03-01T09:00:00.000Z");
const later = (minutes: number): Date => new Date(madeAt.getTime() + minutes * 60_000);

/** Step ids `step-1`, `step-2`, … in the order they are asked for. */
function stepIds(): () => string {
  let next = 0;
  return () => {
    next += 1;
    return `step-${String(next)}`;
  };
}

function task(details: Partial<NewTaskDetails> = {}, overrides: Partial<Task> = {}): Task {
  return {
    ...newTask(
      { id: "task", familyId: "family", ownerId: "owner", stepId: stepIds() },
      { title: "Tidy up", ...details },
      madeAt,
    ),
    ...overrides,
  };
}

describe("a new task", () => {
  it("is open and shared, for anyone, with the defaults and its texts trimmed", () => {
    expect(
      task({ title: "  Tidy up ", checklist: [{ text: " Toys " }, { text: "Books" }] }),
    ).toEqual({
      id: "task",
      familyId: "family",
      ownerId: "owner",
      title: "Tidy up",
      description: "",
      category: "other",
      priority: "medium",
      assigneeId: null,
      private: false,
      dueDate: null,
      dueTime: null,
      points: 0,
      status: "open",
      done: null,
      checklist: [
        { id: "step-1", text: "Toys", ticked: false },
        { id: "step-2", text: "Books", ticked: false },
      ],
      createdAt: madeAt,
      updatedAt: madeAt,
      seriesId: null,
      repeat: null,
      nextCopyId: null,
    });
  });

  it("keeps the fields given", () => {
    expect(
      task({
        description: " Before dinner ",
        category: "cleaning",
        priority: "high",
        assigneeId: "child",
        dueDate: "2026-03-02",
        dueTime: "18:00",
      }),
    ).toMatchObject({
      description: "Before dinner",
      category: "cleaning",
      priority: "high",
      assigneeId: "child",
      dueDate: "2026-03-02",
      dueTime: "18:00",
    });
  });

  it("refuses texts the rules refuse", () => {
    expect(() => task({ title: " " })).toThrow(InvalidTaskText);
    expect(() => task({ title: "x".repeat(121) })).toThrow(InvalidTaskText);
    expect(() => task({ description: "x".repeat(2001) })).toThrow(InvalidTaskText);
    expect(() => task({ checklist: [{ text: " " }] })).toThrow(InvalidTaskText);
    expect(() => task({ checklist: [{ text: "x".repeat(201) }] })).toThrow(InvalidTaskText);
    expect(() => task({ checklist: Array.from({ length: 51 }, () => ({ text: "x" })) })).toThrow(
      InvalidTaskText,
    );
    expect(
      task({ checklist: Array.from({ length: 50 }, () => ({ text: "x" })) }).checklist,
    ).toHaveLength(50);
  });

  it("refuses a due time without a due date", () => {
    expect(() => task({ dueTime: "18:00" })).toThrow(DueTimeNeedsDate);
    expect(() => task({ dueDate: null, dueTime: "18:00" })).toThrow(DueTimeNeedsDate);
  });

  it("gives a private task to its owner, left out or named", () => {
    expect(task({ private: true }).assigneeId).toBe("owner");
    expect(task({ private: true, assigneeId: "owner" }).assigneeId).toBe("owner");
  });

  it("refuses a private task given to anyone else, or to anyone", () => {
    expect(() => task({ private: true, assigneeId: "child" })).toThrow(AssigneeNotAllowed);
    expect(() => task({ private: true, assigneeId: null })).toThrow(AssigneeNotAllowed);
  });

  it("has no points, whoever makes it", () => {
    expect(task().points).toBe(0);
  });
});

describe("editing", () => {
  it("changes the fields given and leaves the rest", () => {
    const before = task({ description: "Old", dueDate: "2026-03-02" });
    const { task: edited, changed } = edit(
      before,
      { title: " New ", category: "cooking", priority: "low" },
      stepIds(),
      later(5),
    );
    expect(changed).toBe(true);
    expect(edited).toEqual({
      ...before,
      title: "New",
      category: "cooking",
      priority: "low",
      updatedAt: later(5),
    });
  });

  it("changes nothing for the values the task has, or none given", () => {
    const before = task({ priority: "high" });
    expect(edit(before, { title: "Tidy up", priority: "high" }, stepIds(), later(5))).toEqual({
      task: before,
      changed: false,
    });
    expect(edit(before, {}, stepIds(), later(5))).toEqual({ task: before, changed: false });
  });

  it("clears the due time with the due date", () => {
    const before = task({ dueDate: "2026-03-02", dueTime: "18:00" });
    expect(edit(before, { dueDate: null }, stepIds(), later(5)).task).toMatchObject({
      dueDate: null,
      dueTime: null,
    });
  });

  it("keeps the due time when only the due date moves", () => {
    const before = task({ dueDate: "2026-03-02", dueTime: "18:00" });
    expect(edit(before, { dueDate: "2026-03-03" }, stepIds(), later(5)).task).toMatchObject({
      dueDate: "2026-03-03",
      dueTime: "18:00",
    });
  });

  it("refuses a due time left without a due date", () => {
    expect(() => edit(task(), { dueTime: "18:00" }, stepIds(), later(5))).toThrow(DueTimeNeedsDate);
    const dated = task({ dueDate: "2026-03-02" });
    expect(() => edit(dated, { dueDate: null, dueTime: "18:00" }, stepIds(), later(5))).toThrow(
      DueTimeNeedsDate,
    );
    expect(edit(dated, { dueTime: "18:00" }, stepIds(), later(5)).task.dueTime).toBe("18:00");
  });

  it("replaces the checklist: kept steps keep their tick, new ones start unticked", () => {
    const before = tickStep(
      task({ checklist: [{ text: "Toys" }, { text: "Books" }] }),
      "step-1",
      later(1),
    ).task;
    const ids = stepIds();
    ids();
    ids();
    const { task: edited, changed } = edit(
      before,
      { checklist: [{ text: "Bed" }, { id: "step-1", text: " Toys away " }] },
      ids,
      later(5),
    );
    expect(changed).toBe(true);
    expect(edited.checklist).toEqual([
      { id: "step-3", text: "Bed", ticked: false },
      { id: "step-1", text: "Toys away", ticked: true },
    ]);
  });

  it("changes nothing for the same checklist, and something for a new order", () => {
    const before = task({ checklist: [{ text: "Toys" }, { text: "Books" }] });
    const same = [
      { id: "step-1", text: "Toys" },
      { id: "step-2", text: "Books" },
    ];
    expect(edit(before, { checklist: same }, stepIds(), later(5)).changed).toBe(false);
    expect(edit(before, { checklist: same.toReversed() }, stepIds(), later(5)).changed).toBe(true);
  });

  it("refuses a step the task lacks, or one named twice", () => {
    const before = task({ checklist: [{ text: "Toys" }] });
    expect(() =>
      edit(before, { checklist: [{ id: "unknown", text: "x" }] }, stepIds(), later(5)),
    ).toThrow(ChecklistStepNotFound);
    expect(() =>
      edit(
        before,
        {
          checklist: [
            { id: "step-1", text: "x" },
            { id: "step-1", text: "y" },
          ],
        },
        stepIds(),
        later(5),
      ),
    ).toThrow(InvalidTaskText);
  });
});

describe("giving", () => {
  it("gives a shared task to a member or to anyone", () => {
    const toChild = give(task(), "child", later(5));
    expect(toChild).toEqual({
      task: { ...task(), assigneeId: "child", updatedAt: later(5) },
      changed: true,
    });
    expect(give(toChild.task, null, later(6)).task.assigneeId).toBeNull();
  });

  it("changes nothing when given to whom it is given already", () => {
    const before = task({ assigneeId: "child" });
    expect(give(before, "child", later(5))).toEqual({ task: before, changed: false });
  });

  it("keeps a private task given to its owner, and refuses any other", () => {
    const own = task({ private: true });
    expect(give(own, "owner", later(5))).toEqual({ task: own, changed: false });
    expect(() => give(own, "child", later(5))).toThrow(AssigneeNotAllowed);
    expect(() => give(own, null, later(5))).toThrow(AssigneeNotAllowed);
  });
});

describe("sharing", () => {
  it("shares a private task, which stays given to its owner", () => {
    expect(share(task({ private: true }), later(5))).toEqual({
      task: { ...task({ private: true }), private: false, updatedAt: later(5) },
      changed: true,
    });
  });

  it("changes nothing for a shared task", () => {
    const shared = task();
    expect(share(shared, later(5))).toEqual({ task: shared, changed: false });
  });
});

describe("marking done and undoing it", () => {
  it("records who marked it done and when, whatever its steps", () => {
    const { task: done, changed } = markDone(
      task({ checklist: [{ text: "Toys" }] }),
      "child",
      later(5),
    );
    expect(changed).toBe(true);
    expect(done).toMatchObject({
      status: "done",
      done: { by: "child", at: later(5) },
      updatedAt: later(5),
    });
  });

  it("keeps the first to mark it done, reported unchanged", () => {
    const first = markDone(task(), "first", later(5)).task;
    expect(markDone(first, "second", later(6))).toEqual({ task: first, changed: false });
  });

  it("opens a done task again, and leaves an open one", () => {
    const done = markDone(task(), "child", later(5)).task;
    const { task: undone, changed } = undoDone(done, later(6));
    expect(changed).toBe(true);
    expect(undone).toEqual({ ...task(), updatedAt: later(6) });
    expect(undoDone(task(), later(6))).toEqual({ task: task(), changed: false });
  });
});

function listed(): Task {
  return task({ checklist: [{ text: "Toys" }, { text: "Books" }] });
}

describe("ticking a step", () => {
  it("ticks and unticks one step", () => {
    const ticked = tickStep(listed(), "step-2", later(5));
    expect(ticked.changed).toBe(true);
    expect(ticked.task.checklist.map((step) => step.ticked)).toEqual([false, true]);
    expect(ticked.task.updatedAt).toEqual(later(5));
    const unticked = untickStep(ticked.task, "step-2", later(6));
    expect(unticked.changed).toBe(true);
    expect(unticked.task.checklist.map((step) => step.ticked)).toEqual([false, false]);
  });

  it("changes nothing for a step ticked or unticked already", () => {
    const ticked = tickStep(listed(), "step-1", later(5)).task;
    expect(tickStep(ticked, "step-1", later(6))).toEqual({ task: ticked, changed: false });
    expect(untickStep(listed(), "step-1", later(6))).toEqual({ task: listed(), changed: false });
  });

  it("refuses a step the task lacks", () => {
    expect(() => tickStep(listed(), "unknown", later(5))).toThrow(ChecklistStepNotFound);
    expect(() => untickStep(listed(), "unknown", later(5))).toThrow(ChecklistStepNotFound);
  });
});

function made(id: string, details: Partial<NewTaskDetails>, minutes = 0): Task {
  return { ...task(details), id, createdAt: later(minutes) };
}

describe("the open order", () => {
  it("is by due date, none last, then priority, high first, then oldest made first", () => {
    const ordered = inOpenOrder([
      made("undated-low", { priority: "low" }),
      made("undated-high", { priority: "high" }),
      made("late", { dueDate: "2026-03-05" }),
      made("soon-medium-newer", { dueDate: "2026-03-02" }, 5),
      made("soon-medium-older", { dueDate: "2026-03-02" }, 1),
      made("soon-high", { dueDate: "2026-03-02", priority: "high" }, 9),
      made("b-tie", {}),
      made("a-tie", {}),
    ]);
    expect(ordered.map((each) => each.id)).toEqual([
      "soon-high",
      "soon-medium-older",
      "soon-medium-newer",
      "late",
      "undated-high",
      "a-tie",
      "b-tie",
      "undated-low",
    ]);
  });
});

describe("the next copy of a recurring task", () => {
  const repeat = { unit: "day", interval: 1, ends: { kind: "never" } } as const;
  const copyAt = later(60);

  function recurring(details: Partial<NewTaskDetails> = {}): Task {
    const done = markDone(
      tickStep(
        task(
          {
            description: "Before dinner",
            category: "cleaning",
            priority: "high",
            assigneeId: "child",
            dueDate: "2026-03-01",
            dueTime: "18:00",
            checklist: [{ text: "Toys" }, { text: "Books" }],
            ...details,
          },
          { seriesId: "series", repeat, points: 5 },
        ),
        "step-1",
        later(5),
      ).task,
      "child",
      later(10),
    ).task;
    return { ...done, nextCopyId: "older-copy" };
  }

  it("copies the task's fields, open and due on the next date, its steps unticked with new ids", () => {
    let next = 0;
    const copy = nextCopyOf(
      recurring(),
      {
        id: "copy",
        dueDate: "2026-03-02",
        stepId: () => {
          next += 1;
          return `new-step-${String(next)}`;
        },
        assigneeAllowed: true,
      },
      copyAt,
    );
    expect(copy).toEqual({
      id: "copy",
      familyId: "family",
      ownerId: "owner",
      title: "Tidy up",
      description: "Before dinner",
      category: "cleaning",
      priority: "high",
      assigneeId: "child",
      private: false,
      dueDate: "2026-03-02",
      dueTime: "18:00",
      points: 5,
      status: "open",
      done: null,
      checklist: [
        { id: "new-step-1", text: "Toys", ticked: false },
        { id: "new-step-2", text: "Books", ticked: false },
      ],
      createdAt: copyAt,
      updatedAt: copyAt,
      seriesId: "series",
      repeat,
      nextCopyId: null,
    });
  });

  it("keeps a task for anyone for anyone", () => {
    const copy = nextCopyOf(
      recurring({ assigneeId: null }),
      { id: "copy", dueDate: "2026-03-02", stepId: stepIds(), assigneeAllowed: true },
      copyAt,
    );
    expect(copy.assigneeId).toBeNull();
  });

  it("leaves it to anyone when the assignee may no longer be given tasks", () => {
    const copy = nextCopyOf(
      recurring(),
      { id: "copy", dueDate: "2026-03-02", stepId: stepIds(), assigneeAllowed: false },
      copyAt,
    );
    expect(copy.assigneeId).toBeNull();
  });

  it("keeps a private copy private and given to its owner", () => {
    const copy = nextCopyOf(
      recurring({ private: true, assigneeId: undefined }),
      { id: "copy", dueDate: "2026-03-02", stepId: stepIds(), assigneeAllowed: false },
      copyAt,
    );
    expect(copy).toMatchObject({ private: true, assigneeId: "owner", ownerId: "owner" });
  });

  it("is unchanged until something writes to it", () => {
    const copy = nextCopyOf(
      recurring(),
      { id: "copy", dueDate: "2026-03-02", stepId: stepIds(), assigneeAllowed: true },
      copyAt,
    );
    const stepId = copy.checklist[0]?.id ?? "";
    expect(isUnchangedCopy(copy)).toBe(true);
    expect(isUnchangedCopy(edit(copy, { title: "Changed" }, stepIds(), later(61)).task)).toBe(
      false,
    );
    expect(isUnchangedCopy(tickStep(copy, stepId, later(61)).task)).toBe(false);
    expect(isUnchangedCopy(give(copy, null, later(61)).task)).toBe(false);
    // An edit that changes nothing leaves it unchanged.
    expect(isUnchangedCopy(edit(copy, { title: "Tidy up" }, stepIds(), later(61)).task)).toBe(true);
  });

  it("is changed once marked done, even at the moment it was made", () => {
    const copy = nextCopyOf(
      recurring(),
      { id: "copy", dueDate: "2026-03-02", stepId: stepIds(), assigneeAllowed: true },
      copyAt,
    );
    expect(isUnchangedCopy(markDone(copy, "child", copyAt).task)).toBe(false);
  });
});
