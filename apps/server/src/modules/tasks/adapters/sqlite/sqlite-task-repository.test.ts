import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, onTestFinished } from "vitest";
import type { Database } from "../../../../platform/database/open.ts";
import type { ModuleDefinition } from "../../../../platform/modules/index.ts";
import { FakeClock } from "../../../../test-support/fake-clock.ts";
import { migratedDatabase, temporaryFileStorage } from "../../../../test-support/test-app.ts";
import {
  approvalUndoneEntry,
  byHandEntry,
  taskApprovedEntry,
  type PointsEntry,
} from "../../domain/points.ts";
import { newSeries, type Series } from "../../domain/series.ts";
import {
  approve,
  inSeries,
  markDone,
  newTask,
  tickStep,
  type NewTaskDetails,
  type Task,
} from "../../domain/task.ts";
import { tasksModule } from "../../index.ts";
import { SqlitePointsRepository } from "./sqlite-points-repository.ts";
import { SqliteSeriesRepository } from "./sqlite-series-repository.ts";
import { SqliteTaskRepository } from "./sqlite-task-repository.ts";

const databases: Database[] = [];

afterEach(() => {
  for (const opened of databases.splice(0)) opened.sqlite.close();
});

function openDatabase(): Database {
  const opened = migratedDatabase();
  databases.push(opened);
  return opened;
}

const madeAt = new Date("2026-03-01T09:00:00.000Z");
const later = (minutes: number): Date => new Date(madeAt.getTime() + minutes * 60_000);

interface FamilyRows {
  readonly familyId: string;
  /** Two members: the first owns the tasks below unless a test says otherwise. */
  readonly memberIds: readonly [string, string];
}

/** A family with two members, inserted directly. */
function familyWithMembers({ sqlite }: Database, username: string): FamilyRows {
  const at = Date.now();
  const rows: FamilyRows = { familyId: randomUUID(), memberIds: [randomUUID(), randomUUID()] };
  sqlite.prepare("INSERT INTO families (id, created_at) VALUES (?, ?)").run(rows.familyId, at);
  for (const [index, memberId] of rows.memberIds.entries()) {
    sqlite
      .prepare(
        "INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour) VALUES (?, ?, ?, 'Someone', 'parent', 0, ?, 'red')",
      )
      .run(memberId, rows.familyId, `${username}${String(index)}`, at);
  }
  return rows;
}

function made(
  family: FamilyRows,
  details: Partial<NewTaskDetails> & { readonly ownerId?: string } = {},
  at = madeAt,
): Task {
  const { ownerId = family.memberIds[0], ...rest } = details;
  return newTask(
    { id: randomUUID(), familyId: family.familyId, ownerId, stepId: randomUUID },
    { title: "Tidy up", ...rest },
    at,
  );
}

/** Marks the task done by the member as a Child would, for a Child's points: waiting when it has points. */
function doneBy(task: Task, memberId: string, at: Date): Task {
  return markDone(task, { memberId, role: "child" }, "child", at).task;
}

function idsOf(tasks: readonly Task[]): string[] {
  return tasks.map((task) => task.id).toSorted();
}

function countsOf({ sqlite }: Database, familyId: string): { tasks: number; steps: number } {
  const count = (table: string): number =>
    sqlite
      .prepare<[string], { n: number }>(`SELECT count(*) AS n FROM ${table} WHERE family_id = ?`)
      .get(familyId)?.n ?? 0;
  return { tasks: count("tasks"), steps: count("task_checklist_steps") };
}

function seriesCountOf({ sqlite }: Database, familyId: string): number {
  return (
    sqlite
      .prepare<[string], { n: number }>("SELECT count(*) AS n FROM task_series WHERE family_id = ?")
      .get(familyId)?.n ?? 0
  );
}

/** A daily series owned by `ownerId`, stored, and its first copy, stored too. */
function recurring(
  opened: Database,
  family: FamilyRows,
  details: Partial<NewTaskDetails> & { readonly ownerId?: string } = {},
): { series: Series; task: Task } {
  const task = made(family, { dueDate: "2026-03-01", ...details });
  const series = newSeries(
    { id: randomUUID(), familyId: family.familyId, ownerId: task.ownerId },
    { unit: "day", interval: 1, ends: { kind: "never" } },
    task.dueDate,
    madeAt,
  );
  new SqliteSeriesRepository(opened.db).add(series);
  const copy = inSeries(task, series);
  new SqliteTaskRepository(opened.db).add(copy);
  return { series, task: copy };
}

function definitionOn(opened: Database): Promise<ModuleDefinition> {
  return temporaryFileStorage(opened).then((storage) => {
    onTestFinished(() => storage.close());
    return tasksModule({
      database: opened,
      clock: new FakeClock(),
      liveEvents: { publish: () => undefined },
      files: storage.files,
      notifications: { notify: async () => undefined, withdraw: () => undefined },
      reminders: { replaceForItem: () => undefined, removeForItem: () => undefined },
      timeZones: { family: () => "UTC" },
      members: {
        find: () => undefined,
        list: () => [],
        parents: () => [],
        permissionFor: () => "none",
      },
    });
  });
}

describe("the tasks migration", () => {
  it("makes its tables on an empty database, each index led by family_id", () => {
    const { sqlite } = openDatabase();
    for (const table of ["tasks", "task_checklist_steps", "task_series", "task_points_entries"]) {
      const indexes = sqlite
        .prepare<[], { name: string; origin: string }>(`PRAGMA index_list('${table}')`)
        .all()
        .filter((index) => index.origin === "c");
      expect(indexes.length, table).toBeGreaterThan(0);
      for (const index of indexes) {
        const [first] = sqlite
          .prepare<[], { name: string }>(`PRAGMA index_info('${index.name}')`)
          .all();
        expect(first?.name, index.name).toBe("family_id");
      }
    }
  });

  it("checks who marked a task done and when together, the due time's date, the points and the status", () => {
    const opened = openDatabase();
    const family = familyWithMembers(opened, "checks");
    const [memberId] = family.memberIds;
    const insert = opened.sqlite.prepare(
      "INSERT INTO tasks (id, family_id, owner_id, title, description, category, priority, private, due_date, due_time, points, status, done_by, done_at, created_at, updated_at) VALUES (?, ?, ?, 't', '', 'other', 'medium', 0, ?, ?, ?, ?, ?, ?, 1, 1)",
    );
    const row = (
      overrides: Partial<{
        dueDate: string | null;
        dueTime: string | null;
        points: number;
        status: string;
        doneBy: string | null;
        doneAt: number | null;
      }>,
    ): unknown[] => {
      const values = {
        dueDate: null,
        dueTime: null,
        points: 0,
        status: "open",
        doneBy: null,
        doneAt: null,
        ...overrides,
      };
      return [
        randomUUID(),
        family.familyId,
        memberId,
        values.dueDate,
        values.dueTime,
        values.points,
        values.status,
        values.doneBy,
        values.doneAt,
      ];
    };

    expect(() => insert.run(...row({ doneBy: memberId }))).toThrow(/CHECK constraint failed/);
    expect(() => insert.run(...row({ doneAt: 1 }))).toThrow(/CHECK constraint failed/);
    expect(() => insert.run(...row({ dueTime: "18:00" }))).toThrow(/CHECK constraint failed/);
    expect(() => insert.run(...row({ points: 101 }))).toThrow(/CHECK constraint failed/);
    expect(() => insert.run(...row({ points: -1 }))).toThrow(/CHECK constraint failed/);
    expect(() => insert.run(...row({ status: "waiting" }))).toThrow(/CHECK constraint failed/);
    insert.run(
      ...row({
        dueDate: "2026-03-02",
        dueTime: "18:00",
        points: 100,
        status: "done",
        doneBy: memberId,
        doneAt: 1,
      }),
    );
    expect(
      opened.sqlite
        .prepare<[], { points: number }>("SELECT points FROM tasks WHERE points = 100")
        .all(),
    ).toHaveLength(1);
  });

  it("stores no points unless given: 0 by default", () => {
    const opened = openDatabase();
    const family = familyWithMembers(opened, "points");
    opened.sqlite
      .prepare(
        "INSERT INTO tasks (id, family_id, owner_id, title, description, category, priority, private, status, created_at, updated_at) VALUES (?, ?, ?, 't', '', 'other', 'medium', 0, 'open', 1, 1)",
      )
      .run(randomUUID(), family.familyId, family.memberIds[0]);
    expect(opened.sqlite.prepare("SELECT points FROM tasks").get()).toEqual({ points: 0 });
  });
});

describe("SqliteTaskRepository", () => {
  it("keeps a task with its checklist in order, and saves every change", () => {
    const opened = openDatabase();
    const repository = new SqliteTaskRepository(opened.db);
    const family = familyWithMembers(opened, "keeps");
    const task = made(family, {
      description: "Before dinner",
      category: "cleaning",
      priority: "high",
      assigneeId: family.memberIds[1],
      dueDate: "2026-03-02",
      dueTime: "18:00",
      checklist: [{ text: "Toys" }, { text: "Books" }, { text: "Bed" }],
    });
    repository.add(task);
    expect(repository.find(family.familyId, task.id)).toEqual(task);

    const [, second] = task.checklist;
    const ticked = tickStep(task, second?.id ?? "", later(1)).task;
    const done = doneBy(ticked, family.memberIds[1], later(2));
    repository.update(done);
    expect(repository.find(family.familyId, task.id)).toEqual(done);

    repository.delete(family.familyId, task.id);
    expect(repository.find(family.familyId, task.id)).toBeUndefined();
    expect(countsOf(opened, family.familyId)).toEqual({ tasks: 0, steps: 0 });
  });

  it("finds no task of another family", () => {
    const opened = openDatabase();
    const repository = new SqliteTaskRepository(opened.db);
    const ours = familyWithMembers(opened, "ours");
    const theirs = familyWithMembers(opened, "theirs");
    const task = made(theirs);
    repository.add(task);

    expect(repository.find(ours.familyId, task.id)).toBeUndefined();
    expect(repository.openTasks(ours.familyId, ours.memberIds[0])).toEqual([]);
    repository.delete(ours.familyId, task.id);
    expect(repository.find(theirs.familyId, task.id)).toEqual(task);
  });

  it("lists the open tasks a member sees: shared ones and their own private ones", () => {
    const opened = openDatabase();
    const repository = new SqliteTaskRepository(opened.db);
    const family = familyWithMembers(opened, "open");
    const [me, other] = family.memberIds;
    const shared = made(family, { ownerId: other });
    const mine = made(family, { ownerId: other, assigneeId: me });
    const myPrivate = made(family, { ownerId: me, private: true });
    const theirPrivate = made(family, { ownerId: other, private: true });
    const done = doneBy(made(family, { assigneeId: me }), me, later(1));
    const waiting = doneBy(made(family, { assigneeId: me, points: 5 }), me, later(1));
    expect(waiting.status).toBe("waiting-for-approval");
    for (const task of [shared, mine, myPrivate, theirPrivate, done, waiting]) {
      repository.add(task);
    }

    expect(idsOf(repository.openTasks(family.familyId, me))).toEqual(
      idsOf([shared, mine, myPrivate, waiting]),
    );
    expect(idsOf(repository.openTasks(family.familyId, me, { assigneeId: me }))).toEqual(
      idsOf([mine, myPrivate, waiting]),
    );
    expect(repository.find(family.familyId, waiting.id)).toEqual(waiting);
    expect(idsOf(repository.openTasks(family.familyId, other))).toEqual(
      idsOf([shared, mine, theirPrivate, waiting]),
    );
    expect(repository.completedTasks(family.familyId, me, undefined, 10)).toEqual([done]);
  });

  it("pages the done tasks a member sees, newest done first, then by id", () => {
    const opened = openDatabase();
    const repository = new SqliteTaskRepository(opened.db);
    const family = familyWithMembers(opened, "done");
    const [me, other] = family.memberIds;
    const doneAt = (
      minutes: number,
      details: Partial<NewTaskDetails> & { ownerId?: string } = {},
    ): Task => {
      const task = doneBy(made(family, details), me, later(minutes));
      repository.add(task);
      return task;
    };
    const first = doneAt(1);
    const tiedA = doneAt(2);
    const tiedB = doneAt(2);
    const mine = doneAt(3, { ownerId: me, private: true });
    doneAt(4, { ownerId: other, private: true });
    repository.add(made(family));

    const [tiedHigh, tiedLow] = tiedA.id > tiedB.id ? [tiedA, tiedB] : [tiedB, tiedA];
    const all = repository.completedTasks(family.familyId, me, undefined, 10);
    expect(all.map((task) => task.id)).toEqual([mine.id, tiedHigh.id, tiedLow.id, first.id]);

    const page = repository.completedTasks(family.familyId, me, undefined, 2);
    expect(page.map((task) => task.id)).toEqual([mine.id, tiedHigh.id]);
    const next = repository.completedTasks(
      family.familyId,
      me,
      { doneAt: later(2), id: tiedHigh.id },
      2,
    );
    expect(next.map((task) => task.id)).toEqual([tiedLow.id, first.id]);
  });

  it("tells whether a member sees a task, only in their own family", () => {
    const opened = openDatabase();
    const repository = new SqliteTaskRepository(opened.db);
    const family = familyWithMembers(opened, "visible");
    const stranger = familyWithMembers(opened, "stranger");
    const [me, other] = family.memberIds;
    const shared = made(family);
    const theirPrivate = made(family, { ownerId: other, private: true });
    repository.add(shared);
    repository.add(theirPrivate);

    expect(repository.visibleTo(shared.id, me)).toBe(true);
    expect(repository.visibleTo(theirPrivate.id, other)).toBe(true);
    expect(repository.visibleTo(theirPrivate.id, me)).toBe(false);
    expect(repository.visibleTo(shared.id, stranger.memberIds[0])).toBe(false);
    expect(repository.visibleTo(randomUUID(), me)).toBe(false);
  });
});

describe("the module's data handlers", () => {
  it("delete the family's tasks, steps and points entries only, with no files to remove", async () => {
    const opened = openDatabase();
    const repository = new SqliteTaskRepository(opened.db);
    const points = new SqlitePointsRepository(opened.db);
    const ours = familyWithMembers(opened, "ours");
    const theirs = familyWithMembers(opened, "theirs");
    for (const family of [ours, theirs]) {
      const task = made(family, { checklist: [{ text: "Toys" }, { text: "Books" }], points: 5 });
      repository.add(task);
      repository.add(made(family, { private: true }));
      const done = approve(
        doneBy(task, family.memberIds[1], later(1)),
        family.memberIds[0],
        later(2),
      ).task;
      repository.update(done);
      points.add(taskApprovedEntry(done, family.memberIds[0], randomUUID(), later(2)));
      points.add(handEntry(family, family.memberIds[1], 3, later(3)));
    }
    const definition = await definitionOn(opened);

    const removed = opened.db.transaction((tx) =>
      definition.deleteData({ tx, familyId: ours.familyId }),
    );

    expect(removed).toEqual({ filesToRemove: [] });
    expect(countsOf(opened, ours.familyId)).toEqual({ tasks: 0, steps: 0 });
    expect(countsOf(opened, theirs.familyId)).toEqual({ tasks: 2, steps: 2 });
    expect(points.totals(ours.familyId)).toEqual(new Map());
    expect(points.totals(theirs.familyId)).toEqual(new Map([[theirs.memberIds[1], 8]]));
  });

  it("delete the family's series after its tasks, and leave another family's", async () => {
    const opened = openDatabase();
    const ours = familyWithMembers(opened, "ours");
    const theirs = familyWithMembers(opened, "theirs");
    for (const family of [ours, theirs]) {
      recurring(opened, family);
      recurring(opened, family, { private: true });
    }
    const definition = await definitionOn(opened);

    opened.db.transaction((tx) => definition.deleteData({ tx, familyId: ours.familyId }));

    expect(seriesCountOf(opened, ours.familyId)).toBe(0);
    expect(countsOf(opened, ours.familyId)).toEqual({ tasks: 0, steps: 0 });
    expect(seriesCountOf(opened, theirs.familyId)).toBe(2);
    expect(countsOf(opened, theirs.familyId)).toEqual({ tasks: 2, steps: 0 });
  });

  it("delete a removed member's private tasks with their steps, and keep their shared ones", async () => {
    const opened = openDatabase();
    const repository = new SqliteTaskRepository(opened.db);
    const family = familyWithMembers(opened, "removed");
    const [leaving, staying] = family.memberIds;
    const ownPrivate = made(family, {
      ownerId: leaving,
      private: true,
      checklist: [{ text: "x" }],
    });
    const ownShared = made(family, { ownerId: leaving, assigneeId: leaving });
    const givenToThem = made(family, { ownerId: staying, assigneeId: leaving });
    const otherPrivate = made(family, { ownerId: staying, private: true });
    for (const task of [ownPrivate, ownShared, givenToThem, otherPrivate]) repository.add(task);
    const points = new SqlitePointsRepository(opened.db);
    points.add(handEntry(family, leaving, 7, later(1)));
    const definition = await definitionOn(opened);

    const removed = opened.db.transaction((tx) =>
      definition.memberRemoved({ tx, familyId: family.familyId, memberId: leaving }),
    );

    // Their points history stays, for a Parent to look back on.
    expect(points.total(family.familyId, leaving)).toBe(7);
    expect(removed).toEqual({ filesToRemove: [] });
    expect(repository.find(family.familyId, ownPrivate.id)).toBeUndefined();
    expect(repository.find(family.familyId, ownShared.id)).toEqual(ownShared);
    expect(repository.find(family.familyId, givenToThem.id)).toEqual(givenToThem);
    expect(repository.find(family.familyId, otherPrivate.id)).toEqual(otherPrivate);
    expect(countsOf(opened, family.familyId)).toEqual({ tasks: 3, steps: 0 });
  });

  it("delete a removed member's private series, and keep their shared ones and others'", async () => {
    const opened = openDatabase();
    const family = familyWithMembers(opened, "series");
    const [leaving, staying] = family.memberIds;
    const seriesRepository = new SqliteSeriesRepository(opened.db);
    const tasksRepository = new SqliteTaskRepository(opened.db);
    const ownPrivate = recurring(opened, family, { ownerId: leaving, private: true });
    const ownShared = recurring(opened, family, { ownerId: leaving });
    const otherPrivate = recurring(opened, family, { ownerId: staying, private: true });
    const definition = await definitionOn(opened);

    opened.db.transaction((tx) =>
      definition.memberRemoved({ tx, familyId: family.familyId, memberId: leaving }),
    );

    expect(seriesRepository.find(family.familyId, ownPrivate.series.id)).toBeUndefined();
    expect(tasksRepository.find(family.familyId, ownPrivate.task.id)).toBeUndefined();
    expect(seriesRepository.find(family.familyId, ownShared.series.id)).toEqual(ownShared.series);
    expect(tasksRepository.find(family.familyId, ownShared.task.id)).toEqual(ownShared.task);
    expect(seriesRepository.find(family.familyId, otherPrivate.series.id)).toEqual(
      otherPrivate.series,
    );
    expect(seriesCountOf(opened, family.familyId)).toBe(2);
  });
});

/** A Parent's change by hand of the member's points, the family's first member making it. */
function handEntry(family: FamilyRows, memberId: string, amount: number, at: Date): PointsEntry {
  return byHandEntry(
    {
      id: randomUUID(),
      familyId: family.familyId,
      memberId,
      amount,
      reason: "Helped out",
      byMemberId: family.memberIds[0],
    },
    at,
  );
}

describe("SqlitePointsRepository", () => {
  it("keeps each entry as it is, and sums a member's total, below 0 too", () => {
    const opened = openDatabase();
    const points = new SqlitePointsRepository(opened.db);
    const tasks = new SqliteTaskRepository(opened.db);
    const family = familyWithMembers(opened, "entries");
    const [parent, child] = family.memberIds;
    const task = made(family, { assigneeId: child, points: 5 });
    tasks.add(task);
    const done = approve(doneBy(task, child, later(1)), parent, later(2)).task;
    tasks.update(done);
    const approved = taskApprovedEntry(done, parent, randomUUID(), later(2));
    const undone = approvalUndoneEntry(done, parent, randomUUID(), later(3));
    const byHand = handEntry(family, child, -12, later(4));
    for (const entry of [approved, undone, byHand]) points.add(entry);

    expect(points.history(family.familyId, child, undefined, 10)).toEqual([
      byHand,
      undone,
      approved,
    ]);
    expect(approved).toMatchObject({ kind: "task-approved", amount: 5, taskTitle: "Tidy up" });
    expect(points.total(family.familyId, child)).toBe(-12);
    expect(points.total(family.familyId, parent)).toBe(0);
    expect(points.totals(family.familyId)).toEqual(new Map([[child, -12]]));
  });

  it("reads no entry of another family", () => {
    const opened = openDatabase();
    const points = new SqlitePointsRepository(opened.db);
    const ours = familyWithMembers(opened, "ours");
    const theirs = familyWithMembers(opened, "theirs");
    points.add(handEntry(theirs, theirs.memberIds[1], 4, later(1)));

    expect(points.total(ours.familyId, theirs.memberIds[1])).toBe(0);
    expect(points.totals(ours.familyId)).toEqual(new Map());
    expect(points.history(ours.familyId, theirs.memberIds[1], undefined, 10)).toEqual([]);
  });

  it("pages a member's history newest first, then by id", () => {
    const opened = openDatabase();
    const points = new SqlitePointsRepository(opened.db);
    const family = familyWithMembers(opened, "pages");
    const [, child] = family.memberIds;
    const first = handEntry(family, child, 1, later(1));
    const tiedA = handEntry(family, child, 2, later(2));
    const tiedB = handEntry(family, child, 3, later(2));
    const newest = handEntry(family, child, 4, later(3));
    for (const entry of [first, tiedA, tiedB, newest]) points.add(entry);
    points.add(handEntry(family, family.memberIds[0], 9, later(4)));
    const [tiedHigh, tiedLow] = tiedA.id > tiedB.id ? [tiedA, tiedB] : [tiedB, tiedA];

    const page = points.history(family.familyId, child, undefined, 2);
    expect(page).toEqual([newest, tiedHigh]);
    expect(
      points.history(family.familyId, child, { createdAt: later(2), id: tiedHigh.id }, 2),
    ).toEqual([tiedLow, first]);
  });

  it("keeps an entry once its task is deleted, with the task's title", () => {
    const opened = openDatabase();
    const points = new SqlitePointsRepository(opened.db);
    const tasks = new SqliteTaskRepository(opened.db);
    const family = familyWithMembers(opened, "outlives");
    const [parent, child] = family.memberIds;
    const task = made(family, { title: "Feed the cat", assigneeId: child, points: 5 });
    tasks.add(task);
    const done = approve(doneBy(task, child, later(1)), parent, later(2)).task;
    tasks.update(done);
    const entry = taskApprovedEntry(done, parent, randomUUID(), later(2));
    points.add(entry);

    tasks.delete(family.familyId, task.id);

    expect(points.history(family.familyId, child, undefined, 10)).toEqual([
      { ...entry, taskId: null },
    ]);
    expect(points.total(family.familyId, child)).toBe(5);
  });

  it("checks an entry's amount, kind and reason", () => {
    const opened = openDatabase();
    const family = familyWithMembers(opened, "checks");
    const [memberId] = family.memberIds;
    const insert = opened.sqlite.prepare(
      "INSERT INTO task_points_entries (id, family_id, member_id, kind, amount, reason, by_member_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1)",
    );
    const row = (kind: string, amount: number, reason: string | null): unknown[] => [
      randomUUID(),
      family.familyId,
      memberId,
      kind,
      amount,
      reason,
      memberId,
    ];

    expect(() => insert.run(...row("by-hand", 0, "Why"))).toThrow(/CHECK constraint failed/);
    expect(() => insert.run(...row("bought", 5, null))).toThrow(/CHECK constraint failed/);
    expect(() => insert.run(...row("by-hand", 5, null))).toThrow(/CHECK constraint failed/);
    expect(() => insert.run(...row("task-approved", 5, "Why"))).toThrow(/CHECK constraint failed/);
    insert.run(...row("by-hand", -5, "Why"));
  });
});
