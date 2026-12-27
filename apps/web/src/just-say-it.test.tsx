import {
  problemTypes,
  type SentTo,
  type ShoppingList,
  type Suggestion,
} from "@nothomealone/contracts";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { WebSurface } from "./shell/surfaces.ts";
import {
  problem,
  renderApp,
  signedInAs,
  stubApi,
  type ApiCall,
  type ApiRoutes,
} from "./test-app.tsx";

const ANNA = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const TOMEK = "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f";
const WEEKLY = "2d8b6f30-4e5c-4d7e-8f10-2b3c4d5e6f70";
const PHARMACY = "3e9c7041-5f6d-4e8f-9021-3c4d5e6f7081";
const AT = "2026-12-22T10:00:00.000Z";
const SENTENCE = "dentist Monday at 5, buy milk, remind Tomek about the bins";

const dentist: Suggestion = {
  kind: "event",
  title: "Dentist",
  place: "",
  allDay: false,
  start: "2026-12-28T17:00",
  end: "2026-12-28T18:00",
  timeZone: "America/New_York",
  people: [],
};
const milk: Suggestion = { kind: "shopping-item", name: "Milk", quantity: 2, unit: "l" };
const bins: Suggestion = {
  kind: "task",
  title: "Take out the bins",
  dueDate: "2026-12-23",
  dueTime: null,
  person: { name: "tomek", memberId: TOMEK },
};

const list = (id: string, name: string, overrides: Partial<ShoppingList> = {}): ShoppingList => ({
  id,
  name,
  ownerId: ANNA,
  createdAt: AT,
  openItemCount: 0,
  boughtItemCount: 0,
  private: false,
  archivedAt: null,
  pinned: false,
  ...overrides,
});

const surface: WebSurface = {
  key: "tasks",
  navLabelKey: "tasks:name",
  navIcon: "list-checks",
  routes: () => [],
};
const people = [
  { memberId: ANNA, displayName: "Anna" },
  { memberId: TOMEK, displayName: "Tomek" },
];

const eventsPath = "/api/v1/calendar/events";
const tasksPath = "/api/v1/tasks";
const itemsPath = (listId: string) => `/api/v1/shopping-list/lists/${listId}/items`;

/** Answers an added item with what the contract asks for, from what was sent. */
const itemAdded = ({ body }: ApiCall) =>
  Response.json(
    {
      quantity: 1,
      unit: null,
      category: "other",
      note: null,
      ...z.record(z.string(), z.unknown()).parse(body),
      addedBy: ANNA,
      addedAt: AT,
      boughtBy: null,
      boughtAt: null,
    },
    { status: 201 },
  );

function open(suggestions: readonly Suggestion[], overrides: ApiRoutes = {}) {
  const calls = stubApi({
    "GET /api/v1/session": () => signedInAs(),
    "GET /api/v1/modules": () => ({
      modules: [{ key: "tasks", on: true, requires: [], permission: "edit" }],
    }),
    "GET /api/v1/just-say-it": () => ({
      available: true,
      kinds: ["event", "shopping-item", "task"],
      sentTo: { receiver: "claude", host: null },
      needsAdmin: false,
    }),
    "POST /api/v1/just-say-it": () => ({ suggestions }),
    "GET /api/v1/shopping-list/lists": () => ({
      lists: [list(PHARMACY, "Pharmacy"), list(WEEKLY, "Weekly shop", { pinned: true })],
    }),
    "GET /api/v1/calendar/participants": () => ({ participants: people }),
    "GET /api/v1/tasks/assignees": () => ({ assignees: people }),
    [`POST ${itemsPath(WEEKLY)}`]: itemAdded,
    [`POST ${itemsPath(PHARMACY)}`]: itemAdded,
    ...overrides,
  });
  return { calls, ...renderApp("/", [surface]) };
}

const field = () => screen.findByRole("textbox", { name: "Just say it" });

async function say(user: ReturnType<typeof open>["user"], sentence = SENTENCE) {
  await user.click(await field());
  await user.paste(sentence);
  await user.click(screen.getByRole("button", { name: "Suggest" }));
}

const posts = (calls: readonly ApiCall[]) =>
  calls.filter(({ method, path }) => method === "POST" && path !== "/api/v1/just-say-it");

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Just say it", () => {
  it("isn't shown while it isn't available", async () => {
    open([], {
      "GET /api/v1/just-say-it": () => ({
        available: false,
        kinds: [],
        sentTo: null,
        needsAdmin: false,
      }),
    });

    expect(await screen.findByRole("list", { name: "Your modules" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Just say it" })).not.toBeInTheDocument();
  });

  it("adds what is confirmed, and only then, each with what its form would send", async () => {
    const { calls, user } = open([dentist, milk, bins], {
      // Refused, as this is about what is sent.
      [`POST ${eventsPath}`]: () => problem(problemTypes.participantNotAllowed, 400),
      [`POST ${tasksPath}`]: () => problem(problemTypes.assigneeNotAllowed, 422),
    });
    expect(await screen.findByText(/^Goes to Claude\./)).toBeInTheDocument();
    await say(user);

    const dialog = await screen.findByRole("dialog", { name: "3 things to add" });
    expect(within(dialog).getByText(/^Monday, December 28, 5:00/)).toBeInTheDocument();
    expect(within(dialog).getByText("Milk, 2 l")).toBeInTheDocument();
    expect(await within(dialog).findByText("Weekly shop")).toBeInTheDocument();
    expect(posts(calls)).toEqual([]);

    await user.click(within(dialog).getByRole("button", { name: "Change Dentist" }));
    const title = within(dialog).getByRole("textbox", { name: "Title" });
    expect(title).toHaveFocus();
    await user.type(title, " with Tomek");
    await user.click(await within(dialog).findByRole("checkbox", { name: "Tomek" }));
    await user.click(within(dialog).getByRole("button", { name: "Add 3" }));

    await waitFor(() => {
      expect(posts(calls)).toHaveLength(3);
    });
    expect(posts(calls).map(({ path, body }) => [path, body])).toMatchObject([
      [
        eventsPath,
        {
          title: "Dentist with Tomek",
          place: "",
          allDay: false,
          start: "2026-12-28T17:00",
          end: "2026-12-28T18:00",
          timeZone: "America/New_York",
          participants: [TOMEK],
        },
      ],
      [itemsPath(WEEKLY), { name: "Milk", quantity: 2, unit: "l" }],
      [
        tasksPath,
        {
          title: "Take out the bins",
          assigneeId: TOMEK,
          dueDate: "2026-12-23",
          dueTime: null,
        },
      ],
    ]);
  });

  it("doesn't add one left out, then clears the sentence and says what was added", async () => {
    const { calls, user } = open([milk, { ...milk, name: "Eggs" }]);
    await say(user);
    await user.click(await screen.findByRole("button", { name: "Leave out Milk, 2 l" }));
    expect(screen.getByRole("button", { name: "Put back Milk, 2 l" })).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Add 1" }));

    expect(await screen.findByText("1 added: Eggs")).toBeInTheDocument();
    expect(posts(calls).map(({ body }) => body)).toMatchObject([{ name: "Eggs" }]);
    expect(await field()).toHaveValue("");
  });

  it("asks who an unknown name is before it can be added", async () => {
    const { calls, user } = open([{ ...bins, person: { name: "Kasia", memberId: null } }], {
      [`POST ${tasksPath}`]: () => problem(problemTypes.modulePermissionTooLow, 403),
    });
    await say(user);

    const who = await screen.findByRole("group", {
      name: "“Kasia” isn't in your family here. Who is it for?",
    });
    expect(screen.getByRole("button", { name: "Add 1" })).toBeDisabled();
    await user.click(await within(who).findByRole("button", { name: "Tomek" }));
    await user.click(screen.getByRole("button", { name: "Add 1" }));

    await waitFor(() => {
      expect(posts(calls).map(({ body }) => body)).toMatchObject([{ assigneeId: TOMEK }]);
    });
  });

  it("keeps one that fails with its reason, and tries only that one again", async () => {
    let archived = false;
    const { calls, user } = open([milk, { ...milk, name: "Eggs" }], {
      "GET /api/v1/shopping-list/lists": () => ({
        lists: [
          list(WEEKLY, "Weekly shop", { archivedAt: archived ? AT : null }),
          list(PHARMACY, "Pharmacy"),
        ],
      }),
      [`POST ${itemsPath(WEEKLY)}`]: (call) => {
        if (z.object({ name: z.string() }).parse(call.body).name === "Eggs") return itemAdded(call);
        archived = true;
        return problem(problemTypes.listArchived, 409);
      },
    });
    await say(user);
    await user.click(await screen.findByRole("button", { name: "Add 2" }));

    const dialog = await screen.findByRole("dialog", { name: "1 added, 1 left" });
    expect(
      within(dialog).getByText("Weekly shop was archived a moment ago. Choose another list."),
    ).toBeInTheDocument();
    expect(within(dialog).queryByText("Eggs, 2 l")).not.toBeInTheDocument();
    const again = within(dialog).getByRole("button", { name: "Try again" });
    expect(again).toBeDisabled();
    await user.selectOptions(within(dialog).getByRole("combobox", { name: "List" }), "Pharmacy");
    await user.click(again);

    expect(await screen.findByText("2 added: Eggs, Milk")).toBeInTheDocument();
    const [first, , second] = posts(calls);
    expect(posts(calls)).toHaveLength(3);
    expect(second).toMatchObject({ path: itemsPath(PHARMACY), body: first?.body });
  });

  it("drops the sentence once some are added, however the rest is closed", async () => {
    const { user } = open([milk, bins], {
      [`POST ${tasksPath}`]: () => problem(problemTypes.assigneeNotAllowed, 422),
    });
    await say(user);
    await user.click(await screen.findByRole("button", { name: "Add 2" }));
    const dialog = await screen.findByRole("dialog", { name: "1 added, 1 left" });
    await user.click(within(dialog).getByRole("button", { name: "Close" }));

    expect(await screen.findByText("1 added: Milk")).toBeInTheDocument();
    expect(await field()).toHaveValue("");
  });

  it("offers the last day once an event's end is moved past midnight", async () => {
    const { user } = open([dentist]);
    await say(user);
    await user.click(await screen.findByRole("button", { name: "Change Dentist" }));
    expect(screen.queryByLabelText("Last day")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("End time"), { target: { value: "01:00" } });
    fireEvent.change(screen.getByLabelText("Last day"), { target: { value: "2026-12-29" } });

    expect(screen.getByLabelText("Last day")).toHaveValue("2026-12-29");
    expect(screen.getByRole("button", { name: "Add 1" })).toBeEnabled();
  });

  it("keeps the sentence after a failure, and lets it be tried again once changed", async () => {
    const { user } = open([], {
      "POST /api/v1/just-say-it": () => problem(problemTypes.rateLimited, 429),
    });
    await say(user);

    expect(await screen.findByText("Too many tries. Wait a few minutes.")).toBeInTheDocument();
    expect(await field()).toHaveValue(SENTENCE);
    expect(screen.getByRole("button", { name: "Suggest" })).toBeDisabled();
    await user.type(await field(), "!");
    expect(screen.getByRole("button", { name: "Suggest" })).toBeEnabled();
  });

  it("sends nothing to a provider changed since, and says who reads it now", async () => {
    let sentTo: SentTo = { receiver: "home-network", host: null };
    const { calls, user } = open([], {
      "GET /api/v1/just-say-it": () => ({
        available: true,
        kinds: ["shopping-item"],
        sentTo,
        needsAdmin: false,
      }),
      "POST /api/v1/just-say-it": () => {
        sentTo = { receiver: "claude", host: null };
        return problem(problemTypes.aiProviderChanged, 409);
      },
    });
    await say(user);

    expect(await screen.findByText(/^Your sentence wasn't sent/)).toBeInTheDocument();
    expect(screen.getByText(/Goes to Claude\./)).toBeInTheDocument();
    expect(await field()).toHaveValue(SENTENCE);
    await user.click(screen.getByRole("button", { name: "Suggest" }));
    await waitFor(() => {
      expect(calls.filter(({ method }) => method === "POST").map(({ body }) => body)).toEqual([
        { sentence: SENTENCE, sentTo: { receiver: "home-network", host: null } },
        { sentence: SENTENCE, sentTo: { receiver: "claude", host: null } },
      ]);
    });
  });

  it("keeps the sentence once it is turned off, until the field is emptied", async () => {
    let available = true;
    const { user } = open([], {
      "GET /api/v1/just-say-it": () => ({
        available,
        kinds: available ? ["shopping-item"] : [],
        sentTo: available ? { receiver: "claude", host: null } : null,
        needsAdmin: false,
      }),
      "POST /api/v1/just-say-it": () => {
        available = false;
        return problem(problemTypes.aiProviderOff, 409);
      },
    });
    await say(user);

    expect(await screen.findByText("“Just say it” is off now.")).toBeInTheDocument();
    expect(await field()).toHaveValue(SENTENCE);
    expect(screen.getByRole("button", { name: "Suggest" })).toBeDisabled();
    await user.clear(await field());
    expect(screen.queryByRole("textbox", { name: "Just say it" })).toBeNull();
  });

  it("stops without an error, and keeps the sentence", async () => {
    let signal: AbortSignal | null | undefined;
    const { user } = open([]);
    await field();
    const answer = window.fetch;
    vi.stubGlobal("fetch", (input: string, init?: RequestInit) => {
      if (init?.method !== "POST") return answer(input, init);
      signal = init.signal;
      return new Promise((_resolve, reject) => {
        signal?.addEventListener("abort", () => {
          reject(new DOMException("Aborted", "AbortError"));
        });
      });
    });
    await say(user);
    expect(await screen.findByText("Claude is reading your sentence")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Stop" }));

    expect(signal?.aborted).toBe(true);
    expect(await screen.findByText(/^Goes to Claude\./)).toBeInTheDocument();
    expect(await field()).toHaveValue(SENTENCE);
  });
});
