import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, onTestFinished } from "vitest";
import type { Database } from "../../../../platform/database/open.ts";
import type { ModuleDefinition } from "../../../../platform/modules/index.ts";
import { FakeClock } from "../../../../test-support/fake-clock.ts";
import { migratedDatabase, temporaryFileStorage } from "../../../../test-support/test-app.ts";
import { newSeries, type Series } from "../../domain/series.ts";
import {
  inSeries,
  markDone,
  newTask,
  tickStep,
  type NewTaskDetails,
  type Task,
} from "../../domain/task.ts";
import { tasksModule } from "../../index.ts";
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
      members: { find: () => undefined, list: () => [], permissionFor: () => "none" },
    });
  });
}

describe("the tasks migration", () => {
  it("makes its tables on an empty database, each index led by family_id", () => {
    const { sqlite } = openDatabase();
    for (const table of ["tasks", "task_checklist_steps", "task_series"]) {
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
    const done = markDone(ticked, family.memberIds[1], later(2)).task;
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
    const done = markDone(made(family, { assigneeId: me }), me, later(1)).task;
    for (const task of [shared, mine, myPrivate, theirPrivate, done]) repository.add(task);

    expect(idsOf(repository.openTasks(family.familyId, me))).toEqual(
      idsOf([shared, mine, myPrivate]),
    );
    expect(idsOf(repository.openTasks(family.familyId, me, { assigneeId: me }))).toEqual(
      idsOf([mine, myPrivate]),
    );
    expect(idsOf(repository.openTasks(family.familyId, other))).toEqual(
      idsOf([shared, mine, theirPrivate]),
    );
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
      const task = markDone(made(family, details), me, later(minutes)).task;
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
  it("delete the family's tasks and steps only, with no files to remove", async () => {
    const opened = openDatabase();
    const repository = new SqliteTaskRepository(opened.db);
    const ours = familyWithMembers(opened, "ours");
    const theirs = familyWithMembers(opened, "theirs");
    for (const family of [ours, theirs]) {
      repository.add(made(family, { checklist: [{ text: "Toys" }, { text: "Books" }] }));
      repository.add(made(family, { private: true }));
    }
    const definition = await definitionOn(opened);

    const removed = opened.db.transaction((tx) =>
      definition.deleteData({ tx, familyId: ours.familyId }),
    );

    expect(removed).toEqual({ filesToRemove: [] });
    expect(countsOf(opened, ours.familyId)).toEqual({ tasks: 0, steps: 0 });
    expect(countsOf(opened, theirs.familyId)).toEqual({ tasks: 2, steps: 2 });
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
    const definition = await definitionOn(opened);

    const removed = opened.db.transaction((tx) =>
      definition.memberRemoved({ tx, familyId: family.familyId, memberId: leaving }),
    );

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
