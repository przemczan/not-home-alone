import { randomUUID } from "node:crypto";
import {
  EVENTS_PATH,
  pointsChangedEvent,
  POINTS_HISTORY_PAGE_SIZE,
  problemMediaType,
  problemTypes,
  purchaseChangedEvent,
  rewardChangedEvent,
  REWARDS_MODULE_KEY,
  serverMessageSchema,
  taskDoneEvent,
  type NotificationPage,
  type Permission,
  type PointsEntry,
  type PointsHistoryPage,
  type PointsTotal,
  type PointsTotals,
  type ProblemType,
  type Purchase,
  type PurchaseList,
  type Reward,
  type RewardList,
  type Task,
  type TaskPage,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../../../test/support/members.ts";
import { modules as instanceModules } from "../../../../../modules.ts";
import type {
  LiveEventFields,
  PublishOptions,
} from "../../../../../platform/live-updates/live-events.ts";
import type { ModuleFactory } from "../../../../../platform/modules/index.ts";
import { apiHeaders } from "../../../../../test-support/test-app.ts";
import { tasksModule } from "../../../index.ts";
import { rewardsModule } from "../../index.ts";

// Rewards' routes (docs/rewards/spec.md), on the same family set-up as tasks-routes.test.ts, and
// tasks' approval and points while Rewards is off.

interface Published {
  readonly event: LiveEventFields;
  readonly options: PublishOptions;
}

interface RewardsFamily extends Family {
  /** Every event rewards and tasks published, in order, as they gave them to the platform's port. */
  readonly published: Published[];
}

const families: Family[] = [];

afterEach(async () => {
  await Promise.all(families.splice(0).map(async (family) => family.close()));
});

/**
 * A family whose rewards and tasks modules record what they publish, as in tasks-routes.test.ts:
 * tasks publishes rewards' `points-changed` when approving or undoing a task.
 */
async function rewardsFamily(): Promise<RewardsFamily> {
  const published: Published[] = [];
  const recording =
    (factory: ModuleFactory): ModuleFactory =>
    (platform) =>
      factory({
        ...platform,
        liveEvents: {
          publish(event, options) {
            published.push({ event, options });
            platform.liveEvents.publish(event, options);
          },
        },
      });
  const modules = instanceModules.map((module) =>
    module === tasksModule || module === rewardsModule ? recording(module) : module,
  );
  const family = await makeFamily({ modules });
  families.push(family);
  return { ...family, published };
}

function expectProblem(response: InjectResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json<{ type: string }>().type).toBe(type);
}

interface Call {
  readonly method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  readonly url: string;
  readonly payload?: object;
}

const calls = {
  rewards: (): Call => ({ method: "GET", url: "/api/v1/rewards" }),
  createReward: (payload: object): Call => ({
    method: "POST",
    url: "/api/v1/rewards",
    payload,
  }),
  changeReward: (rewardId: string, payload: object): Call => ({
    method: "PATCH",
    url: `/api/v1/rewards/${rewardId}`,
    payload,
  }),
  deleteReward: (rewardId: string): Call => ({
    method: "DELETE",
    url: `/api/v1/rewards/${rewardId}`,
  }),
  buy: (rewardId: string): Call => ({
    method: "POST",
    url: `/api/v1/rewards/${rewardId}/purchases`,
  }),
  purchases: (status?: string): Call => ({
    method: "GET",
    url: `/api/v1/rewards/purchases${status === undefined ? "" : `?status=${status}`}`,
  }),
  give: (purchaseId: string): Call => ({
    method: "PUT",
    url: `/api/v1/rewards/purchases/${purchaseId}/given`,
  }),
  turnDown: (purchaseId: string): Call => ({
    method: "PUT",
    url: `/api/v1/rewards/purchases/${purchaseId}/turned-down`,
  }),
  adjust: (memberId: string, amount: number, reason = "Helped out"): Call => ({
    method: "POST",
    url: `/api/v1/rewards/points/${memberId}/adjustments`,
    payload: { amount, reason },
  }),
  history: (memberId: string, cursor?: string): Call => ({
    method: "GET",
    url: `/api/v1/rewards/points/${memberId}/history${cursor === undefined ? "" : `?cursor=${cursor}`}`,
  }),
  totals: (): Call => ({ method: "GET", url: "/api/v1/rewards/points" }),
  // Tasks' routes, for the points a task adds and the rules while Rewards is off.
  createTask: (payload: object): Call => ({ method: "POST", url: "/api/v1/tasks", payload }),
  changeTask: (taskId: string, payload: object): Call => ({
    method: "PATCH",
    url: `/api/v1/tasks/${taskId}`,
    payload,
  }),
  done: (taskId: string): Call => ({ method: "PUT", url: `/api/v1/tasks/${taskId}/done` }),
  undo: (taskId: string): Call => ({ method: "DELETE", url: `/api/v1/tasks/${taskId}/done` }),
  approve: (taskId: string): Call => ({ method: "POST", url: `/api/v1/tasks/${taskId}/approve` }),
  switchModule: (moduleKey: string, on: boolean): Call => ({
    method: "PUT",
    url: `/api/v1/modules/${moduleKey}/switch`,
    payload: { on },
  }),
};

async function call(
  family: Family,
  member: SignedInTestMember,
  request: Call,
): Promise<InjectResponse> {
  return family.app.inject({
    method: request.method,
    url: request.url,
    headers: { ...apiHeaders, cookie: member.cookie },
    ...(request.payload === undefined ? {} : { payload: request.payload }),
  });
}

async function answered<Body>(response: Promise<InjectResponse>, status = 200): Promise<Body> {
  const answer = await response;
  expect(answer.statusCode, answer.body).toBe(status);
  return answer.json<Body>();
}

async function setPermission(
  family: Family,
  admin: SignedInTestMember,
  member: SignedInTestMember,
  permission: Permission,
): Promise<void> {
  const response = await call(family, admin, {
    method: "PUT",
    url: `/api/v1/members/${member.member.id}/permissions`,
    payload: { permissions: { [REWARDS_MODULE_KEY]: permission } },
  });
  expect(response.statusCode, response.body).toBe(200);
}

async function removeMember(
  family: Family,
  admin: SignedInTestMember,
  member: SignedInTestMember,
): Promise<void> {
  const response = await call(family, admin, {
    method: "DELETE",
    url: `/api/v1/members/${member.member.id}`,
  });
  expect(response.statusCode, response.body).toBe(204);
}

async function notificationsOf(
  family: Family,
  member: SignedInTestMember,
): Promise<NotificationPage["notifications"]> {
  const page = await answered<NotificationPage>(
    call(family, member, { method: "GET", url: "/api/v1/notifications" }),
  );
  return page.notifications.filter((each) => each.moduleKey === REWARDS_MODULE_KEY);
}

async function totalOf(
  family: Family,
  parent: SignedInTestMember,
  member: SignedInTestMember,
): Promise<number> {
  const { totals } = await answered<PointsTotals>(call(family, parent, calls.totals()));
  return totals.find((each) => each.memberId === member.member.id)?.points ?? 0;
}

async function purchasesOf(
  family: Family,
  member: SignedInTestMember,
  status?: string,
): Promise<Purchase[]> {
  return (await answered<PurchaseList>(call(family, member, calls.purchases(status)))).purchases;
}

/**
 * A family with a Parent, a second Parent and a Child who has `points`, and a reward costing 20
 * the first Parent made.
 */
async function withReward(points = 50): Promise<{
  family: RewardsFamily;
  parent: SignedInTestMember;
  other: SignedInTestMember;
  child: SignedInTestMember;
  reward: Reward;
}> {
  const family = await rewardsFamily();
  const parent = await family.makeSignedInMember({ role: "parent", displayName: "Dad" });
  const other = await family.makeSignedInMember({ role: "parent", displayName: "Mum" });
  const child = await family.makeSignedInMember({ role: "child", displayName: "Kid" });
  if (points !== 0) {
    await answered(call(family, parent, calls.adjust(child.member.id, points)), 201);
  }
  const reward = await answered<Reward>(
    call(family, parent, calls.createReward({ name: "Ice cream", cost: 20 })),
    201,
  );
  return { family, parent, other, child, reward };
}

async function bought(
  family: Family,
  member: SignedInTestMember,
  rewardId: string,
): Promise<Purchase> {
  return answered<Purchase>(call(family, member, calls.buy(rewardId)), 201);
}

async function totalsOf(family: Family, member: SignedInTestMember): Promise<PointsTotal[]> {
  return (await answered<PointsTotals>(call(family, member, calls.totals()))).totals;
}

describe("points", () => {
  it("are changed by hand by a Parent, below 0 too, for a member who isn't removed", async () => {
    const { family, parent, child } = await withReward(0);
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const gone = await family.makeSignedInMember({ role: "child" });

    const entry = await answered<PointsEntry>(
      call(family, parent, calls.adjust(child.member.id, -12, "  Broke a cup ")),
      201,
    );
    expect(entry).toEqual({
      id: expect.any(String),
      memberId: child.member.id,
      kind: "by-hand",
      amount: -12,
      reason: "Broke a cup",
      byMemberId: parent.member.id,
      createdAt: family.clock.now().toISOString(),
    });
    expect(await totalOf(family, parent, child)).toBe(-12);

    for (const payload of [
      { amount: 0, reason: "Nothing" },
      { amount: 1001, reason: "Too much" },
      { amount: 5, reason: " " },
    ]) {
      expectProblem(
        await call(family, parent, calls.adjust(child.member.id, payload.amount, payload.reason)),
        400,
        problemTypes.validationFailed,
      );
    }
    await answered(call(family, parent, calls.adjust(gone.member.id, 2, "Before")), 201);
    await removeMember(family, admin, gone);
    for (const memberId of [gone.member.id, randomUUID()]) {
      expectProblem(
        await call(family, parent, calls.adjust(memberId, 5, "Gone")),
        404,
        problemTypes.notFound,
      );
    }
    // A removed member's history stays for a Parent, and they leave the totals.
    const kept = await answered<PointsHistoryPage>(
      call(family, parent, calls.history(gone.member.id)),
    );
    expect(kept.entries.map((each) => each.amount)).toEqual([2]);
    expect((await totalsOf(family, parent)).map((each) => each.memberId)).not.toContain(
      gone.member.id,
    );
  });

  it("are listed for a Parent, every member's total by display name, and a history paged newest first", async () => {
    const { family, parent, other, child } = await withReward(0);
    const amounts = Array.from({ length: POINTS_HISTORY_PAGE_SIZE + 2 }, (_, index) => index + 1);
    for (const amount of amounts) {
      await answered(call(family, parent, calls.adjust(child.member.id, amount, "Step")), 201);
      family.clock.advance({ ms: 1000 });
    }

    const totals = await totalsOf(family, parent);
    expect(totals.map((each) => each.displayName)).toEqual(
      totals.map((each) => each.displayName).toSorted((a, b) => a.localeCompare(b)),
    );
    expect(totals).toEqual(
      expect.arrayContaining([
        { memberId: child.member.id, displayName: "Kid", points: amounts.reduce((a, b) => a + b) },
        { memberId: other.member.id, displayName: "Mum", points: 0 },
      ]),
    );

    const first = await answered<PointsHistoryPage>(
      call(family, child, calls.history(child.member.id)),
    );
    expect(first.entries.map((each) => each.amount)).toEqual(
      amounts.toReversed().slice(0, POINTS_HISTORY_PAGE_SIZE),
    );
    expect(first.nextCursor).not.toBeNull();
    const second = await answered<PointsHistoryPage>(
      call(family, child, calls.history(child.member.id, first.nextCursor ?? "")),
    );
    expect(second).toEqual({
      entries: [expect.objectContaining({ amount: 2 }), expect.objectContaining({ amount: 1 })],
      nextCursor: null,
    });
    expectProblem(
      await call(family, child, calls.history(child.member.id, "made-up")),
      400,
      problemTypes.badRequest,
    );
  });
});

describe("rewards", () => {
  it("are made, changed, switched off and deleted by a Parent", async () => {
    const family = await rewardsFamily();
    const parent = await family.makeSignedInMember({ role: "parent" });

    const reward = await answered<Reward>(
      call(
        family,
        parent,
        calls.createReward({ name: "  Cinema ", description: " With popcorn ", cost: 100 }),
      ),
      201,
    );
    expect(reward).toEqual({
      id: expect.any(String),
      name: "Cinema",
      description: "With popcorn",
      cost: 100,
      active: true,
      createdBy: parent.member.id,
      createdAt: family.clock.now().toISOString(),
    });
    expect(
      await answered<Reward>(call(family, parent, calls.changeReward(reward.id, { cost: 80 }))),
    ).toEqual({ ...reward, cost: 80 });
    expect(
      await answered<Reward>(
        call(family, parent, calls.changeReward(reward.id, { active: false })),
      ),
    ).toEqual({ ...reward, cost: 80, active: false });

    for (const payload of [{ name: " " }, { cost: 0 }, { cost: 10_001 }, { cost: 1.5 }]) {
      expectProblem(
        await call(family, parent, calls.changeReward(reward.id, payload)),
        400,
        problemTypes.validationFailed,
      );
    }
    expect((await call(family, parent, calls.deleteReward(reward.id))).statusCode).toBe(204);
    for (const request of [
      calls.changeReward(reward.id, { cost: 5 }),
      calls.deleteReward(reward.id),
      calls.buy(reward.id),
      calls.changeReward(randomUUID(), { cost: 5 }),
    ]) {
      expectProblem(await call(family, parent, request), 404, problemTypes.notFound);
    }
    expect(await answered<RewardList>(call(family, parent, calls.rewards()))).toEqual({
      rewards: [],
    });
  });

  it("have an emoji of the fixed set, which a purchase keeps once it is taken off", async () => {
    const { family, parent, child, reward } = await withReward();
    const change = (emoji: string) =>
      call(family, parent, calls.changeReward(reward.id, { emoji }));

    expect(await answered<Reward>(change("🍦"))).toEqual({ ...reward, emoji: "🍦" });
    const purchase = await bought(family, child, reward.id);
    expect(purchase.rewardEmoji).toBe("🍦");

    expect(await answered<Reward>(change(""))).toEqual(reward);
    expect(await purchasesOf(family, child)).toEqual([purchase]);
    expectProblem(await change("🦖"), 400, problemTypes.validationFailed);
  });

  it("show a Child the active ones only, and a Parent the switched-off ones too, by name", async () => {
    const { family, parent, child, reward } = await withReward();
    const cinema = await answered<Reward>(
      call(family, parent, calls.createReward({ name: "Cinema", cost: 100 })),
      201,
    );
    await answered(call(family, parent, calls.changeReward(cinema.id, { active: false })));

    const childs = await answered<RewardList>(call(family, child, calls.rewards()));
    expect(childs.rewards.map((each) => each.id)).toEqual([reward.id]);
    const parents = await answered<RewardList>(call(family, parent, calls.rewards()));
    expect(parents.rewards.map((each) => [each.name, each.active])).toEqual([
      ["Cinema", false],
      ["Ice cream", true],
    ]);
  });

  it("are a Parent's: a Child may not make, change, delete or decide, and none may do nothing", async () => {
    const { family, parent, child, reward } = await withReward();
    const purchase = await bought(family, child, reward.id);

    for (const request of [
      calls.createReward({ name: "Mine", cost: 1 }),
      calls.changeReward(reward.id, { cost: 1 }),
      calls.deleteReward(reward.id),
      calls.give(purchase.id),
      calls.turnDown(purchase.id),
    ]) {
      expectProblem(await call(family, child, request), 403, problemTypes.forbidden);
    }
    // Another member's purchase is not found for a Child, so it tells nothing.
    await answered(call(family, parent, calls.adjust(parent.member.id, 20)), 201);
    const parentsOwn = await bought(family, parent, reward.id);
    expectProblem(await call(family, child, calls.give(parentsOwn.id)), 404, problemTypes.notFound);
    expect(await purchasesOf(family, child)).toEqual([purchase]);

    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    await setPermission(family, admin, child, "none");
    for (const request of [
      calls.rewards(),
      calls.createReward({ name: "Mine", cost: 1 }),
      calls.changeReward(reward.id, { cost: 1 }),
      calls.deleteReward(reward.id),
      calls.buy(reward.id),
      calls.purchases(),
      calls.give(purchase.id),
      calls.turnDown(purchase.id),
    ]) {
      expectProblem(await call(family, child, request), 403, problemTypes.modulePermissionTooLow);
    }
    expect((await purchasesOf(family, parent, "waiting")).map((each) => each.id)).toEqual([
      purchase.id,
    ]);
  });
});

describe("buying a reward", () => {
  it("takes the cost at once, and makes a Child's purchase wait", async () => {
    const { family, parent, child, reward } = await withReward();
    family.clock.advance({ minutes: 1 });

    const purchase = await bought(family, child, reward.id);
    expect(purchase).toEqual({
      id: expect.any(String),
      rewardId: reward.id,
      rewardName: "Ice cream",
      points: 20,
      memberId: child.member.id,
      status: "waiting",
      boughtAt: family.clock.now().toISOString(),
    });
    expect(await totalOf(family, parent, child)).toBe(30);
    const history = await answered<PointsHistoryPage>(
      call(family, child, calls.history(child.member.id)),
    );
    expect(history.entries[0]).toEqual({
      id: expect.any(String),
      memberId: child.member.id,
      kind: "reward-bought",
      amount: -20,
      purchaseId: purchase.id,
      rewardName: "Ice cream",
      byMemberId: child.member.id,
      createdAt: family.clock.now().toISOString(),
    });
  });

  it("refuses a switched-off reward and one costing more than the total, changing nothing", async () => {
    const { family, parent, child, reward } = await withReward(15);
    expectProblem(
      await call(family, child, calls.buy(reward.id)),
      409,
      problemTypes.notEnoughPoints,
    );
    await answered(call(family, parent, calls.adjust(child.member.id, 100)), 201);
    await answered(call(family, parent, calls.changeReward(reward.id, { active: false })));
    expectProblem(
      await call(family, child, calls.buy(reward.id)),
      409,
      problemTypes.rewardSwitchedOff,
    );

    expect(await totalOf(family, parent, child)).toBe(115);
    expect(await purchasesOf(family, parent)).toEqual([]);
    expect(await notificationsOf(family, parent)).toEqual([]);
  });

  it("refuses a second purchase the total no longer covers, never going below what the first left", async () => {
    const { family, parent, child, reward } = await withReward(30);

    const [first, second] = await Promise.all([
      call(family, child, calls.buy(reward.id)),
      call(family, child, calls.buy(reward.id)),
    ]);
    expect([first.statusCode, second.statusCode].toSorted((a, b) => a - b)).toEqual([201, 409]);
    expectProblem(first.statusCode === 409 ? first : second, 409, problemTypes.notEnoughPoints);
    expect(await totalOf(family, parent, child)).toBe(10);
    expect(await purchasesOf(family, child)).toHaveLength(1);
  });

  it("refuses a Child whose total is below 0, and lets a Parent buy with their own points", async () => {
    const { family, parent, other, child, reward } = await withReward(0);
    await answered(call(family, parent, calls.adjust(child.member.id, -5)), 201);
    expectProblem(
      await call(family, child, calls.buy(reward.id)),
      409,
      problemTypes.notEnoughPoints,
    );

    await answered(call(family, other, calls.adjust(parent.member.id, 25)), 201);
    family.published.splice(0);
    const purchase = await bought(family, parent, reward.id);
    expect(purchase).toMatchObject({
      status: "given",
      decidedBy: parent.member.id,
      decidedAt: family.clock.now().toISOString(),
    });
    expect(await totalOf(family, other, parent)).toBe(5);
    // Given at once, it waits for nobody, so nobody is told.
    for (const each of [parent, other, child]) {
      expect(await notificationsOf(family, each)).toEqual([]);
    }
    expect(await purchasesOf(family, other, "waiting")).toEqual([]);
  });
});

describe("deciding a purchase", () => {
  it("gives a waiting purchase once: a second decision is refused", async () => {
    const { family, parent, other, child, reward } = await withReward();
    const purchase = await bought(family, child, reward.id);
    family.clock.advance({ minutes: 5 });

    const given = await answered<Purchase>(call(family, parent, calls.give(purchase.id)));
    expect(given).toEqual({
      ...purchase,
      status: "given",
      decidedBy: parent.member.id,
      decidedAt: family.clock.now().toISOString(),
    });
    for (const request of [calls.give(purchase.id), calls.turnDown(purchase.id)]) {
      expectProblem(await call(family, other, request), 409, problemTypes.purchaseAlreadyDecided);
    }
    expect(await totalOf(family, parent, child)).toBe(30);
    expectProblem(await call(family, parent, calls.give(randomUUID())), 404, problemTypes.notFound);
  });

  it("turns a purchase down, giving back exactly what it took with a reward-refunded entry", async () => {
    const { family, parent, child, reward } = await withReward();
    family.clock.advance({ minutes: 1 });
    const purchase = await bought(family, child, reward.id);
    // A cost changed since reaches neither the purchase nor its refund.
    await answered(call(family, parent, calls.changeReward(reward.id, { cost: 45 })));
    family.clock.advance({ minutes: 1 });

    const turnedDown = await answered<Purchase>(call(family, parent, calls.turnDown(purchase.id)));
    expect(turnedDown).toMatchObject({ status: "turned-down", points: 20 });
    expect(await totalOf(family, parent, child)).toBe(50);
    const history = await answered<PointsHistoryPage>(
      call(family, child, calls.history(child.member.id)),
    );
    expect(history.entries.slice(0, 2)).toEqual([
      {
        id: expect.any(String),
        memberId: child.member.id,
        kind: "reward-refunded",
        amount: 20,
        purchaseId: purchase.id,
        rewardName: "Ice cream",
        byMemberId: parent.member.id,
        createdAt: family.clock.now().toISOString(),
      },
      expect.objectContaining({ kind: "reward-bought", amount: -20, purchaseId: purchase.id }),
    ]);
    expectProblem(
      await call(family, parent, calls.turnDown(purchase.id)),
      409,
      problemTypes.purchaseAlreadyDecided,
    );
    expect(await totalOf(family, parent, child)).toBe(50);
  });

  it("still decides a purchase whose reward was edited or deleted, with its name and cost", async () => {
    const { family, parent, child, reward } = await withReward(100);
    const edited = await bought(family, child, reward.id);
    const deleted = await bought(family, child, reward.id);
    await answered(
      call(family, parent, calls.changeReward(reward.id, { name: "Two scoops", cost: 40 })),
    );
    const purchases = await purchasesOf(family, parent, "waiting");
    expect(purchases.map((each) => [each.rewardName, each.points])).toEqual([
      ["Ice cream", 20],
      ["Ice cream", 20],
    ]);

    expect(await answered<Purchase>(call(family, parent, calls.give(edited.id)))).toMatchObject({
      rewardId: reward.id,
      rewardName: "Ice cream",
      points: 20,
      status: "given",
    });
    expect((await call(family, parent, calls.deleteReward(reward.id))).statusCode).toBe(204);
    const turnedDown = await answered<Purchase>(call(family, parent, calls.turnDown(deleted.id)));
    expect(turnedDown).toMatchObject({ rewardName: "Ice cream", points: 20 });
    expect(turnedDown).not.toHaveProperty("rewardId");
    expect(await totalOf(family, parent, child)).toBe(80);
  });
});

describe("purchases", () => {
  it("are listed newest first: a Child's own, every member's for a Parent, by status", async () => {
    const { family, parent, other, child, reward } = await withReward();
    await answered(call(family, other, calls.adjust(parent.member.id, 20)), 201);
    const childs = await bought(family, child, reward.id);
    family.clock.advance({ minutes: 1 });
    const parents = await bought(family, parent, reward.id);

    expect(await purchasesOf(family, child)).toEqual([childs]);
    expect((await purchasesOf(family, other)).map((each) => each.id)).toEqual([
      parents.id,
      childs.id,
    ]);
    expect((await purchasesOf(family, other, "given")).map((each) => each.id)).toEqual([
      parents.id,
    ]);
    expectProblem(
      await call(family, other, calls.purchases("bought")),
      400,
      problemTypes.validationFailed,
    );
  });

  it("of a removed member stay as history, their waiting ones leaving the Parents' list and notifications", async () => {
    const { family, parent, other, child, reward } = await withReward(100);
    const waiting = await bought(family, child, reward.id);
    const given = await bought(family, child, reward.id);
    await answered(call(family, parent, calls.give(given.id)));
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    await removeMember(family, admin, child);

    expect(await purchasesOf(family, parent, "waiting")).toEqual([]);
    expect((await purchasesOf(family, parent)).map((each) => each.id)).toEqual([given.id]);
    for (const each of [parent, other]) {
      expect(
        (await notificationsOf(family, each)).filter((one) => one.itemId === waiting.id),
      ).toEqual([]);
    }
  });
});

describe("rewards' notifications", () => {
  it("tell every Parent a Child's purchase waits, and are taken back once it is given", async () => {
    const { family, parent, other, child, reward } = await withReward();
    const purchase = await bought(family, child, reward.id);
    for (const each of [parent, other]) {
      expect(await notificationsOf(family, each)).toEqual([
        expect.objectContaining({
          type: "rewards.reward-purchase-waiting",
          itemId: purchase.id,
          titleKey: "notifications.rewardPurchaseWaiting.title",
          bodyKey: "notifications.rewardPurchaseWaiting.body",
          params: { memberName: "Kid", rewardName: "Ice cream", points: 20, count: 20 },
          link: "/rewards",
        }),
      ]);
    }
    expect(await notificationsOf(family, child)).toEqual([]);

    await answered(call(family, other, calls.give(purchase.id)));

    for (const each of [parent, other]) expect(await notificationsOf(family, each)).toEqual([]);
    expect(await notificationsOf(family, child)).toEqual([
      expect.objectContaining({
        type: "rewards.purchase-given",
        itemId: purchase.id,
        titleKey: "notifications.purchaseGiven.title",
        bodyKey: "notifications.purchaseGiven.body",
        params: { rewardName: "Ice cream" },
        link: "/rewards",
      }),
    ]);
  });

  it("tell the Child a purchase was turned down, and take back the Parents' notifications", async () => {
    const { family, parent, other, child, reward } = await withReward();
    const purchase = await bought(family, child, reward.id);

    await answered(call(family, parent, calls.turnDown(purchase.id)));

    for (const each of [parent, other]) expect(await notificationsOf(family, each)).toEqual([]);
    expect(await notificationsOf(family, child)).toEqual([
      expect.objectContaining({
        type: "rewards.purchase-turned-down",
        itemId: purchase.id,
        titleKey: "notifications.purchaseTurnedDown.title",
        bodyKey: "notifications.purchaseTurnedDown.body",
        params: { rewardName: "Ice cream", points: 20, count: 20 },
        link: "/rewards",
      }),
    ]);
  });
});

describe("rewards' live events", () => {
  it("publish a reward's changes to everyone with view, and a purchase's and points to the buyer and every Parent", async () => {
    const { family, parent, other, child, reward } = await withReward();
    family.published.splice(0);

    await answered(call(family, parent, calls.changeReward(reward.id, { cost: 25 })));
    // A change that changes nothing publishes nothing.
    await answered(call(family, parent, calls.changeReward(reward.id, { cost: 25 })));
    const purchase = await bought(family, child, reward.id);
    await answered(call(family, parent, calls.turnDown(purchase.id)));
    const again = await bought(family, child, reward.id);
    await answered(call(family, other, calls.give(again.id)));
    expect((await call(family, parent, calls.deleteReward(reward.id))).statusCode).toBe(204);
    // A purchase refused publishes nothing.
    expectProblem(await call(family, child, calls.give(again.id)), 403, problemTypes.forbidden);

    const toModule: PublishOptions = { audience: { kind: "module" } };
    const toChildAndParents: PublishOptions = {
      audience: {
        kind: "members",
        memberIds: expect.arrayContaining([child.member.id, parent.member.id, other.member.id]),
      },
    };
    const rewardChanged: Published = {
      event: { type: rewardChangedEvent.type, rewardId: reward.id },
      options: toModule,
    };
    const purchaseChanged = (purchaseId: string): Published => ({
      event: { type: purchaseChangedEvent.type, purchaseId, memberId: child.member.id },
      options: toChildAndParents,
    });
    const points: Published = {
      event: { type: pointsChangedEvent.type, memberId: child.member.id },
      options: toChildAndParents,
    };
    expect(family.published).toEqual([
      rewardChanged,
      purchaseChanged(purchase.id),
      points,
      purchaseChanged(purchase.id),
      points,
      purchaseChanged(again.id),
      points,
      purchaseChanged(again.id),
      rewardChanged,
    ]);
    // Every Parent once, the founding admin too, and the buyer.
    const audience = family.published[1]?.options.audience;
    const memberIds = audience?.kind === "members" ? audience.memberIds : [];
    expect(new Set(memberIds).size).toBe(memberIds.length);
    expect(memberIds).toHaveLength(4);
  });
});

async function switchModule(
  family: Family,
  admin: SignedInTestMember,
  moduleKey: string,
  on: boolean,
): Promise<void> {
  await answered(call(family, admin, calls.switchModule(moduleKey, on)));
}

/** A family as `withReward`'s, with an admin who switches Rewards, and the Child's task worth 5. */
async function withChildTask(points = 50): Promise<{
  family: RewardsFamily;
  admin: SignedInTestMember;
  parent: SignedInTestMember;
  other: SignedInTestMember;
  child: SignedInTestMember;
  reward: Reward;
  task: Task;
}> {
  const made = await withReward(points);
  const admin = await made.family.makeSignedInMember({ role: "parent", isAdmin: true });
  const task = await answered<Task>(
    call(
      made.family,
      made.parent,
      calls.createTask({ title: "Feed the cat", assigneeId: made.child.member.id, points: 5 }),
    ),
    201,
  );
  return { ...made, admin, task };
}

async function statusAfter(
  family: Family,
  member: SignedInTestMember,
  request: Call,
): Promise<Task["status"]> {
  return (await answered<Task>(call(family, member, request))).status;
}

/** The kinds and amounts of the member's points history, newest first, as a Parent reads it. */
async function historyOf(
  family: Family,
  parent: SignedInTestMember,
  member: SignedInTestMember,
): Promise<[string, number][]> {
  const page = await answered<PointsHistoryPage>(
    call(family, parent, calls.history(member.member.id)),
  );
  return page.entries.map((entry) => [entry.kind, entry.amount]);
}

/**
 * Listens on a port and opens a live-updates socket as the member, subscribed to `events`; answers
 * the events it gets, in order.
 */
async function liveSocket(
  family: Family,
  member: SignedInTestMember,
  events: readonly string[],
): Promise<{ readonly received: LiveEventFields[]; readonly close: () => void }> {
  await family.app.listen({ host: "127.0.0.1", port: 0 });
  const address = family.app.server.address();
  if (address === null || typeof address === "string") throw new Error("Not listening on a port");
  const socket = new WebSocket(`ws://127.0.0.1:${String(address.port)}${EVENTS_PATH}`, {
    headers: { cookie: member.cookie, origin: apiHeaders.origin },
  });
  const received: LiveEventFields[] = [];
  const subscribed = new Promise<void>((resolve, reject) => {
    socket.on("message", (data: Buffer) => {
      const message = serverMessageSchema.parse(JSON.parse(data.toString()));
      if (message.type === "subscribed") resolve();
      if (message.type === "event") received.push(message.event);
    });
    socket.once("error", reject);
  });
  await new Promise<void>((resolve, reject) => {
    socket.once("open", () => {
      resolve();
    });
    socket.once("error", reject);
  });
  socket.send(JSON.stringify({ type: "subscribe", events }));
  await subscribed;
  return { received, close: () => socket.close() };
}

/** Waits until an event of the type has come; those before it came first, on the one socket. */
async function until(received: readonly LiveEventFields[], type: string): Promise<void> {
  while (!received.some((event) => event.type === type)) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

describe("while Rewards is off", () => {
  it("answers every reward route module-switched-off", async () => {
    const { family, admin, parent, child, reward } = await withChildTask();
    const purchase = await bought(family, child, reward.id);
    await switchModule(family, admin, REWARDS_MODULE_KEY, false);

    for (const request of [
      calls.totals(),
      calls.history(child.member.id),
      calls.adjust(child.member.id, 5),
      calls.rewards(),
      calls.createReward({ name: "Mine", cost: 1 }),
      calls.changeReward(reward.id, { cost: 1 }),
      calls.deleteReward(reward.id),
      calls.buy(reward.id),
      calls.purchases(),
      calls.give(purchase.id),
      calls.turnDown(purchase.id),
    ]) {
      expectProblem(await call(family, parent, request), 404, problemTypes.moduleSwitchedOff);
    }
  });

  it("deletes nothing: switched back on, totals, history, rewards, purchases and notifications are as they were", async () => {
    const { family, admin, parent, child, reward } = await withChildTask();
    const purchase = await bought(family, child, reward.id);
    const before = async (): Promise<unknown> => ({
      totals: await totalsOf(family, parent),
      history: await answered(call(family, parent, calls.history(child.member.id))),
      rewards: await answered<RewardList>(call(family, parent, calls.rewards())),
      purchases: await purchasesOf(family, parent),
      notifications: await notificationsOf(family, parent),
    });
    const was = await before();
    expect(was).toMatchObject({
      notifications: [expect.objectContaining({ itemId: purchase.id })],
    });

    await switchModule(family, admin, REWARDS_MODULE_KEY, false);
    // Its notifications are gone while it is off.
    expect(await notificationsOf(family, parent)).toEqual([]);
    await switchModule(family, admin, REWARDS_MODULE_KEY, true);

    expect(await before()).toEqual(was);
  });

  it("marks a Child's task with points done at once, adding no points", async () => {
    const { family, admin, parent, child, task } = await withChildTask(0);
    await switchModule(family, admin, REWARDS_MODULE_KEY, false);

    expect(await answered<Task>(call(family, child, calls.done(task.id)))).toMatchObject({
      status: "done",
      points: 5,
      approvedBy: null,
    });
    // Undoing it takes nothing back either, and the Child who marked it done may undo it.
    expect(await statusAfter(family, child, calls.undo(task.id))).toBe("open");
    await answered(call(family, parent, calls.done(task.id)));

    await switchModule(family, admin, REWARDS_MODULE_KEY, true);
    expect(await totalOf(family, parent, child)).toBe(0);
    expect(await historyOf(family, parent, child)).toEqual([]);
  });

  it("refuses points above 0 on making or changing a task, and keeps the points a task has", async () => {
    const { family, admin, parent, task } = await withChildTask();
    await switchModule(family, admin, REWARDS_MODULE_KEY, false);

    for (const request of [
      calls.createTask({ title: "Wash up", points: 3 }),
      calls.changeTask(task.id, { points: 6 }),
    ]) {
      expectProblem(await call(family, parent, request), 409, problemTypes.pointsNeedRewards);
    }
    // 0 is accepted, and so are the points the task has, sent back as they are with another change.
    expect(
      await answered<Task>(
        call(family, parent, calls.createTask({ title: "Wash up", points: 0 })),
        201,
      ),
    ).toMatchObject({ points: 0 });
    expect(
      await answered<Task>(
        call(family, parent, calls.changeTask(task.id, { title: "Feed it", points: 5 })),
      ),
    ).toMatchObject({ title: "Feed it", points: 5 });
    expect(
      await answered<Task>(call(family, parent, calls.changeTask(task.id, { points: 0 }))),
    ).toMatchObject({ points: 0 });
  });

  it("keeps a waiting task waiting; a Parent approves it, adding no points", async () => {
    const { family, admin, parent, child, task } = await withChildTask(0);
    expect(await statusAfter(family, child, calls.done(task.id))).toBe("waiting-for-approval");
    await switchModule(family, admin, REWARDS_MODULE_KEY, false);
    family.published.splice(0);

    expect(
      await answered<Task>(call(family, child, { method: "GET", url: `/api/v1/tasks/${task.id}` })),
    ).toMatchObject({ status: "waiting-for-approval" });
    expect(await answered<Task>(call(family, parent, calls.approve(task.id)))).toMatchObject({
      status: "done",
      approvedBy: parent.member.id,
    });
    // No points changed, so rewards' event isn't even published.
    expect(family.published.map((each) => each.event.type)).not.toContain(pointsChangedEvent.type);

    await switchModule(family, admin, REWARDS_MODULE_KEY, true);
    expect(await totalOf(family, parent, child)).toBe(0);
    expect(await historyOf(family, parent, child)).toEqual([]);
  });

  it("takes back on undo the points an approval added before Rewards went off", async () => {
    const { family, admin, parent, child, task } = await withChildTask(0);
    await answered(call(family, child, calls.done(task.id)));
    await answered(call(family, parent, calls.approve(task.id)));
    expect(await totalOf(family, parent, child)).toBe(5);
    await switchModule(family, admin, REWARDS_MODULE_KEY, false);

    // Its points were added, so only a Parent undoes it.
    expectProblem(await call(family, child, calls.undo(task.id)), 403, problemTypes.forbidden);
    family.clock.advance({ minutes: 1 });
    expect(await statusAfter(family, parent, calls.undo(task.id))).toBe("open");

    await switchModule(family, admin, REWARDS_MODULE_KEY, true);
    expect(await totalOf(family, parent, child)).toBe(0);
    expect(await historyOf(family, parent, child)).toEqual([
      ["approval-undone", -5],
      ["task-approved", 5],
    ]);
  });

  it("takes back nothing on undo after an approval made while it was off", async () => {
    const { family, admin, parent, child, task } = await withChildTask(0);
    await answered(call(family, child, calls.done(task.id)));
    await switchModule(family, admin, REWARDS_MODULE_KEY, false);
    await answered(call(family, parent, calls.approve(task.id)));
    await switchModule(family, admin, REWARDS_MODULE_KEY, true);

    // It added no points, so the Child who marked it done may undo it, even with Rewards back on.
    const completed = await answered<TaskPage>(
      call(family, child, { method: "GET", url: "/api/v1/tasks?view=completed" }),
    );
    expect(completed.tasks).toEqual([
      expect.objectContaining({ id: task.id, points: 5, pointsAdded: 0 }),
    ]);
    expect(await statusAfter(family, child, calls.undo(task.id))).toBe("open");

    expect(await totalOf(family, parent, child)).toBe(0);
    expect(await historyOf(family, parent, child)).toEqual([]);
  });

  it("sends none of its live events, even when tasks publishes points-changed", async () => {
    const { family, admin, parent, child, task } = await withChildTask(0);
    await answered(call(family, child, calls.done(task.id)));
    await answered(call(family, parent, calls.approve(task.id)));
    const socket = await liveSocket(family, parent, [pointsChangedEvent.type, taskDoneEvent.type]);
    try {
      await switchModule(family, admin, REWARDS_MODULE_KEY, false);
      family.published.splice(0);

      await answered(call(family, parent, calls.undo(task.id)));
      await answered(call(family, parent, calls.done(task.id)));
      await until(socket.received, taskDoneEvent.type);

      // Undoing took the points back, so tasks published rewards' event; the stream kept it back.
      expect(family.published.map((each) => each.event.type)).toContain(pointsChangedEvent.type);
      expect(socket.received.map((event) => event.type)).toEqual([taskDoneEvent.type]);

      await switchModule(family, admin, REWARDS_MODULE_KEY, true);
      await answered(call(family, parent, calls.adjust(child.member.id, 1)), 201);
      await until(socket.received, pointsChangedEvent.type);
    } finally {
      socket.close();
    }
  });
});
