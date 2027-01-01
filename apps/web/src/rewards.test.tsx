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
  // The wide screen some tests play.
  vi.restoreAllMocks();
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
  customColour: null,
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
  // The tasks screen no longer links here: the navigation is the way in (tasks.test.tsx).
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

    expect(await screen.findByText("Rewards is switched off")).toBeVisible();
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

/** A screen 768px wide or more, where a form opens as a dialog rather than a sheet. */
function showWide() {
  const matchMedia = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((query) =>
    Object.assign(matchMedia(query), { matches: query === "(min-width: 768px)" }),
  );
}

/** Opens a reward's ⋯ menu, once its card shows, and picks one of its items. */
async function pickFromMenu(
  user: ReturnType<typeof renderApp>["user"],
  name: string,
  item: string,
) {
  await user.click(await screen.findByRole("button", { name: `More for ${name}` }));
  await user.click(await screen.findByRole("menuitem", { name: item }));
}

describe("the rewards header", () => {
  it("is the same on both tabs, with the Child's total, and leads from one tab to the other", async () => {
    stubApi({
      ...platform("view", asBen),
      "GET /api/v1/rewards/points": benTotal(30),
      "GET /api/v1/rewards": () => ({ rewards: [] }),
      "GET /api/v1/rewards/purchases": () => ({ purchases: [] }),
      [`GET /api/v1/rewards/points/${BEN}/history`]: () => ({ entries: [], nextCursor: null }),
    });
    const { user, router } = renderApp("/rewards", surfaces);

    expect(await screen.findByRole("heading", { level: 1, name: "Rewards" })).toBeVisible();
    expect(await screen.findByText("You have 30 points")).toBeVisible();
    const tabs = within(screen.getByRole("navigation", { name: "Rewards" }));
    expect(tabs.getByRole("link", { name: "Rewards" })).toHaveAttribute("aria-current", "page");
    await user.click(tabs.getByRole("link", { name: "Points" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/rewards/points");
    });
    expect(screen.getByRole("heading", { level: 1, name: "Rewards" })).toBeVisible();
    expect(screen.getByText("You have 30 points")).toBeVisible();
    expect(
      within(screen.getByRole("navigation", { name: "Rewards" })).getByRole("link", {
        name: "Points",
      }),
    ).toHaveAttribute("aria-current", "page");
  });
});

describe("the rewards as a Child", () => {
  it("shows the active rewards as cards, with Buy or the points still needed", async () => {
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

    const [cinema, ice] = await rowsOf("Rewards");
    expect(screen.getByRole("list", { name: "Rewards" }).children).toHaveLength(2);
    expect(cinema!.getByRole("heading", { name: "Cinema trip" })).toBeVisible();
    expect(cinema!.getByText("A film of your choice")).toBeVisible();
    expect(cinema!.getByText("50 points")).toBeInTheDocument();
    expect(cinema!.queryByRole("button", { name: "Buy" })).toBeNull();
    expect(await cinema!.findByText("20 more points needed")).toBeVisible();
    expect(ice!.getByRole("heading", { name: "Ice cream" })).toBeVisible();
    expect(ice!.getByRole("button", { name: "Buy" })).toBeEnabled();
    expect(screen.queryByText("Camping")).toBeNull();

    expect(await screen.findByText("Nothing bought yet")).toBeVisible();
    expect(
      screen.getByText("A reward you buy shows here, with whether it was handed over."),
    ).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Waiting to hand over" })).toBeNull();
    expect(screen.queryByRole("button", { name: "New reward" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^More for/ })).toBeNull();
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

    const [ice] = await rowsOf("Rewards");
    await user.click(await ice!.findByRole("button", { name: "Buy" }));
    // A confirm, at every width: only a Parent can turn a purchase back.
    const dialog = await screen.findByRole("dialog", { name: "Buy Ice cream?" });
    expect(dialog).toHaveAccessibleDescription(
      "It costs 20 points, which come off your total now. You'll have 10 left.",
    );
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(calls.some((call) => call.method === "POST")).toBe(false);

    await user.click(ice!.getByRole("button", { name: "Buy" }));
    await user.click(
      within(await screen.findByRole("dialog", { name: "Buy Ice cream?" })).getByRole("button", {
        name: "Buy for 20 points",
      }),
    );
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(await screen.findByText("Ice cream bought. A Parent hands it over soon.")).toBeVisible();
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

    const [ice] = await rowsOf("Rewards");
    await user.click(await ice!.findByRole("button", { name: "Buy" }));
    const dialog = await screen.findByRole("dialog", { name: "Buy Ice cream?" });
    await user.click(within(dialog).getByRole("button", { name: "Buy for 20 points" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(message);
    expect(await screen.findByText("No rewards to buy yet")).toBeVisible();
    expect(screen.getByText("A Parent adds the rewards. Your points wait for them.")).toBeVisible();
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

    // A Child's total shows at 0 too: it is what they spend.
    expect(await screen.findByText("You have 0 points")).toBeVisible();
    expect(await screen.findByText("No rewards to buy yet")).toBeVisible();
    const [waiting, given, turnedDown] = await rowsOf("My purchases");
    expect(waiting!.getByText("Ice cream")).toBeVisible();
    expect(waiting!.getByText("Waiting")).toBeVisible();
    expect(waiting!.getByText(/^Bought Dec 12, 2026.* · 20 points$/)).toBeVisible();
    expect(given!.getByText("Cinema trip")).toBeVisible();
    expect(given!.getByText("Given")).toBeVisible();
    expect(given!.getByText(/ · 50 points$/)).toBeVisible();
    expect(turnedDown!.getByText("Camping")).toBeVisible();
    expect(turnedDown!.getByText("Turned down")).toBeVisible();
    expect(turnedDown!.getByText(/ · 20 points given back$/)).toBeVisible();
  });
});

describe("the rewards' states", () => {
  it("shows skeletons while the rewards load", async () => {
    stubApi({
      ...platform("view", asBen),
      "GET /api/v1/rewards/points": benTotal(30),
      "GET /api/v1/rewards": () => new Promise(() => undefined),
      "GET /api/v1/rewards/purchases": () => ({ purchases: [] }),
    });
    renderApp("/rewards", surfaces);

    const rewards = await screen.findByRole("region", { name: "Rewards" });
    expect(within(rewards).getByRole("status", { name: "Loading…" })).toBeVisible();
  });

  it("says when the rewards couldn't be loaded, and tries again", async () => {
    let failing = true;
    stubApi({
      ...platform("view", asBen),
      "GET /api/v1/rewards/points": benTotal(30),
      // Not found, which isn't tried again on, so the failure shows at once.
      "GET /api/v1/rewards": () =>
        failing ? problem("/problems/not-found", 404) : { rewards: [iceCream()] },
      "GET /api/v1/rewards/purchases": () => ({ purchases: [] }),
    });
    const { user } = renderApp("/rewards", surfaces);

    const failed = await within(await screen.findByRole("region", { name: "Rewards" })).findByRole(
      "alert",
    );
    expect(failed).toHaveTextContent("The rewards couldn't be loaded.");
    expect(failed).toHaveTextContent("Check your connection, then try again.");
    failing = false;
    await user.click(within(failed).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "Ice cream" })).toBeVisible();
  });

  it("says when the purchases couldn't be loaded", async () => {
    stubApi({
      ...platform("view", asBen),
      "GET /api/v1/rewards/points": benTotal(30),
      "GET /api/v1/rewards": () => ({ rewards: [] }),
      "GET /api/v1/rewards/purchases": () => problem("/problems/not-found", 404),
    });
    renderApp("/rewards", surfaces);

    const purchases = await screen.findByRole("region", { name: "My purchases" });
    expect(await within(purchases).findByRole("alert")).toHaveTextContent(
      "The purchases couldn't be loaded.",
    );
  });
});

describe("the rewards as a Parent", () => {
  it("lists every reward, the switched-off ones last and marked off, with no total at 0 points", async () => {
    stubApi({
      ...platform("edit"),
      "GET /api/v1/rewards/points": () => ({
        totals: [
          { memberId: ANNA, displayName: "Anna", points: 0 },
          { memberId: BEN, displayName: "Ben", points: 30 },
        ],
      }),
      "GET /api/v1/rewards": () => ({
        rewards: [reward({ id: CAMPING, name: "Camping", active: false }), iceCream()],
      }),
      "GET /api/v1/rewards/purchases": () => ({ purchases: [] }),
    });
    renderApp("/rewards", surfaces);

    const [ice, camping] = await rowsOf("Rewards");
    expect(ice!.getByRole("heading", { name: "Ice cream" })).toBeVisible();
    expect(ice!.queryByText("Off")).toBeNull();
    expect(ice!.getByRole("button", { name: "More for Ice cream" })).toBeVisible();
    expect(camping!.getByRole("heading", { name: "Camping" })).toBeVisible();
    expect(camping!.getByText("Off")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Buy" })).toBeNull();
    expect(screen.getByRole("button", { name: "New reward" })).toBeVisible();

    expect(await screen.findByText("Nothing to hand over")).toBeVisible();
    expect(screen.getByText("Mark a reward given once it's handed over.")).toBeVisible();
    expect(screen.queryByText(/^You have/)).toBeNull();
    // A Parent's own purchases show only once they bought one.
    expect(screen.queryByRole("heading", { name: "My purchases" })).toBeNull();
  });

  it("shows a Parent's total once they have points, and their purchases once they bought one", async () => {
    stubApi({
      ...platform("edit"),
      "GET /api/v1/rewards/points": familyTotals,
      "GET /api/v1/rewards": () => ({ rewards: [iceCream()] }),
      "GET /api/v1/rewards/purchases": (call) =>
        call.query.get("status") === "waiting"
          ? { purchases: [] }
          : { purchases: [decided("given", { memberId: ANNA }), purchase()] },
    });
    renderApp("/rewards", surfaces);

    expect(await screen.findByText("You have 100 points")).toBeVisible();
    const mine = await rowsOf("My purchases");
    expect(mine).toHaveLength(1);
    expect(mine[0]!.getByText("Given")).toBeVisible();
  });

  it("offers a new reward from the empty list", async () => {
    stubApi({
      ...platform("edit"),
      "GET /api/v1/rewards/points": familyTotals,
      "GET /api/v1/rewards": () => ({ rewards: [] }),
      "GET /api/v1/rewards/purchases": () => ({ purchases: [] }),
    });
    const { user } = renderApp("/rewards", surfaces);

    expect(await screen.findByText("No rewards yet")).toBeVisible();
    expect(screen.getByText("Add one for the family to buy with their points.")).toBeVisible();
    // The header's and the empty list's.
    const buttons = screen.getAllByRole("button", { name: "New reward" });
    expect(buttons).toHaveLength(2);
    await user.click(buttons[1]!);
    expect(await screen.findByRole("dialog", { name: "New reward" })).toBeVisible();
  });

  it("adds a reward in a sheet on a phone, its name and cost required", async () => {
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

    await screen.findByText("No rewards yet");
    await user.click(screen.getAllByRole("button", { name: "New reward" })[0]!);
    const sheet = await screen.findByRole("dialog", { name: "New reward" });
    expect(sheet.querySelector("[data-vaul-handle]")).not.toBeNull();
    // Whether it can be bought is a change of a reward that is there; a new one can.
    expect(within(sheet).queryByRole("switch")).toBeNull();
    await user.click(within(sheet).getByRole("button", { name: "Add the reward" }));
    expect(within(sheet).getByRole("textbox", { name: "Name" })).toHaveAccessibleDescription(
      "Enter the reward's name.",
    );
    const cost = within(sheet).getByRole("spinbutton", { name: "Cost" });
    expect(cost).toHaveAccessibleDescription("Enter a whole number from 1 to 10,000.");
    expect(within(sheet).getByText("points")).toBeVisible();
    expect(calls.some((call) => call.method === "POST")).toBe(false);

    await user.type(within(sheet).getByRole("textbox", { name: "Name" }), " Ice cream ");
    await user.type(cost, "15");
    expect(cost).toHaveAccessibleDescription("From 1 to 10,000.");
    const picker = within(sheet).getByRole("radiogroup", { name: /^Emoji/ });
    expect(within(picker).getByRole("radio", { name: "No emoji" })).toBeChecked();
    await user.click(within(picker).getByRole("radio", { name: "Ice cream" }));
    await user.click(within(sheet).getByRole("button", { name: "Add the reward" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(calls.find((call) => call.method === "POST")?.body).toEqual({
      name: "Ice cream",
      cost: 15,
      emoji: "🍦",
    });
    expect(await screen.findByText("Ice cream added.")).toBeVisible();
    const [ice] = await rowsOf("Rewards");
    expect(ice!.getByText("15 points")).toBeInTheDocument();
  });

  it("edits a reward in a dialog from 768px, sending only what changed", async () => {
    showWide();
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

    await pickFromMenu(user, "Ice cream", "Edit");
    const dialog = await screen.findByRole("dialog", { name: "Edit the reward" });
    expect(dialog.classList).toContain("w-form");
    expect(document.body.querySelector("[data-vaul-drawer]")).toBeNull();
    const form = within(dialog);
    const available = form.getByRole("switch", { name: /^Can be bought/ });
    expect(available).toBeChecked();
    const cost = form.getByRole("spinbutton", { name: "Cost" });
    expect(cost).toHaveValue(20);
    await user.clear(cost);
    await user.type(cost, "25");
    await user.click(available);
    const actions = form.getAllByRole("button").slice(-2);
    expect(actions.map((button) => button.textContent)).toEqual(["Cancel", "Save changes"]);
    await user.click(form.getByRole("button", { name: "Save changes" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(await screen.findByText("Changes saved.")).toBeVisible();
    expect(calls.filter((call) => call.method === "PATCH").map((call) => call.body)).toEqual([
      { cost: 25, active: false },
    ]);
    const [ice] = await rowsOf("Rewards");
    expect(await ice!.findByText("Off")).toBeVisible();
  });

  it("shows a reward's emoji, and takes it off on edit", async () => {
    const calls = stubApi({
      ...platform("edit"),
      "GET /api/v1/rewards/points": familyTotals,
      "GET /api/v1/rewards": () => ({ rewards: [iceCream({ emoji: "🍦" })] }),
      "GET /api/v1/rewards/purchases": () => ({ purchases: [] }),
      [`PATCH /api/v1/rewards/${ICE_CREAM}`]: () => iceCream(),
    });
    const { user } = renderApp("/rewards", surfaces);

    const [ice] = await rowsOf("Rewards");
    expect(ice!.getByText("🍦")).toHaveAttribute("aria-hidden", "true");
    await pickFromMenu(user, "Ice cream", "Edit");
    const dialog = within(await screen.findByRole("dialog", { name: "Edit the reward" }));
    expect(dialog.getByRole("radio", { name: "Ice cream" })).toBeChecked();
    await user.click(dialog.getByRole("radio", { name: "No emoji" }));
    await user.click(dialog.getByRole("button", { name: "Save changes" }));
    await waitFor(() => {
      expect(calls.find((call) => call.method === "PATCH")?.body).toEqual({ emoji: "" });
    });
  });

  it("switches a reward off at once, with Undo in its toast, and on again", async () => {
    let shown = iceCream();
    const calls = stubApi({
      ...platform("edit"),
      "GET /api/v1/rewards/points": familyTotals,
      "GET /api/v1/rewards": () => ({ rewards: [shown] }),
      "GET /api/v1/rewards/purchases": () => ({ purchases: [] }),
      [`PATCH /api/v1/rewards/${ICE_CREAM}`]: (call) => {
        shown = { ...shown, active: changeRewardSchema.parse(call.body).active ?? shown.active };
        return shown;
      },
    });
    const { user } = renderApp("/rewards", surfaces);

    await pickFromMenu(user, "Ice cream", "Switch off");
    expect(await screen.findByText("Ice cream switched off.")).toBeVisible();
    const [ice] = await rowsOf("Rewards");
    expect(await ice!.findByText("Off")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => {
      expect(ice!.queryByText("Off")).toBeNull();
    });
    expect(calls.filter((call) => call.method === "PATCH").map((call) => call.body)).toEqual([
      { active: false },
      { active: true },
    ]);

    await pickFromMenu(user, "Ice cream", "Switch off");
    expect(await ice!.findByText("Off")).toBeVisible();
    await pickFromMenu(user, "Ice cream", "Switch on");
    expect(await screen.findByText("Ice cream switched on.")).toBeVisible();
    await waitFor(() => {
      expect(ice!.queryByText("Off")).toBeNull();
    });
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

    await pickFromMenu(user, "Ice cream", "Delete");
    const dialog = await screen.findByRole("dialog", { name: "Delete Ice cream?" });
    expect(dialog).toHaveAccessibleDescription(
      "It's deleted for everyone. Purchases already made stay. This can't be undone.",
    );
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);

    await pickFromMenu(user, "Ice cream", "Delete");
    await user.click(
      within(await screen.findByRole("dialog", { name: "Delete Ice cream?" })).getByRole("button", {
        name: "Delete the reward",
      }),
    );
    expect(await screen.findByText("Ice cream deleted.")).toBeVisible();
    expect(await screen.findByText("No rewards yet")).toBeVisible();
    expect(calls.filter((call) => call.method === "DELETE").map((call) => call.path)).toEqual([
      `/api/v1/rewards/${ICE_CREAM}`,
    ]);
  });

  it("buys a reward from its menu, given at once", async () => {
    stubApi({
      ...platform("edit"),
      "GET /api/v1/rewards/points": familyTotals,
      "GET /api/v1/rewards": () => ({ rewards: [iceCream()] }),
      "GET /api/v1/rewards/purchases": () => ({ purchases: [] }),
      [`POST /api/v1/rewards/${ICE_CREAM}/purchases`]: () =>
        Response.json(decided("given", { memberId: ANNA }), { status: 201 }),
    });
    const { user } = renderApp("/rewards", surfaces);

    await screen.findByText("You have 100 points");
    await pickFromMenu(user, "Ice cream", "Buy");
    const dialog = await screen.findByRole("dialog", { name: "Buy Ice cream?" });
    await user.click(within(dialog).getByRole("button", { name: "Buy for 20 points" }));
    expect(await screen.findByText("Ice cream bought.")).toBeVisible();
  });

  it("lists the Children's waiting purchases by buyer, and gives one and turns one down once asked", async () => {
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
    expect(ice!.getByText("20 points")).toBeInTheDocument();
    expect(await ice!.findByText(/^Ben · Dec 12, 2026/)).toBeVisible();
    expect(cinema!.getByText("Cinema trip")).toBeVisible();

    // Neither answer can be changed later, so each asks first.
    await user.click(ice!.getByRole("button", { name: "Mark given" }));
    let dialog = await screen.findByRole("dialog", { name: "Mark the reward given?" });
    expect(dialog).toHaveAccessibleDescription(
      "Do this once Ben has it. It can't be changed later.",
    );
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(calls.some((call) => call.method === "PUT")).toBe(false);

    await user.click(ice!.getByRole("button", { name: "Mark given" }));
    dialog = await screen.findByRole("dialog", { name: "Mark the reward given?" });
    await user.click(within(dialog).getByRole("button", { name: "Mark given" }));
    expect(await screen.findByText("Ice cream marked given.")).toBeVisible();
    await waitFor(async () => {
      expect(await rowsOf("Waiting to hand over")).toHaveLength(1);
    });

    const [left] = await rowsOf("Waiting to hand over");
    await user.click(left!.getByRole("button", { name: "Turn down" }));
    dialog = await screen.findByRole("dialog", { name: "Turn down the purchase?" });
    expect(dialog).toHaveAccessibleDescription(
      "Ben gets the 50 points back. It can't be changed later.",
    );
    await user.click(within(dialog).getByRole("button", { name: "Turn down" }));
    expect(
      await screen.findByText("Cinema trip turned down. 50 points went back to Ben."),
    ).toBeVisible();
    expect(await screen.findByText("Nothing to hand over")).toBeVisible();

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
    const dialog = await screen.findByRole("dialog", { name: "Turn down the purchase?" });
    await user.click(within(dialog).getByRole("button", { name: "Turn down" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Someone already gave this purchase or turned it down.",
    );
    // The purchase is refetched, so its row leaves, and the dialog keeps the message.
    expect(await screen.findByText("Nothing to hand over")).toBeVisible();
    expect(within(dialog).getByRole("alert")).toBeVisible();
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
    const dialog = await screen.findByRole("dialog", { name: "Mark the reward given?" });
    await user.click(within(dialog).getByRole("button", { name: "Mark given" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Only a Parent can do that.",
    );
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
    expect(refunded!.getByText("Ice cream")).toBeVisible();
    expect(await refunded!.findByText(/^Reward refunded · Anna, /)).toBeVisible();
    expect(refunded!.getByText("+20 points")).toBeVisible();
    expect(bought!.getByText("Ice cream")).toBeVisible();
    expect(bought!.getByText(/^Reward bought · Ben, /)).toBeVisible();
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
