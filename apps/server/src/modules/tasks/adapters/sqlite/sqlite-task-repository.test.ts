import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, onTestFinished } from "vitest";
import type { Database } from "../../../../platform/database/open.ts";
import type { ModuleDefinition } from "../../../../platform/modules/index.ts";
import { FakeClock } from "../../../../test-support/fake-clock.ts";
import {
  migratedDatabase,
  silentLogger,
  temporaryFileStorage,
} from "../../../../test-support/test-app.ts";
import { unusedDiskSpace } from "../../../../test-support/unused-disk-space.ts";
import { noMadeThrough, nothingMadeThrough } from "../../../../test-support/no-made-through.ts";
import { unusedOutgoingFetch, unusedSeals } from "../../../../test-support/unused-outgoing.ts";
import { unusedEmail } from "../../../../test-support/unused-email.ts";
import { unusedAppPush } from "../../../../test-support/unused-app-push.ts";
import { unusedAppSessions } from "../../../../test-support/unused-app-sessions.ts";
import { unusedFamilyPosts } from "../../../../test-support/unused-family-posts.ts";
import { unusedLinks } from "../../../../test-support/unused-links.ts";
import { unusedMapsFolder } from "../../../../test-support/unused-maps-folder.ts";
import { unusedMedia } from "../../../../test-support/unused-media.ts";
import { newComment, type TaskComment } from "../../domain/comment.ts";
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
import { approvalUndoneEntry, taskApprovedEntry } from "../../domain/task-points.ts";
import { tasksModule } from "../../index.ts";
import { SqliteCommentRepository } from "./sqlite-comment-repository.ts";
import { SqliteSeriesRepository } from "./sqlite-series-repository.ts";
import { SqliteTaskPoints } from "./sqlite-task-points.ts";
import { SqliteTaskRepository } from "./sqlite-task-repository.ts";
import { Transactions } from "../../../../platform/database/transactions.ts";
import { unusedWebhookPorts } from "../../../../test-support/unused-webhook-ports.ts";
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
  return markDone(task, { memberId, role: "child" }, "child", true, at).task;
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

/** The family's points entries, oldest first: the task each names and its amount. */
function entriesOf(
  { sqlite }: Database,
  familyId: string,
): { task_id: string | null; amount: number }[] {
  return sqlite
    .prepare<[string], { task_id: string | null; amount: number }>(
      "SELECT task_id, amount FROM task_points_entries WHERE family_id = ? ORDER BY created_at",
    )
    .all(familyId);
}

/** A daily series owned by `ownerId`, stored, and its first copy, stored too. */
function recurring(
  opened: Database,
  family: FamilyRows,
  details: Partial<NewTaskDetails> & { readonly ownerId?: string } = {},
): { series: Series; task: Task } {
  const task = made(family, { dueDate: "2026-03-01", ...details });
  const series = newSeries(
    { id: randomUUID(), familyId: family.familyId, ownerId: memberOwning(task) },
    { unit: "day", interval: 1, ends: { kind: "never" } },
    task.dueDate,
    madeAt,
  );
  new SqliteSeriesRepository(opened.db).add(series);
  const copy = inSeries(task, series);
  new SqliteTaskRepository(opened.db, nothingMadeThrough).add(copy);
  return { series, task: copy };
}

/** What the module asked the notifications port to take back, as a definition built on it records it. */
interface Withdrawn {
  readonly itemId: string;
  readonly memberIds?: readonly string[];
}

function definitionOn(
  opened: Database,
  options: { readonly withdrawn?: Withdrawn[] } = {},
): Promise<ModuleDefinition> {
  return temporaryFileStorage(opened).then((storage) => {
    onTestFinished(() => storage.close());
    return tasksModule({
      database: opened,
      transactions: new Transactions(opened.sqlite),
      clock: new FakeClock(),
      liveEvents: { publish: () => undefined },
      files: storage.files,
      uploads: new UploadClaims(new FakeClock()),
      media: unusedMedia,
      email: unusedEmail,
      notifications: {
        notify: async () => undefined,
        withdraw: ({ itemId, memberIds }) => {
          options.withdrawn?.push({ itemId, ...(memberIds === undefined ? {} : { memberIds }) });
        },
        markRead: () => undefined,
      },
      reminders: { replaceForItem: () => undefined, removeForItem: () => undefined },
      connections: { thatMayKnowWhoIsHome: () => [] },
      ...unusedWebhookPorts,
      timeZones: { family: () => "UTC", ofMember: () => "UTC" },
      audit: { record: () => undefined },
      instanceOrigin: "http://localhost:3000",
      mapsFolder: unusedMapsFolder,
      diskSpace: unusedDiskSpace,
      outgoingFetch: unusedOutgoingFetch,
      seals: unusedSeals,
      madeThrough: noMadeThrough,
      release: "0.0.0-test",
      logger: silentLogger,
      modules: { isOn: () => true },
      links: unusedLinks,
      familyPosts: unusedFamilyPosts,
      appPush: unusedAppPush,
      appSessions: unusedAppSessions,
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
    const repository = new SqliteTaskRepository(opened.db, nothingMadeThrough);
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
    const repository = new SqliteTaskRepository(opened.db, nothingMadeThrough);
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
    const repository = new SqliteTaskRepository(opened.db, nothingMadeThrough);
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
    const repository = new SqliteTaskRepository(opened.db, nothingMadeThrough);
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
    const repository = new SqliteTaskRepository(opened.db, nothingMadeThrough);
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
  it("delete the family's tasks and steps only, keeping rewards' points entries, with no files to remove", async () => {
    const opened = openDatabase();
    const repository = new SqliteTaskRepository(opened.db, nothingMadeThrough);
    const points = new SqliteTaskPoints(opened.db);
    const ours = familyWithMembers(opened, "ours");
    const theirs = familyWithMembers(opened, "theirs");
    const taskIds = new Map<string, string>();
    for (const family of [ours, theirs]) {
      const task = made(family, { checklist: [{ text: "Toys" }, { text: "Books" }], points: 5 });
      taskIds.set(family.familyId, task.id);
      repository.add(task);
      repository.add(made(family, { private: true }));
      const done = approve(
        doneBy(task, family.memberIds[1], later(1)),
        family.memberIds[0],
        later(2),
      ).task;
      repository.update(done);
      points.add(taskApprovedEntry(done, 5, family.memberIds[0], randomUUID(), later(2)));
    }
    const definition = await definitionOn(opened);

    const removed = opened.db.transaction((tx) =>
      definition.deleteData({ tx, familyId: ours.familyId }),
    );

    expect(removed).toEqual({ filesToRemove: [] });
    expect(countsOf(opened, ours.familyId)).toEqual({ tasks: 0, steps: 0 });
    expect(countsOf(opened, theirs.familyId)).toEqual({ tasks: 2, steps: 2 });
    // The points history is rewards': the entry stays, no longer naming its task.
    expect(entriesOf(opened, ours.familyId)).toEqual([{ task_id: null, amount: 5 }]);
    expect(points.addedFor(theirs.familyId, taskIds.get(theirs.familyId) ?? "")).toBe(5);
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

  it("keep a connection's task, owned by no member, and hold every task to one owner", () => {
    const opened = openDatabase();
    const repository = new SqliteTaskRepository(opened.db, nothingMadeThrough);
    const family = familyWithMembers(opened, "connected");
    const [admin] = family.memberIds;
    const connectionId = randomUUID();
    opened.sqlite
      .prepare(
        "INSERT INTO connections (id, family_id, kind, name, made_by, created_at) VALUES (?, ?, 'integration-session', 'Home Assistant', ?, 0)",
      )
      .run(connectionId, family.familyId, admin);
    const task = newTask(
      {
        id: randomUUID(),
        familyId: family.familyId,
        ownerId: null,
        ownerConnectionId: connectionId,
        stepId: randomUUID,
      },
      { title: "Empty the washing machine" },
      madeAt,
    );
    repository.add(task);

    expect(repository.find(family.familyId, task.id)).toEqual(task);
    expect(repository.visibleTo(task.id, admin)).toBe(true);
    const twoOwners = opened.sqlite.prepare("UPDATE tasks SET owner_id = ? WHERE id = ?");
    expect(() => twoOwners.run(admin, task.id)).toThrow(/tasks_owner_check/);
    const hidden = opened.sqlite.prepare("UPDATE tasks SET private = 1 WHERE id = ?");
    expect(() => hidden.run(task.id)).toThrow(/tasks_owner_check/);
  });

  it("delete a removed member's private tasks with their steps, and keep their shared ones", async () => {
    const opened = openDatabase();
    const repository = new SqliteTaskRepository(opened.db, nothingMadeThrough);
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
    const tasksRepository = new SqliteTaskRepository(opened.db, nothingMadeThrough);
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

describe("SqliteTaskPoints", () => {
  it("adds a task's entries, and sums what the task added that no undo took back", () => {
    const opened = openDatabase();
    const points = new SqliteTaskPoints(opened.db);
    const tasks = new SqliteTaskRepository(opened.db, nothingMadeThrough);
    const family = familyWithMembers(opened, "entries");
    const other = familyWithMembers(opened, "other");
    const [parent, child] = family.memberIds;
    const task = made(family, { assigneeId: child, points: 5 });
    const untouched = made(family, { assigneeId: child, points: 3 });
    for (const each of [task, untouched]) tasks.add(each);
    const done = approve(doneBy(task, child, later(1)), parent, later(2)).task;
    tasks.update(done);

    expect(points.addedFor(family.familyId, task.id)).toBe(0);
    points.add(taskApprovedEntry(done, 5, parent, randomUUID(), later(2)));
    expect(points.addedFor(family.familyId, task.id)).toBe(5);
    expect(points.addedFor(family.familyId, untouched.id)).toBe(0);
    expect(points.addedFor(other.familyId, task.id)).toBe(0);
    points.add(approvalUndoneEntry(done, 5, parent, randomUUID(), later(3)));
    expect(points.addedFor(family.familyId, task.id)).toBe(0);
    expect(entriesOf(opened, family.familyId)).toEqual([
      { task_id: task.id, amount: 5 },
      { task_id: task.id, amount: -5 },
    ]);
  });
});

function memberOwning(task: Task): string {
  if (task.ownerId === null) throw new Error("A connection owns the task");
  return task.ownerId;
}

/** A comment on the task by `authorId`, its owner unless given. */
function commentOn(
  task: Task,
  body: string,
  at: Date,
  authorId: string = memberOwning(task),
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
    const tasks = new SqliteTaskRepository(opened.db, nothingMadeThrough);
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
    const tasks = new SqliteTaskRepository(opened.db, nothingMadeThrough);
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
    const tasks = new SqliteTaskRepository(opened.db, nothingMadeThrough);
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
    const tasks = new SqliteTaskRepository(opened.db, nothingMadeThrough);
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
    const tasks = new SqliteTaskRepository(opened.db, nothingMadeThrough);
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
    const tasks = new SqliteTaskRepository(opened.db, nothingMadeThrough);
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
