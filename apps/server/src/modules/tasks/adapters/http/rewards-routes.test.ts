import { randomUUID } from "node:crypto";
import {
  pointsChangedEvent,
  problemMediaType,
  problemTypes,
  purchaseChangedEvent,
  rewardChangedEvent,
  TASKS_MODULE_KEY,
  type NotificationPage,
  type Permission,
  type PointsHistoryPage,
  type PointsTotals,
  type ProblemType,
  type Purchase,
  type PurchaseList,
  type Reward,
  type RewardList,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { modules as instanceModules } from "../../../../modules.ts";
import type {
  LiveEventFields,
  PublishOptions,
} from "../../../../platform/live-updates/live-events.ts";
import type { ModuleFactory } from "../../../../platform/modules/index.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";
import { tasksModule } from "../../index.ts";

// Rewards' routes (docs/tasks/spec.md, Rewards), on the same family set-up as tasks-routes.test.ts.

interface Published {
  readonly event: LiveEventFields;
  readonly options: PublishOptions;
}

interface TasksFamily extends Family {
  /** Every event the module published, in order, as it gave them to the platform's port. */
  readonly published: Published[];
}

const families: Family[] = [];

afterEach(async () => {
  await Promise.all(families.splice(0).map(async (family) => family.close()));
});

/** A family whose tasks module records what it publishes, as in tasks-routes.test.ts. */
async function tasksFamily(): Promise<TasksFamily> {
  const published: Published[] = [];
  const recording: ModuleFactory = (platform) =>
    tasksModule({
      ...platform,
      liveEvents: {
        publish(event, options) {
          published.push({ event, options });
          platform.liveEvents.publish(event, options);
        },
      },
    });
  const others = instanceModules.filter((module) => module !== tasksModule);
  const family = await makeFamily({ modules: [...others, recording] });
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
  rewards: (): Call => ({ method: "GET", url: "/api/v1/tasks/rewards" }),
  createReward: (payload: object): Call => ({
    method: "POST",
    url: "/api/v1/tasks/rewards",
    payload,
  }),
  changeReward: (rewardId: string, payload: object): Call => ({
    method: "PATCH",
    url: `/api/v1/tasks/rewards/${rewardId}`,
    payload,
  }),
  deleteReward: (rewardId: string): Call => ({
    method: "DELETE",
    url: `/api/v1/tasks/rewards/${rewardId}`,
  }),
  buy: (rewardId: string): Call => ({
    method: "POST",
    url: `/api/v1/tasks/rewards/${rewardId}/purchases`,
  }),
  purchases: (status?: string): Call => ({
    method: "GET",
    url: `/api/v1/tasks/purchases${status === undefined ? "" : `?status=${status}`}`,
  }),
  give: (purchaseId: string): Call => ({
    method: "PUT",
    url: `/api/v1/tasks/purchases/${purchaseId}/given`,
  }),
  turnDown: (purchaseId: string): Call => ({
    method: "PUT",
    url: `/api/v1/tasks/purchases/${purchaseId}/turned-down`,
  }),
  adjust: (memberId: string, amount: number): Call => ({
    method: "POST",
    url: `/api/v1/tasks/points/${memberId}/adjustments`,
    payload: { amount, reason: "Helped out" },
  }),
  history: (memberId: string): Call => ({
    method: "GET",
    url: `/api/v1/tasks/points/${memberId}/history`,
  }),
  totals: (): Call => ({ method: "GET", url: "/api/v1/tasks/points" }),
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
    payload: { permissions: { [TASKS_MODULE_KEY]: permission } },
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
  return page.notifications.filter((each) => each.moduleKey === TASKS_MODULE_KEY);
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
  family: TasksFamily;
  parent: SignedInTestMember;
  other: SignedInTestMember;
  child: SignedInTestMember;
  reward: Reward;
}> {
  const family = await tasksFamily();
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

describe("rewards", () => {
  it("are made, changed, switched off and deleted by a Parent", async () => {
    const family = await tasksFamily();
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
          type: "tasks.reward-purchase-waiting",
          itemId: purchase.id,
          titleKey: "notifications.rewardPurchaseWaiting.title",
          bodyKey: "notifications.rewardPurchaseWaiting.body",
          params: { memberName: "Kid", rewardName: "Ice cream", points: 20, count: 20 },
          link: "/tasks/rewards",
        }),
      ]);
    }
    expect(await notificationsOf(family, child)).toEqual([]);

    await answered(call(family, other, calls.give(purchase.id)));

    for (const each of [parent, other]) expect(await notificationsOf(family, each)).toEqual([]);
    expect(await notificationsOf(family, child)).toEqual([
      expect.objectContaining({
        type: "tasks.purchase-given",
        itemId: purchase.id,
        titleKey: "notifications.purchaseGiven.title",
        bodyKey: "notifications.purchaseGiven.body",
        params: { rewardName: "Ice cream" },
        link: "/tasks/rewards",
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
        type: "tasks.purchase-turned-down",
        itemId: purchase.id,
        titleKey: "notifications.purchaseTurnedDown.title",
        bodyKey: "notifications.purchaseTurnedDown.body",
        params: { rewardName: "Ice cream", points: 20, count: 20 },
        link: "/tasks/rewards",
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
