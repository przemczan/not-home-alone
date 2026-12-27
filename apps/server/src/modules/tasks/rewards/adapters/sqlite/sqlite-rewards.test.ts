import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, onTestFinished } from "vitest";
import type { Database } from "../../../../../platform/database/open.ts";
import type { ModuleDefinition } from "../../../../../platform/modules/index.ts";
import { UploadClaims } from "../../../../../platform/storage/uploads/module-uploads.ts";
import { FakeClock } from "../../../../../test-support/fake-clock.ts";
import {
  migratedDatabase,
  silentLogger,
  temporaryFileStorage,
} from "../../../../../test-support/test-app.ts";
import { unusedDiskSpace } from "../../../../../test-support/unused-disk-space.ts";
import { noMadeThrough, nothingMadeThrough } from "../../../../../test-support/no-made-through.ts";
import { unusedOutgoingFetch, unusedSeals } from "../../../../../test-support/unused-outgoing.ts";
import { unusedEmail } from "../../../../../test-support/unused-email.ts";
import { unusedAppPush } from "../../../../../test-support/unused-app-push.ts";
import { unusedAppSessions } from "../../../../../test-support/unused-app-sessions.ts";
import { unusedFamilyPosts } from "../../../../../test-support/unused-family-posts.ts";
import { unusedLinks } from "../../../../../test-support/unused-links.ts";
import { unusedMapsFolder } from "../../../../../test-support/unused-maps-folder.ts";
import { unusedMedia } from "../../../../../test-support/unused-media.ts";
import { SqliteTaskPoints } from "../../../adapters/sqlite/sqlite-task-points.ts";
import { SqliteTaskRepository } from "../../../adapters/sqlite/sqlite-task-repository.ts";
import { approvalUndoneEntry, taskApprovedEntry } from "../../../domain/task-points.ts";
import {
  approve,
  markDone,
  newTask,
  type NewTaskDetails,
  type Task,
} from "../../../domain/task.ts";
import { byHandEntry, type PointsEntry } from "../../domain/points.ts";
import {
  buyReward,
  givePurchase,
  rewardBoughtEntry,
  rewardRefundedEntry,
  turnDownPurchase,
  type Buyer,
  type Purchase,
} from "../../domain/reward-purchase.ts";
import { changeReward, newReward, type Reward } from "../../domain/reward.ts";
import { rewardsModule } from "../../index.ts";
import { SqlitePointsRepository } from "./sqlite-points-repository.ts";
import { Transactions } from "../../../../../platform/database/transactions.ts";
import { unusedWebhookPorts } from "../../../../../test-support/unused-webhook-ports.ts";
import { SqliteRewardRepository } from "./sqlite-reward-repository.ts";

// Rewards' tables are tasks' (`task_*`), so the tasks migration makes them; these test rewards'
// adapters and data handlers on them.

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
  /** Two members: the first a Parent making rewards and changes by hand, the second buying. */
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

/** A task of the family, owned by its first member, stored. */
function storedTask(opened: Database, family: FamilyRows, details: Partial<NewTaskDetails>): Task {
  const task = newTask(
    {
      id: randomUUID(),
      familyId: family.familyId,
      ownerId: family.memberIds[0],
      stepId: randomUUID,
    },
    { title: "Tidy up", ...details },
    madeAt,
  );
  new SqliteTaskRepository(opened.db, nothingMadeThrough).add(task);
  return task;
}

/** The task marked done by a Child and approved by the family's first member, stored. */
function approvedTask(opened: Database, family: FamilyRows, task: Task): Task {
  const [parent, child] = family.memberIds;
  const waiting = markDone(task, { memberId: child, role: "child" }, "child", true, later(1)).task;
  const done = approve(waiting, parent, later(2)).task;
  new SqliteTaskRepository(opened.db, nothingMadeThrough).update(done);
  return done;
}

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

/** What the module asked the notifications port to take back, as a definition built on it records it. */
interface Withdrawn {
  readonly moduleKey: string;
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
    language: "en" as const,
  }));
  return temporaryFileStorage(opened).then((storage) => {
    onTestFinished(() => storage.close());
    return rewardsModule({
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
        withdraw: ({ moduleKey, itemId, memberIds }) => {
          options.withdrawn?.push({
            moduleKey,
            itemId,
            ...(memberIds === undefined ? {} : { memberIds }),
          });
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
        list: () => parents,
        parents: () => parents,
        permissionFor: () => "none",
      },
    });
  });
}

describe("SqlitePointsRepository", () => {
  it("keeps each entry as it is, tasks' too, and sums a member's total, below 0 too", () => {
    const opened = openDatabase();
    const points = new SqlitePointsRepository(opened.db);
    const taskPoints = new SqliteTaskPoints(opened.db);
    const family = familyWithMembers(opened, "entries");
    const [parent, child] = family.memberIds;
    const done = approvedTask(
      opened,
      family,
      storedTask(opened, family, { assigneeId: child, points: 5 }),
    );
    const approved = taskApprovedEntry(done, 5, parent, randomUUID(), later(2));
    const undone = approvalUndoneEntry(done, 5, parent, randomUUID(), later(3));
    for (const entry of [approved, undone]) taskPoints.add(entry);
    const byHand = handEntry(family, child, -12, later(4));
    points.add(byHand);
    const asRead = { reason: null, purchaseId: null, rewardName: null };

    expect(points.history(family.familyId, child, undefined, 10)).toEqual([
      byHand,
      { ...undone, ...asRead },
      { ...approved, ...asRead },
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
    const family = familyWithMembers(opened, "outlives");
    const [parent, child] = family.memberIds;
    const task = storedTask(opened, family, {
      title: "Feed the cat",
      assigneeId: child,
      points: 5,
    });
    const entry = taskApprovedEntry(
      approvedTask(opened, family, task),
      5,
      parent,
      randomUUID(),
      later(2),
    );
    new SqliteTaskPoints(opened.db).add(entry);

    new SqliteTaskRepository(opened.db, nothingMadeThrough).delete(family.familyId, task.id);

    expect(points.history(family.familyId, child, undefined, 10)).toEqual([
      { ...entry, taskId: null, reason: null, purchaseId: null, rewardName: null },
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

describe("the module's data handlers", () => {
  it("delete the family's rewards, purchases and every points entry, tasks' too, and leave its tasks", async () => {
    const opened = openDatabase();
    const rewards = new SqliteRewardRepository(opened.db);
    const points = new SqlitePointsRepository(opened.db);
    const tasks = new SqliteTaskRepository(opened.db, nothingMadeThrough);
    const ours = familyWithMembers(opened, "ours");
    const theirs = familyWithMembers(opened, "theirs");
    const taskIds = new Map<string, string>();
    for (const family of [ours, theirs]) {
      const [parent, child] = family.memberIds;
      const task = storedTask(opened, family, { assigneeId: child, points: 5 });
      taskIds.set(family.familyId, task.id);
      const done = approvedTask(opened, family, task);
      new SqliteTaskPoints(opened.db).add(
        taskApprovedEntry(done, 5, parent, randomUUID(), later(2)),
      );
      const kept = rewardOf(family);
      rewards.addReward(kept);
      points.add(handEntry(family, child, 30, later(3)));
      const purchase = buyReward(kept, childOf(family), 35, randomUUID(), later(4));
      rewards.addPurchase(purchase);
      points.add(rewardBoughtEntry(purchase, randomUUID()));
      const turnedDown = turnDownPurchase(purchase, parent, later(5));
      rewards.decidePurchase(family.familyId, purchase.id, "turned-down", {
        by: parent,
        at: later(5),
      });
      points.add(rewardRefundedEntry(turnedDown, parent, randomUUID(), later(5)));
    }
    const definition = await definitionOn(opened);

    const removed = opened.db.transaction((tx) =>
      definition.deleteData({ tx, familyId: ours.familyId }),
    );

    expect(removed).toEqual({ filesToRemove: [] });
    expect(rewards.listRewards(ours.familyId, false)).toEqual([]);
    expect(rewards.listPurchases(ours.familyId, {})).toEqual([]);
    expect(points.totals(ours.familyId)).toEqual(new Map());
    expect(tasks.find(ours.familyId, taskIds.get(ours.familyId) ?? "")).toBeDefined();
    expect(rewards.listRewards(theirs.familyId, false)).toHaveLength(1);
    expect(rewards.listPurchases(theirs.familyId, {})).toHaveLength(1);
    expect(points.totals(theirs.familyId)).toEqual(new Map([[theirs.memberIds[1], 35]]));
  });

  it("keep a removed member's points and purchases, and take back the Parents' notifications of the waiting ones", async () => {
    const opened = openDatabase();
    const rewards = new SqliteRewardRepository(opened.db);
    const points = new SqlitePointsRepository(opened.db);
    const family = familyWithMembers(opened, "buyers");
    const [parent, leaving] = family.memberIds;
    const reward = rewardOf(family);
    rewards.addReward(reward);
    points.add(handEntry(family, leaving, 7, later(1)));
    const waiting = buyReward(reward, childOf(family), 100, randomUUID(), later(1));
    const given = givePurchase(
      buyReward(reward, childOf(family), 100, randomUUID(), later(2)),
      parent,
      later(3),
    );
    for (const purchase of [waiting, given]) rewards.addPurchase(purchase);
    const withdrawn: Withdrawn[] = [];
    const definition = await definitionOn(opened, { parentIds: [parent], withdrawn });

    const removed = opened.db.transaction((tx) =>
      definition.memberRemoved({ tx, familyId: family.familyId, memberId: leaving }),
    );

    expect(removed).toEqual({ filesToRemove: [] });
    expect(withdrawn).toEqual([{ moduleKey: "rewards", itemId: waiting.id, memberIds: [parent] }]);
    expect(rewards.findPurchase(family.familyId, waiting.id)).toEqual(waiting);
    expect(rewards.findPurchase(family.familyId, given.id)).toEqual(given);
    // Their points history stays, for a Parent to look back on.
    expect(points.total(family.familyId, leaving)).toBe(7);
  });
});
