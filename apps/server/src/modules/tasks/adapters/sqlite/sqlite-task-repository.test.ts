import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, onTestFinished } from "vitest";
import type { Database } from "../../../../platform/database/open.ts";
import type { ModuleDefinition } from "../../../../platform/modules/index.ts";
import { FakeClock } from "../../../../test-support/fake-clock.ts";
import { migratedDatabase, temporaryFileStorage } from "../../../../test-support/test-app.ts";
import { unusedMedia } from "../../../../test-support/unused-media.ts";
import {
  approvalUndoneEntry,
  byHandEntry,
  taskApprovedEntry,
  type PointsEntry,
} from "../../domain/points.ts";
import {
  buyReward,
  givePurchase,
  rewardBoughtEntry,
  rewardRefundedEntry,
  turnDownPurchase,
  type Buyer,
  type Purchase,
} from "../../domain/reward-purchase.ts";
import { newComment, type TaskComment } from "../../domain/comment.ts";
import { changeReward, newReward, type Reward } from "../../domain/reward.ts";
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
import { SqliteCommentRepository } from "./sqlite-comment-repository.ts";
import { SqlitePointsRepository } from "./sqlite-points-repository.ts";
import { SqliteRewardRepository } from "./sqlite-reward-repository.ts";
import { SqliteSeriesRepository } from "./sqlite-series-repository.ts";
import { SqliteTaskRepository } from "./sqlite-task-repository.ts";
import { UploadClaims } from "../../../../platform/storage/uploads/module-uploads.ts";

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

/** What the module asked the notifications port to take back, as a definition built on it records it. */
interface Withdrawn {
  readonly itemId: string;
  readonly memberIds?: readonly string[];
}

function definitionOn(
  opened: Database,
  options: { readonly parentIds?: readonly string[]; readonly withdrawn?: Withdrawn[] } = {},
): Promise<ModuleDefinition> {
  const parents = (options.parentIds ?? []).map((memberId) => ({
    memberId,
    displayName: "Parent",
    role: "parent" as const,
    disabled: false,
    birthday: null,
    joinedAt: new Date(0),
  }));
  return temporaryFileStorage(opened).then((storage) => {
    onTestFinished(() => storage.close());
    return tasksModule({
      database: opened,
      clock: new FakeClock(),
      liveEvents: { publish: () => undefined },
      files: storage.files,
      uploads: new UploadClaims(new FakeClock()),
      media: unusedMedia,
      notifications: {
        notify: async () => undefined,
        withdraw: ({ itemId, memberIds }) => {
          options.withdrawn?.push({ itemId, ...(memberIds === undefined ? {} : { memberIds }) });
        },
        markRead: () => undefined,
      },
      reminders: { replaceForItem: () => undefined, removeForItem: () => undefined },
      timeZones: { family: () => "UTC", ofMember: () => "UTC" },
      instanceOrigin: "http://localhost:3000",
      members: {
        find: () => undefined,
        list: () => parents,
        parents: () => parents,
        permissionFor: () => "none",
      },
    });
  });
}

describe("the tasks migration", () => {
  it("makes its tables on an empty database, each index led by family_id", () => {
    const { sqlite } = openDatabase();
    for (const table of [
      "tasks",
      "task_checklist_steps",
      "task_series",
      "task_points_entries",
      "task_rewards",
      "task_reward_purchases",
      "task_comments",
    ]) {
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

  it("delete the family's rewards, purchases and their entries, after the entries naming them", async () => {
    const opened = openDatabase();
    const rewards = new SqliteRewardRepository(opened.db);
    const points = new SqlitePointsRepository(opened.db);
    const ours = familyWithMembers(opened, "ours");
    const theirs = familyWithMembers(opened, "theirs");
    for (const family of [ours, theirs]) {
      const kept = rewardOf(family);
      rewards.addReward(kept);
      points.add(handEntry(family, family.memberIds[1], 30, later(1)));
      const purchase = buyReward(kept, childOf(family), 30, randomUUID(), later(2));
      rewards.addPurchase(purchase);
      points.add(rewardBoughtEntry(purchase, randomUUID()));
      const turnedDown = turnDownPurchase(purchase, family.memberIds[0], later(3));
      rewards.decidePurchase(family.familyId, purchase.id, "turned-down", {
        by: family.memberIds[0],
        at: later(3),
      });
      points.add(rewardRefundedEntry(turnedDown, family.memberIds[0], randomUUID(), later(3)));
    }
    const definition = await definitionOn(opened);

    opened.db.transaction((tx) => definition.deleteData({ tx, familyId: ours.familyId }));

    expect(rewards.listRewards(ours.familyId, false)).toEqual([]);
    expect(rewards.listPurchases(ours.familyId, {})).toEqual([]);
    expect(points.totals(ours.familyId)).toEqual(new Map());
    expect(rewards.listRewards(theirs.familyId, false)).toHaveLength(1);
    expect(rewards.listPurchases(theirs.familyId, {})).toHaveLength(1);
    expect(points.totals(theirs.familyId)).toEqual(new Map([[theirs.memberIds[1], 30]]));
  });

  it("keep a removed member's purchases, and take back the Parents' notifications of the waiting ones", async () => {
    const opened = openDatabase();
    const rewards = new SqliteRewardRepository(opened.db);
    const family = familyWithMembers(opened, "buyers");
    const [parent, leaving] = family.memberIds;
    const reward = rewardOf(family);
    rewards.addReward(reward);
    const waiting = buyReward(reward, childOf(family), 100, randomUUID(), later(1));
    const given = givePurchase(
      buyReward(reward, childOf(family), 100, randomUUID(), later(2)),
      parent,
      later(3),
    );
    for (const purchase of [waiting, given]) rewards.addPurchase(purchase);
    const withdrawn: Withdrawn[] = [];
    const definition = await definitionOn(opened, { parentIds: [parent], withdrawn });

    opened.db.transaction((tx) =>
      definition.memberRemoved({ tx, familyId: family.familyId, memberId: leaving }),
    );

    expect(withdrawn).toEqual([{ itemId: waiting.id, memberIds: [parent] }]);
    expect(rewards.findPurchase(family.familyId, waiting.id)).toEqual(waiting);
    expect(rewards.findPurchase(family.familyId, given.id)).toEqual(given);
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

/** The family's reward costing `cost`, made by its first member. */
function rewardOf(family: FamilyRows, name = "Ice cream", cost = 20): Reward {
  return newReward(
    { name, cost },
    { id: randomUUID(), familyId: family.familyId, createdBy: family.memberIds[0] },
    madeAt,
  );
}

/** The family's second member, buying as a Child. */
function childOf(family: FamilyRows): Buyer {
  return { memberId: family.memberIds[1], role: "child" };
}

function purchaseIdsOf(purchases: readonly Purchase[]): string[] {
  return purchases.map((purchase) => purchase.id);
}

describe("SqliteRewardRepository", () => {
  it("keeps a reward as it is, saves each change, and lists the family's by name", () => {
    const opened = openDatabase();
    const rewards = new SqliteRewardRepository(opened.db);
    const family = familyWithMembers(opened, "rewards");
    const other = familyWithMembers(opened, "others");
    const iceCream = rewardOf(family, "ice cream");
    const cinema = rewardOf(family, "Cinema", 100);
    const late = rewardOf(family, "Late bedtime", 50);
    for (const reward of [iceCream, cinema, late, rewardOf(other)]) rewards.addReward(reward);
    const off = changeReward(late, { active: false, description: "Until nine" });
    rewards.saveReward(off);

    expect(rewards.findReward(family.familyId, late.id)).toEqual(off);
    expect(rewards.findReward(other.familyId, late.id)).toBeUndefined();
    expect(rewards.listRewards(family.familyId, false)).toEqual([cinema, iceCream, off]);
    expect(rewards.listRewards(family.familyId, true)).toEqual([cinema, iceCream]);
  });

  it("deletes a reward and keeps its purchases, with no reward id and their name and cost", () => {
    const opened = openDatabase();
    const rewards = new SqliteRewardRepository(opened.db);
    const family = familyWithMembers(opened, "deleted");
    const reward = rewardOf(family);
    rewards.addReward(reward);
    const purchase = buyReward(reward, childOf(family), 50, randomUUID(), later(1));
    rewards.addPurchase(purchase);

    expect(rewards.deleteReward(family.familyId, reward.id)).toBe(true);
    expect(rewards.deleteReward(family.familyId, reward.id)).toBe(false);

    expect(rewards.findReward(family.familyId, reward.id)).toBeUndefined();
    expect(rewards.findPurchase(family.familyId, purchase.id)).toEqual({
      ...purchase,
      rewardId: null,
    });
  });

  it("decides a purchase only while it waits, and only in its family", () => {
    const opened = openDatabase();
    const rewards = new SqliteRewardRepository(opened.db);
    const family = familyWithMembers(opened, "decide");
    const other = familyWithMembers(opened, "elsewhere");
    const [parent] = family.memberIds;
    const reward = rewardOf(family);
    rewards.addReward(reward);
    const purchase = buyReward(reward, childOf(family), 50, randomUUID(), later(1));
    rewards.addPurchase(purchase);
    const decision = { by: parent, at: later(2) };

    expect(rewards.decidePurchase(other.familyId, purchase.id, "given", decision)).toBe(false);
    expect(rewards.decidePurchase(family.familyId, purchase.id, "given", decision)).toBe(true);
    expect(
      rewards.decidePurchase(family.familyId, purchase.id, "turned-down", {
        by: parent,
        at: later(3),
      }),
    ).toBe(false);
    expect(rewards.findPurchase(family.familyId, purchase.id)).toEqual(
      givePurchase(purchase, parent, later(2)),
    );
  });

  it("lists purchases newest first, by member and status, leaving out a removed member's waiting ones", () => {
    const opened = openDatabase();
    const rewards = new SqliteRewardRepository(opened.db);
    const family = familyWithMembers(opened, "lists");
    const [parent, child] = family.memberIds;
    const reward = rewardOf(family);
    rewards.addReward(reward);
    const childsWaiting = buyReward(reward, childOf(family), 50, randomUUID(), later(1));
    const childsGiven = givePurchase(
      buyReward(reward, childOf(family), 50, randomUUID(), later(2)),
      parent,
      later(3),
    );
    const parents = buyReward(
      reward,
      { memberId: parent, role: "parent" },
      50,
      randomUUID(),
      later(4),
    );
    for (const purchase of [childsWaiting, childsGiven, parents]) rewards.addPurchase(purchase);

    expect(purchaseIdsOf(rewards.listPurchases(family.familyId, {}))).toEqual(
      purchaseIdsOf([parents, childsGiven, childsWaiting]),
    );
    expect(rewards.listPurchases(family.familyId, { memberId: child })).toEqual([
      childsGiven,
      childsWaiting,
    ]);
    expect(rewards.listPurchases(family.familyId, { status: "waiting" })).toEqual([childsWaiting]);
    expect(rewards.listPurchases(randomUUID(), {})).toEqual([]);

    opened.sqlite.prepare("UPDATE members SET removed_at = 1 WHERE id = ?").run(child);

    expect(rewards.listPurchases(family.familyId, { status: "waiting" })).toEqual([]);
    expect(rewards.listPurchases(family.familyId, { memberId: child })).toEqual([childsGiven]);
    // It is still found by id, so a Parent may still decide it.
    expect(rewards.findPurchase(family.familyId, childsWaiting.id)).toEqual(childsWaiting);
  });

  it("reads a reward entry's purchase and reward name into the history", () => {
    const opened = openDatabase();
    const rewards = new SqliteRewardRepository(opened.db);
    const points = new SqlitePointsRepository(opened.db);
    const family = familyWithMembers(opened, "history");
    const [parent, child] = family.memberIds;
    const reward = rewardOf(family, "Cinema", 30);
    rewards.addReward(reward);
    const purchase = buyReward(reward, childOf(family), 30, randomUUID(), later(1));
    rewards.addPurchase(purchase);
    const bought = rewardBoughtEntry(purchase, randomUUID());
    points.add(bought);
    const refunded = rewardRefundedEntry(
      turnDownPurchase(purchase, parent, later(2)),
      parent,
      randomUUID(),
      later(2),
    );
    points.add(refunded);
    rewards.deleteReward(family.familyId, reward.id);

    expect(points.history(family.familyId, child, undefined, 10)).toEqual([refunded, bought]);
    expect(bought).toMatchObject({ purchaseId: purchase.id, rewardName: "Cinema", amount: -30 });
    expect(points.total(family.familyId, child)).toBe(0);
  });

  it("checks a reward's cost, and a purchase's status and decision", () => {
    const opened = openDatabase();
    const family = familyWithMembers(opened, "checks");
    const [memberId] = family.memberIds;
    const insertReward = opened.sqlite.prepare(
      "INSERT INTO task_rewards (id, family_id, name, description, cost, active, created_by, created_at) VALUES (?, ?, 'Treat', '', ?, 1, ?, 1)",
    );
    expect(() => insertReward.run(randomUUID(), family.familyId, 0, memberId)).toThrow(
      /CHECK constraint failed/,
    );
    expect(() => insertReward.run(randomUUID(), family.familyId, 10_001, memberId)).toThrow(
      /CHECK constraint failed/,
    );
    const insertPurchase = opened.sqlite.prepare(
      "INSERT INTO task_reward_purchases (id, family_id, reward_name, points, member_id, status, bought_at, decided_by, decided_at) VALUES (?, ?, 'Treat', 5, ?, ?, 1, ?, ?)",
    );
    const row = (status: string, decidedBy: string | null, decidedAt: number | null): unknown[] => [
      randomUUID(),
      family.familyId,
      memberId,
      status,
      decidedBy,
      decidedAt,
    ];

    expect(() => insertPurchase.run(...row("bought", null, null))).toThrow(
      /CHECK constraint failed/,
    );
    expect(() => insertPurchase.run(...row("given", null, null))).toThrow(
      /CHECK constraint failed/,
    );
    expect(() => insertPurchase.run(...row("given", memberId, null))).toThrow(
      /CHECK constraint failed/,
    );
    expect(() => insertPurchase.run(...row("waiting", memberId, 2))).toThrow(
      /CHECK constraint failed/,
    );
    insertPurchase.run(...row("waiting", null, null));
    insertPurchase.run(...row("turned-down", memberId, 2));
  });
});

/** A comment on the task by `authorId`, its owner unless given. */
function commentOn(
  task: Task,
  body: string,
  at: Date,
  authorId: string = task.ownerId,
): TaskComment {
  return newComment(
    { id: randomUUID(), familyId: task.familyId, taskId: task.id, authorId },
    body,
    at,
  );
}

function commentCountOf({ sqlite }: Database, familyId: string): number {
  return (
    sqlite
      .prepare<[string], { n: number }>(
        "SELECT count(*) AS n FROM task_comments WHERE family_id = ?",
      )
      .get(familyId)?.n ?? 0
  );
}

describe("SqliteCommentRepository", () => {
  it("keeps a comment as it is, and lists a task's oldest first, then by id", () => {
    const opened = openDatabase();
    const tasks = new SqliteTaskRepository(opened.db);
    const comments = new SqliteCommentRepository(opened.db);
    const family = familyWithMembers(opened, "comments");
    const task = made(family);
    const other = made(family);
    for (const each of [task, other]) tasks.add(each);
    const second = commentOn(task, "Second", later(2), family.memberIds[1]);
    const first = commentOn(task, "First", later(1));
    const sameTime = [commentOn(task, "Same a", later(3)), commentOn(task, "Same b", later(3))];
    for (const each of [second, first, ...sameTime, commentOn(other, "Elsewhere", later(1))]) {
      comments.addComment(each);
    }

    expect(comments.findComment(family.familyId, first.id)).toEqual(first);
    expect(comments.listComments(family.familyId, task.id)).toEqual([
      first,
      second,
      ...sameTime.toSorted((a, b) => a.id.localeCompare(b.id)),
    ]);
    expect(comments.commentIdsOf(family.familyId, task.id).toSorted()).toEqual(
      [first.id, second.id, ...sameTime.map((each) => each.id)].toSorted(),
    );
  });

  it("deletes a comment once, and finds or deletes none of another family", () => {
    const opened = openDatabase();
    const tasks = new SqliteTaskRepository(opened.db);
    const comments = new SqliteCommentRepository(opened.db);
    const family = familyWithMembers(opened, "ours");
    const theirs = familyWithMembers(opened, "theirs");
    const task = made(family);
    tasks.add(task);
    const comment = commentOn(task, "Hello", later(1));
    comments.addComment(comment);

    expect(comments.findComment(theirs.familyId, comment.id)).toBeUndefined();
    expect(comments.listComments(theirs.familyId, task.id)).toEqual([]);
    expect(comments.deleteComment(theirs.familyId, comment.id)).toBe(false);
    expect(comments.deleteComment(family.familyId, comment.id)).toBe(true);
    expect(comments.deleteComment(family.familyId, comment.id)).toBe(false);
    expect(comments.listComments(family.familyId, task.id)).toEqual([]);
  });

  it("go with their task, by the foreign key's cascade", () => {
    const opened = openDatabase();
    const tasks = new SqliteTaskRepository(opened.db);
    const comments = new SqliteCommentRepository(opened.db);
    const family = familyWithMembers(opened, "cascade");
    const gone = made(family);
    const kept = made(family);
    for (const each of [gone, kept]) tasks.add(each);
    comments.addComment(commentOn(gone, "Goes", later(1)));
    const stays = commentOn(kept, "Stays", later(1));
    comments.addComment(stays);

    tasks.delete(family.familyId, gone.id);

    expect(comments.listComments(family.familyId, gone.id)).toEqual([]);
    expect(comments.listComments(family.familyId, kept.id)).toEqual([stays]);
    expect(commentCountOf(opened, family.familyId)).toBe(1);
  });

  it("tells which ids are the family's members, a removed one too", () => {
    const opened = openDatabase();
    const comments = new SqliteCommentRepository(opened.db);
    const family = familyWithMembers(opened, "members");
    const theirs = familyWithMembers(opened, "strangers");
    const [staying, removed] = family.memberIds;
    opened.sqlite.prepare("UPDATE members SET removed_at = 1 WHERE id = ?").run(removed);
    const unknown = randomUUID();

    expect(
      comments.familyMembersOf(family.familyId, [staying, removed, theirs.memberIds[0], unknown]),
    ).toEqual(new Set([staying, removed]));
    expect(comments.familyMembersOf(family.familyId, [])).toEqual(new Set());
  });

  it("finds a comment's task only for a member of its family", () => {
    const opened = openDatabase();
    const tasks = new SqliteTaskRepository(opened.db);
    const comments = new SqliteCommentRepository(opened.db);
    const family = familyWithMembers(opened, "ours");
    const theirs = familyWithMembers(opened, "theirs");
    const task = made(family);
    tasks.add(task);
    const comment = commentOn(task, "Hello", later(1));
    comments.addComment(comment);

    expect(comments.taskOf(comment.id, family.memberIds[1])).toBe(task.id);
    expect(comments.taskOf(comment.id, theirs.memberIds[0])).toBeUndefined();
    expect(comments.taskOf(randomUUID(), family.memberIds[1])).toBeUndefined();
  });
});

describe("the module's data handlers and comments", () => {
  it("delete every comment of the family, and leave another family's", async () => {
    const opened = openDatabase();
    const tasks = new SqliteTaskRepository(opened.db);
    const comments = new SqliteCommentRepository(opened.db);
    const ours = familyWithMembers(opened, "ours");
    const theirs = familyWithMembers(opened, "theirs");
    for (const family of [ours, theirs]) {
      const task = made(family);
      tasks.add(task);
      comments.addComment(commentOn(task, "One", later(1)));
      comments.addComment(commentOn(task, "Two", later(2), family.memberIds[1]));
    }
    const definition = await definitionOn(opened);

    opened.db.transaction((tx) => definition.deleteData({ tx, familyId: ours.familyId }));

    expect(commentCountOf(opened, ours.familyId)).toBe(0);
    expect(commentCountOf(opened, theirs.familyId)).toBe(2);
  });

  it("keep a removed member's comments on shared tasks, and drop those on their private tasks", async () => {
    const opened = openDatabase();
    const tasks = new SqliteTaskRepository(opened.db);
    const comments = new SqliteCommentRepository(opened.db);
    const family = familyWithMembers(opened, "removal");
    const [leaving, staying] = family.memberIds;
    const shared = made(family, { ownerId: staying });
    const ownPrivate = made(family, { ownerId: leaving, private: true });
    for (const task of [shared, ownPrivate]) tasks.add(task);
    const onShared = commentOn(shared, "Mine", later(1), leaving);
    const answer = commentOn(shared, "Theirs", later(2), staying);
    for (const comment of [onShared, answer, commentOn(ownPrivate, "Note", later(1), leaving)]) {
      comments.addComment(comment);
    }
    const withdrawn: Withdrawn[] = [];
    const definition = await definitionOn(opened, { withdrawn });

    opened.db.transaction((tx) =>
      definition.memberRemoved({ tx, familyId: family.familyId, memberId: leaving }),
    );

    expect(comments.listComments(family.familyId, shared.id)).toEqual([onShared, answer]);
    expect(comments.listComments(family.familyId, ownPrivate.id)).toEqual([]);
    expect(commentCountOf(opened, family.familyId)).toBe(2);
    expect(withdrawn).toEqual([]);
  });
});
