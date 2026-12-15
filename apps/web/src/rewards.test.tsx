import {
  changeRewardSchema,
  problemTypes,
  purchaseChangedEvent,
  rewardChangedEvent,
  type Member,
  type Permission,
  type PointsEntry,
  type Purchase,
  type Reward,
} from "@nothomealone/contracts";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { modulesQueryKey } from "./api/modules.ts";
import { purchasesQueryKey, rewardsQueryKey } from "./api/rewards.ts";
import { surfaces } from "./surfaces.ts";
import { rewardsSurface } from "./surfaces/rewards/rewards-surface.tsx";
import { problem, renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
});

const ANNA = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const BEN = "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f";
const CINEMA = "5a0b1c2d-3e4f-4a5b-8c6d-7e8f9a0b1c2d";
const ICE_CREAM = "6b1c2d3e-4f5a-4b6c-9d7e-8f9a0b1c2d3e";
const CAMPING = "7c2d3e4f-5a6b-4c7d-8e8f-9a0b1c2d3e4f";
const PURCHASE_ONE = "8d3e4f5a-6b7c-4d8e-9f9a-0b1c2d3e4f5a";
const PURCHASE_TWO = "9e4f5a6b-7c8d-4e9f-8a0b-1c2d3e4f5a6b";
const PURCHASE_THREE = "af5a6b7c-8d9e-4fa0-9b1c-2d3e4f5a6b7c";
const ENTRY_ONE = "72d0b485-93a4-4c23-9465-708192a3b4c5";
const ENTRY_TWO = "83e1c596-a4b5-4d34-a576-8192a3b4c5d6";
const AT = "2026-12-12T10:00:00.000Z";

const member = (id: string, displayName: string, role: Member["role"]): Member => ({
  id,
  username: displayName.toLowerCase(),
  displayName,
  role,
  isAdmin: role === "parent",
  state: "active",
  colour: "green",
  avatarUrl: null,
  birthday: null,
});

const members: readonly Member[] = [member(ANNA, "Anna", "parent"), member(BEN, "Ben", "child")];

const reward = (overrides: Partial<Reward> = {}): Reward => ({
  id: CINEMA,
  name: "Cinema trip",
  description: "A film of your choice",
  cost: 50,
  active: true,
  createdBy: ANNA,
  createdAt: AT,
  ...overrides,
});

const iceCream = (overrides: Partial<Reward> = {}) =>
  reward({ id: ICE_CREAM, name: "Ice cream", description: "", cost: 20, ...overrides });

const purchase = (overrides: Partial<Purchase> = {}): Purchase => ({
  id: PURCHASE_ONE,
  rewardId: ICE_CREAM,
  rewardName: "Ice cream",
  points: 20,
  memberId: BEN,
  status: "waiting",
  boughtAt: AT,
  ...overrides,
});

const decided = (status: "given" | "turned-down", overrides: Partial<Purchase> = {}) =>
  purchase({ status, decidedBy: ANNA, decidedAt: AT, ...overrides });

const asBen = {
  id: BEN,
  username: "ben",
  displayName: "Ben",
  role: "child",
  isAdmin: false,
} as const;

/** Tasks and Rewards, which requires it, with the member's permission; Rewards on unless told. */
function platform(
  permission: Permission = "edit",
  signedIn: Parameters<typeof signedInAs>[0] = {},
  rewardsOn = true,
): ApiRoutes {
  return {
    "GET /api/v1/session": () => signedInAs(signedIn),
    "GET /api/v1/modules": () => ({
      modules: [
        { key: "tasks", on: true, requires: [], permission },
        { key: "rewards", on: rewardsOn, requires: ["tasks"], permission },
      ],
    }),
    "GET /api/v1/members": () => ({ members }),
  };
}

/** Ben's own total, which is all a Child's totals hold. */
const benTotal = (points: number) => () => ({
  totals: [{ memberId: BEN, displayName: "Ben", points }],
});

/** Anna's and Ben's totals, as a Parent sees them. */
const familyTotals = () => ({
  totals: [
    { memberId: ANNA, displayName: "Anna", points: 100 },
    { memberId: BEN, displayName: "Ben", points: 30 },
  ],
});

const noContent = () => new Response(null, { status: 204 });

/** The rows of the list a section's heading names. */
async function rowsOf(name: string) {
  const list = await screen.findByRole("list", { name });
  return within(list)
    .getAllByRole("listitem")
    .map((row) => within(row));
}

describe("the rewards page", () => {
  it("is linked from the tasks screen", async () => {
    stubApi({
      ...platform("view", asBen),
      "GET /api/v1/tasks": () => ({ tasks: [], nextCursor: null }),
    });
    renderApp("/tasks", surfaces);
    // The navigation leads there too; this is the tasks screen's own link.
    await waitFor(() => {
      expect(
        within(screen.getByRole("main")).getByRole("link", { name: "Rewards" }),
      ).toHaveAttribute("href", "/rewards");
    });
  });

  it("is in the navigation while Rewards is on", async () => {
    stubApi(platform("view", asBen));
    renderApp("/", surfaces);

    const nav = await screen.findByRole("navigation", { name: "Main" });
    expect(await within(nav).findByRole("link", { name: "Rewards" })).toHaveAttribute(
      "href",
      "/rewards",
    );
  });

  it("is not in the navigation while Rewards is off", async () => {
    stubApi(platform("view", asBen, false));
    const { queryClient } = renderApp("/", surfaces);

    const nav = await screen.findByRole("navigation", { name: "Main" });
    await waitFor(() => {
      expect(queryClient.getQueryState(modulesQueryKey)?.status).toBe("success");
    });
    expect(within(nav).getByRole("link", { name: "Tasks" })).toBeVisible();
    expect(within(nav).queryByRole("link", { name: "Rewards" })).toBeNull();
  });

  it("says Rewards is switched off while it is", async () => {
    stubApi(platform("view", asBen, false));
    renderApp("/rewards", surfaces);

    expect(await screen.findByRole("heading", { name: "Rewards is switched off" })).toBeVisible();
  });

  it("is reached from its old address, keeping its search", async () => {
    stubApi({
      ...platform("view", asBen),
      "GET /api/v1/rewards/points": benTotal(0),
      "GET /api/v1/rewards": () => ({ rewards: [] }),
      "GET /api/v1/rewards/purchases": () => ({ purchases: [] }),
    });
    const { router } = renderApp("/tasks/rewards?from=bookmark", surfaces);

    expect(await screen.findByRole("heading", { level: 1, name: "Rewards" })).toBeVisible();
    expect(router.state.location.pathname).toBe("/rewards");
    expect(router.state.location.search).toEqual({ from: "bookmark" });
  });
});

describe("the rewards as a Child", () => {
  it("shows the active rewards and the Child's total, Buy greyed out where it falls short", async () => {
    stubApi({
      ...platform("view", asBen),
      "GET /api/v1/rewards/points": benTotal(30),
      // The server lists a Child the active rewards alone; one switched off stays hidden anyway.
      "GET /api/v1/rewards": () => ({
        rewards: [reward(), reward({ id: CAMPING, name: "Camping", active: false }), iceCream()],
      }),
      "GET /api/v1/rewards/purchases": () => ({ purchases: [] }),
    });
    renderApp("/rewards", surfaces);

    expect(await screen.findByRole("heading", { level: 1, name: "Rewards" })).toBeVisible();
    expect(await screen.findByText("You have 30 points")).toBeVisible();
    const [cinema, ice] = await rowsOf("Rewards to buy");
    expect(screen.getByRole("list", { name: "Rewards to buy" }).children).toHaveLength(2);
    expect(cinema!.getByText("Cinema trip")).toBeVisible();
    expect(cinema!.getByText("A film of your choice")).toBeVisible();
    expect(cinema!.getByText("50 points")).toBeVisible();
    expect(cinema!.getByRole("button", { name: "Buy" })).toBeDisabled();
    expect(cinema!.getByText("20 more points needed")).toBeVisible();
    expect(ice!.getByText("Ice cream")).toBeVisible();
    expect(ice!.getByRole("button", { name: "Buy" })).toBeEnabled();
    expect(screen.queryByText("Camping")).toBeNull();

    expect(await screen.findByText("You haven't bought a reward yet.")).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Manage rewards" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Waiting to hand over" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add reward" })).toBeNull();
  });

  it("buys a reward once the Child confirms, and lists the purchase as waiting", async () => {
    let total = 30;
    let purchases: Purchase[] = [];
    const calls = stubApi({
      ...platform("view", asBen),
      "GET /api/v1/rewards/points": () => benTotal(total)(),
      "GET /api/v1/rewards": () => ({ rewards: [iceCream()] }),
      "GET /api/v1/rewards/purchases": () => ({ purchases }),
      [`POST /api/v1/rewards/${ICE_CREAM}/purchases`]: () => {
        total = 10;
        purchases = [purchase()];
        return Response.json(purchase(), { status: 201 });
      },
    });
    const { user } = renderApp("/rewards", surfaces);

    const [ice] = await rowsOf("Rewards to buy");
    await user.click(ice!.getByRole("button", { name: "Buy" }));
    const dialog = await screen.findByRole("dialog", { name: "Buy this reward?" });
    expect(dialog).toHaveAccessibleDescription(
      "“Ice cream” costs 20 points, which come off your total now.",
    );
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(calls.some((call) => call.method === "POST")).toBe(false);

    await user.click(ice!.getByRole("button", { name: "Buy" }));
    await user.click(
      within(await screen.findByRole("dialog", { name: "Buy this reward?" })).getByRole("button", {
        name: "Buy",
      }),
    );
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(await screen.findByText("The reward is bought")).toBeVisible();
    expect(screen.getByText("A Parent hands it over soon.")).toBeVisible();
    expect(calls.filter((call) => call.method === "POST").map((call) => call.path)).toEqual([
      `/api/v1/rewards/${ICE_CREAM}/purchases`,
    ]);
    expect(await screen.findByText("You have 10 points")).toBeVisible();
    const [bought] = await rowsOf("My purchases");
    expect(bought!.getByText("Ice cream")).toBeVisible();
    expect(bought!.getByText("Waiting")).toBeVisible();
  });

  it.each([
    [problemTypes.notEnoughPoints, "You don't have enough points for this reward."],
    [problemTypes.rewardSwitchedOff, "This reward is switched off, so it can't be bought."],
  ])("says why a purchase was refused: %s", async (type, message) => {
    let rewards = [iceCream()];
    stubApi({
      ...platform("view", asBen),
      "GET /api/v1/rewards/points": benTotal(30),
      "GET /api/v1/rewards": () => ({ rewards }),
      "GET /api/v1/rewards/purchases": () => ({ purchases: [] }),
      [`POST /api/v1/rewards/${ICE_CREAM}/purchases`]: () => {
        // Switched off, or out of reach, meanwhile: it leaves the list the refetch brings.
        rewards = [];
        return problem(type, 409);
      },
    });
    const { user } = renderApp("/rewards", surfaces);

    const [ice] = await rowsOf("Rewards to buy");
    await user.click(ice!.getByRole("button", { name: "Buy" }));
    const dialog = await screen.findByRole("dialog", { name: "Buy this reward?" });
    await user.click(within(dialog).getByRole("button", { name: "Buy" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(message);
    expect(await screen.findByText("There are no rewards to buy yet.")).toBeVisible();
    expect(within(dialog).getByRole("alert")).toHaveTextContent(message);
  });

  it("lists the Child's purchases with their status, newest first", async () => {
    stubApi({
      ...platform("view", asBen),
      "GET /api/v1/rewards/points": benTotal(0),
      "GET /api/v1/rewards": () => ({ rewards: [] }),
      "GET /api/v1/rewards/purchases": () => ({
        purchases: [
          purchase(),
          decided("given", { id: PURCHASE_TWO, rewardName: "Cinema trip", points: 50 }),
          decided("turned-down", {
            id: PURCHASE_THREE,
            rewardId: undefined,
            rewardName: "Camping",
          }),
        ],
      }),
    });
    renderApp("/rewards", surfaces);

    expect(await screen.findByText("There are no rewards to buy yet.")).toBeVisible();
    const [waiting, given, turnedDown] = await rowsOf("My purchases");
    expect(waiting!.getByText("Ice cream")).toBeVisible();
    expect(waiting!.getByText("Waiting")).toBeVisible();
    expect(waiting!.getByText("20 points")).toBeVisible();
    expect(waiting!.getByText(/^Bought Dec 12, 2026/)).toBeVisible();
    expect(given!.getByText("Cinema trip")).toBeVisible();
    expect(given!.getByText("Given")).toBeVisible();
    expect(given!.getByText("50 points")).toBeVisible();
    expect(turnedDown!.getByText("Camping")).toBeVisible();
    expect(turnedDown!.getByText("Turned down")).toBeVisible();
  });
});

describe("the rewards as a Parent", () => {
  it("marks switched-off rewards off, and keeps them out of the rewards to buy", async () => {
    stubApi({
      ...platform("edit"),
      "GET /api/v1/rewards/points": familyTotals,
      "GET /api/v1/rewards": () => ({
        rewards: [reward({ id: CAMPING, name: "Camping", active: false }), iceCream()],
      }),
      "GET /api/v1/rewards/purchases": () => ({ purchases: [] }),
    });
    renderApp("/rewards", surfaces);

    expect(await screen.findByText("You have 100 points")).toBeVisible();
    const shop = await rowsOf("Rewards to buy");
    expect(shop).toHaveLength(1);
    expect(shop[0]!.getByText("Ice cream")).toBeVisible();
    const [camping, ice] = await rowsOf("Manage rewards");
    expect(camping!.getByText("Camping")).toBeVisible();
    expect(camping!.getByText("Off")).toBeVisible();
    expect(camping!.getByRole("button", { name: "Switch on" })).toBeVisible();
    expect(ice!.queryByText("Off")).toBeNull();
    expect(ice!.getByRole("button", { name: "Switch off" })).toBeVisible();
    expect(await screen.findByText("No purchase is waiting.")).toBeVisible();
  });

  it("adds a reward, its name and cost required", async () => {
    let rewards: Reward[] = [];
    const calls = stubApi({
      ...platform("edit"),
      "GET /api/v1/rewards/points": familyTotals,
      "GET /api/v1/rewards": () => ({ rewards }),
      "GET /api/v1/rewards/purchases": () => ({ purchases: [] }),
      "POST /api/v1/rewards": () => {
        rewards = [iceCream({ cost: 15 })];
        return Response.json(rewards[0], { status: 201 });
      },
    });
    const { user } = renderApp("/rewards", surfaces);

    await user.click(await screen.findByRole("button", { name: "Add reward" }));
    const dialog = await screen.findByRole("dialog", { name: "New reward" });
    await user.click(within(dialog).getByRole("button", { name: "Add the reward" }));
    expect(within(dialog).getByRole("textbox", { name: "Name" })).toHaveAccessibleDescription(
      "Enter the reward's name.",
    );
    const cost = within(dialog).getByRole("spinbutton", { name: "Cost in points" });
    expect(cost).toHaveAccessibleDescription("Enter a whole number from 1 to 10,000.");
    expect(calls.some((call) => call.method === "POST")).toBe(false);

    await user.type(within(dialog).getByRole("textbox", { name: "Name" }), " Ice cream ");
    await user.type(cost, "15");
    await user.click(within(dialog).getByRole("button", { name: "Add the reward" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      name: "Ice cream",
      cost: 15,
    });
    const [ice] = await rowsOf("Manage rewards");
    expect(ice!.getByText("15 points")).toBeVisible();
  });

  it("edits a reward, sending only what changed, and switches it off and on", async () => {
    let shown = iceCream();
    const calls = stubApi({
      ...platform("edit"),
      "GET /api/v1/rewards/points": familyTotals,
      "GET /api/v1/rewards": () => ({ rewards: [shown] }),
      "GET /api/v1/rewards/purchases": () => ({ purchases: [] }),
      [`PATCH /api/v1/rewards/${ICE_CREAM}`]: (call) => {
        const change = changeRewardSchema.parse(call.body);
        shown = {
          ...shown,
          cost: change.cost ?? shown.cost,
          active: change.active ?? shown.active,
        };
        return shown;
      },
    });
    const { user } = renderApp("/rewards", surfaces);

    const [ice] = await rowsOf("Manage rewards");
    await user.click(ice!.getByRole("button", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit the reward" });
    const cost = within(dialog).getByRole("spinbutton", { name: "Cost in points" });
    expect(cost).toHaveValue(20);
    await user.clear(cost);
    await user.type(cost, "25");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(
      await within(screen.getByRole("list", { name: "Manage rewards" })).findByText("25 points"),
    ).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Switch off" }));
    expect(
      await within(screen.getByRole("list", { name: "Manage rewards" })).findByText("Off"),
    ).toBeVisible();
    await waitFor(() => {
      expect(screen.queryByRole("list", { name: "Rewards to buy" })).toBeNull();
    });
    await user.click(screen.getByRole("button", { name: "Switch on" }));
    expect(await screen.findByRole("button", { name: "Switch off" })).toBeVisible();

    expect(calls.filter((call) => call.method === "PATCH").map((call) => call.body)).toEqual([
      { cost: 25 },
      { active: false },
      { active: true },
    ]);
  });

  it("deletes a reward once the Parent confirms", async () => {
    let rewards = [iceCream()];
    const calls = stubApi({
      ...platform("edit"),
      "GET /api/v1/rewards/points": familyTotals,
      "GET /api/v1/rewards": () => ({ rewards }),
      "GET /api/v1/rewards/purchases": () => ({ purchases: [] }),
      [`DELETE /api/v1/rewards/${ICE_CREAM}`]: () => {
        rewards = [];
        return noContent();
      },
    });
    const { user } = renderApp("/rewards", surfaces);

    const [ice] = await rowsOf("Manage rewards");
    await user.click(ice!.getByRole("button", { name: "Delete" }));
    const dialog = await screen.findByRole("dialog", { name: "Delete this reward?" });
    expect(dialog).toHaveAccessibleDescription(
      "“Ice cream” is deleted for everyone. Purchases already made stay. This can't be undone.",
    );
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);

    await user.click(ice!.getByRole("button", { name: "Delete" }));
    await user.click(
      within(await screen.findByRole("dialog", { name: "Delete this reward?" })).getByRole(
        "button",
        { name: "Delete the reward" },
      ),
    );
    expect(
      await screen.findByText("No rewards yet. Add one for the family to buy with their points."),
    ).toBeVisible();
    expect(calls.filter((call) => call.method === "DELETE").map((call) => call.path)).toEqual([
      `/api/v1/rewards/${ICE_CREAM}`,
    ]);
  });

  it("lists the Children's waiting purchases by buyer, and marks one given and turns one down", async () => {
    let waiting = [
      purchase(),
      purchase({ id: PURCHASE_TWO, rewardName: "Cinema trip", points: 50, rewardId: CINEMA }),
    ];
    const calls = stubApi({
      ...platform("edit"),
      "GET /api/v1/rewards/points": familyTotals,
      "GET /api/v1/rewards": () => ({ rewards: [] }),
      "GET /api/v1/rewards/purchases": (call) =>
        call.query.get("status") === "waiting" ? { purchases: waiting } : { purchases: [] },
      [`PUT /api/v1/rewards/purchases/${PURCHASE_ONE}/given`]: () => {
        waiting = waiting.filter((entry) => entry.id !== PURCHASE_ONE);
        return decided("given");
      },
      [`PUT /api/v1/rewards/purchases/${PURCHASE_TWO}/turned-down`]: () => {
        waiting = [];
        return decided("turned-down", { id: PURCHASE_TWO });
      },
    });
    const { user } = renderApp("/rewards", surfaces);

    const [ice, cinema] = await rowsOf("Waiting to hand over");
    expect(ice!.getByText("Ice cream")).toBeVisible();
    expect(ice!.getByText("20 points")).toBeVisible();
    expect(await ice!.findByText(/^Ben, Dec 12, 2026/)).toBeVisible();
    expect(cinema!.getByText("Cinema trip")).toBeVisible();

    await user.click(ice!.getByRole("button", { name: "Mark given" }));
    expect(await screen.findByText("The reward is marked given")).toBeVisible();
    await waitFor(async () => {
      expect(await rowsOf("Waiting to hand over")).toHaveLength(1);
    });
    const [left] = await rowsOf("Waiting to hand over");
    await user.click(left!.getByRole("button", { name: "Turn down" }));
    expect(await screen.findByText("No purchase is waiting.")).toBeVisible();

    expect(calls.filter((call) => call.method === "PUT").map((call) => call.path)).toEqual([
      `/api/v1/rewards/purchases/${PURCHASE_ONE}/given`,
      `/api/v1/rewards/purchases/${PURCHASE_TWO}/turned-down`,
    ]);
    expect(
      calls
        .filter((call) => call.method === "GET" && call.path === "/api/v1/rewards/purchases")
        .some((call) => call.query.get("status") === "waiting"),
    ).toBe(true);
  });

  it("says when another Parent decided the purchase already, and refetches it", async () => {
    let decidedElsewhere = false;
    stubApi({
      ...platform("edit"),
      "GET /api/v1/rewards/points": familyTotals,
      "GET /api/v1/rewards": () => ({ rewards: [] }),
      "GET /api/v1/rewards/purchases": (call) =>
        call.query.get("status") === "waiting" && !decidedElsewhere
          ? { purchases: [purchase()] }
          : { purchases: [] },
      [`PUT /api/v1/rewards/purchases/${PURCHASE_ONE}/turned-down`]: () => {
        decidedElsewhere = true;
        return problem(problemTypes.purchaseAlreadyDecided, 409);
      },
    });
    const { user } = renderApp("/rewards", surfaces);

    const [ice] = await rowsOf("Waiting to hand over");
    await user.click(ice!.getByRole("button", { name: "Turn down" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Someone already gave this purchase or turned it down.",
    );
    // The purchase is refetched, so its row leaves, and the message stays.
    expect(await screen.findByText("No purchase is waiting.")).toBeVisible();
    expect(screen.getByRole("alert")).toBeVisible();
  });

  it("says when only a Parent may answer a purchase", async () => {
    stubApi({
      ...platform("edit"),
      "GET /api/v1/rewards/points": familyTotals,
      "GET /api/v1/rewards": () => ({ rewards: [] }),
      "GET /api/v1/rewards/purchases": (call) =>
        call.query.get("status") === "waiting" ? { purchases: [purchase()] } : { purchases: [] },
      [`PUT /api/v1/rewards/purchases/${PURCHASE_ONE}/given`]: () =>
        problem(problemTypes.forbidden, 403),
    });
    const { user } = renderApp("/rewards", surfaces);

    const [ice] = await rowsOf("Waiting to hand over");
    await user.click(ice!.getByRole("button", { name: "Mark given" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Only a Parent can do that.");
  });
});

describe("the points history of rewards", () => {
  it("shows a reward bought and a reward refunded, with the reward's name", async () => {
    const entry = (overrides: Partial<PointsEntry>): PointsEntry => ({
      id: ENTRY_ONE,
      memberId: BEN,
      kind: "reward-bought",
      amount: -20,
      purchaseId: PURCHASE_ONE,
      rewardName: "Ice cream",
      byMemberId: BEN,
      createdAt: AT,
      ...overrides,
    });
    stubApi({
      ...platform("view", asBen),
      "GET /api/v1/rewards/points": benTotal(30),
      [`GET /api/v1/rewards/points/${BEN}/history`]: () => ({
        entries: [
          entry({ id: ENTRY_TWO, kind: "reward-refunded", amount: 20, byMemberId: ANNA }),
          entry({}),
        ],
        nextCursor: null,
      }),
    });
    renderApp("/rewards/points", surfaces);

    const history = await screen.findByRole("list", { name: "History" });
    const [refunded, bought] = within(history)
      .getAllByRole("listitem")
      .map((row) => within(row));
    expect(refunded!.getByText("Reward refunded")).toBeVisible();
    expect(refunded!.getByText("Ice cream")).toBeVisible();
    expect(refunded!.getByText("+20 points")).toBeVisible();
    expect(bought!.getByText("Reward bought")).toBeVisible();
    expect(bought!.getByText("Ice cream")).toBeVisible();
    expect(bought!.getByText("-20 points")).toBeVisible();
  });
});

describe("the live queries of rewards", () => {
  const base = { occurredAt: AT, sequence: 4 };

  it("refetches the rewards on reward-changed", () => {
    const queriesOf = rewardsSurface.liveQueries?.[rewardChangedEvent.type];
    expect(queriesOf?.({ ...base, type: rewardChangedEvent.type, rewardId: CINEMA })).toEqual([
      rewardsQueryKey,
    ]);
  });

  it("refetches every list of purchases on purchase-changed", () => {
    const queriesOf = rewardsSurface.liveQueries?.[purchaseChangedEvent.type];
    expect(
      queriesOf?.({
        ...base,
        type: purchaseChangedEvent.type,
        purchaseId: PURCHASE_ONE,
        memberId: BEN,
      }),
    ).toEqual([purchasesQueryKey]);
  });
});
