import {
  addReminderSchema,
  problemTypes,
  remindersChangedEvent,
  type LocationMember,
  type Member,
  type OwnLocationForReminders,
  type Permission,
  type Place,
  type Reminder,
} from "@nothomealone/contracts";
import { onlineManager } from "@tanstack/react-query";
import { act, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { locationSurface } from "./surfaces/location/location-surface.tsx";
import { problem, renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

afterEach(() => {
  onlineManager.setOnline(true);
  vi.unstubAllGlobals();
});

const ANNA = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const JAN = "3e9c7041-5f6d-4e8f-9021-3c4d5e6f7081";
const HOME = "61cfa374-8293-4b12-8354-6f708192a3b4";
const MARKET = "72d0b485-93a4-4c23-9465-708192a3b4c5";
const BAKERY = "83e1c596-a4b5-4d34-a576-8192a3b4c5d6";
const BATTERIES = "94f2d6a7-b5c6-4e45-b687-92a3b4c5d6e7";
const LETTER = "a503e7b8-c6d7-4f56-8798-a3b4c5d6e7f8";
const KEYS = "b614f8c9-d7e8-4067-98a9-b4c5d6e7f809";
const LIST = "c725a9da-e8f9-4178-a9ba-c5d6e7f8091a";
const REMINDERS = "/api/v1/location/reminders";
const AT = "2026-12-12T10:00:00.000Z";

const member = (id: string, displayName: string): Member => ({
  id,
  username: displayName.toLowerCase(),
  displayName,
  role: id === ANNA ? "parent" : "child",
  isAdmin: false,
  state: "active",
  colour: "teal",
  customColour: null,
  avatarUrl: null,
  birthday: null,
});

const place = (id: string, name: string, icon: Place["icon"]): Place => ({
  id,
  name,
  icon,
  latitude: 52.2,
  longitude: 21,
  radiusM: 150,
  createdBy: ANNA,
});

const reminder = (overrides: Partial<Reminder> = {}): Reminder => ({
  id: BATTERIES,
  text: "Buy batteries",
  memberId: ANNA,
  when: "arrive",
  place: { kind: "any", icon: "shopping" },
  repeat: "once",
  link: null,
  group: "set",
  setAt: AT,
  lastCameAt: null,
  notWorking: null,
  ...overrides,
});

const letter = (overrides: Partial<Reminder> = {}) =>
  reminder({
    id: LETTER,
    text: "Give Jan the letter",
    memberId: JAN,
    place: { kind: "place", placeId: HOME },
    ...overrides,
  });

const janOnMap: LocationMember = { memberId: JAN, isYou: false, state: "sharing" };

/** The server: it keeps the reminders, and answers an added one with `whenAdded` on it. */
function remindersApi(
  initial: readonly Reminder[],
  {
    permission = "edit",
    places = [
      place(BAKERY, "Bakery", "shopping"),
      place(HOME, "Home", "home"),
      place(MARKET, "Market", "shopping"),
    ],
    people = [janOnMap],
    ownLocation = { on: true, blockedBy: null },
    whenAdded = {},
    routes = {},
  }: {
    readonly permission?: Permission;
    readonly places?: readonly Place[];
    readonly people?: readonly LocationMember[];
    readonly ownLocation?: OwnLocationForReminders;
    readonly whenAdded?: Partial<Reminder>;
    readonly routes?: ApiRoutes;
  } = {},
) {
  const deleted = new Set<string>();
  const added: Reminder[] = [];
  const byId: ApiRoutes = Object.fromEntries(
    initial.flatMap((entry) => [
      [
        `DELETE ${REMINDERS}/${entry.id}`,
        () => {
          deleted.add(entry.id);
          return new Response(null, { status: 204 });
        },
      ],
      [
        `POST ${REMINDERS}/${entry.id}/restore`,
        () => {
          deleted.delete(entry.id);
          return entry;
        },
      ],
      [`PATCH ${REMINDERS}/${entry.id}`, () => entry],
      [`POST ${REMINDERS}/${entry.id}/set-again`, () => ({ ...entry, group: "set" })],
    ]),
  );
  return stubApi({
    "GET /api/v1/session": () => signedInAs({ isAdmin: false }),
    "GET /api/v1/modules": () => ({
      modules: [{ key: "location", on: true, requires: [], permission }],
    }),
    "GET /api/v1/members": () => ({ members: [member(ANNA, "Anna"), member(JAN, "Jan")] }),
    "GET /api/v1/location/members": () => ({ members: people }),
    "GET /api/v1/location/places": () => ({ places }),
    [`GET ${REMINDERS}`]: () => ({
      reminders: [...initial, ...added].filter((entry) => !deleted.has(entry.id)),
      ownLocation,
    }),
    [`POST ${REMINDERS}`]: (call) => {
      const { text, memberId, when, place: where } = addReminderSchema.parse(call.body);
      const entry = reminder({ id: KEYS, text, memberId, when, place: where, ...whenAdded });
      added.push(entry);
      return Response.json(entry, { status: 201 });
    },
    ...byId,
    ...routes,
  });
}

function sent(calls: ReturnType<typeof stubApi>) {
  return calls
    .filter((call) => call.method !== "GET" && call.path.startsWith(REMINDERS))
    .map(({ method, path, body }) => ({ method, path: path.slice(REMINDERS.length), body }));
}

const open = (path = "/location/reminders") => renderApp(path, [locationSurface]);
const dialogNamed = async (name: string) => within(await screen.findByRole("dialog", { name }));
const notifications = () => within(screen.getByRole("region", { name: "Notifications" }));

describe("the Reminders list", () => {
  it("shows the groups, with the server's reason for each that can't work", async () => {
    remindersApi([
      reminder({
        group: "not-working",
        notWorking: { reason: "app-too-old" },
        link: {
          state: "available",
          module: "shopping-list",
          itemId: LIST,
          title: "Weekly shop",
          path: `/shopping-list/${LIST}`,
        },
      }),
      letter({ repeat: "every-time" }),
      reminder({ id: KEYS, text: "Take the keys", group: "came", lastCameAt: AT }),
    ]);
    open();

    const notWorking = within(await screen.findByRole("list", { name: "Not working now" }));
    expect(notWorking.getByText("When you arrive at any shopping place")).toBeVisible();
    expect(notWorking.getByText("Update NotHomeAlone on your phone")).toBeVisible();
    expect(notWorking.getByText("Weekly shop")).toBeVisible();
    const set = within(screen.getByRole("list", { name: "Set" }));
    expect(set.getByText("When Jan arrives at Home")).toBeVisible();
    expect(set.getByText("Every time")).toBeVisible();
    expect(
      within(screen.getByRole("list", { name: "Already reminded" })).getByText("Take the keys"),
    ).toBeVisible();
  });

  it("words a paused person's reminder as the map does", async () => {
    const until = new Date(Date.now() + 60_000).toISOString();
    remindersApi([
      letter({ group: "not-working", notWorking: { reason: "person-paused", pausedUntil: until } }),
    ]);
    open();
    expect(await screen.findByText(/^Paused until /)).toBeVisible();
  });

  it("clears what came at once, and Undo brings every one back", async () => {
    const calls = remindersApi([
      reminder({ group: "came", lastCameAt: AT }),
      letter({ group: "came", lastCameAt: AT }),
    ]);
    const { user } = open();

    await user.click(await screen.findByRole("button", { name: "Clear" }));
    expect(await notifications().findByText("2 reminders cleared")).toBeVisible();
    expect(await screen.findByText("Be reminded by a place")).toBeVisible();

    await user.click(notifications().getByRole("button", { name: "Undo" }));
    expect(
      within(await screen.findByRole("list", { name: "Already reminded" })).getAllByRole(
        "listitem",
      ),
    ).toHaveLength(2);
    expect(sent(calls).map(({ method }) => method)).toEqual(["DELETE", "DELETE", "POST", "POST"]);
  });

  it("offers a viewer nobody shares with no reminder to add", async () => {
    remindersApi([], { permission: "view", people: [] });
    open();
    expect(await screen.findByText("Nobody shares with you yet")).toBeVisible();
    expect(screen.queryByRole("button", { name: "New reminder" })).toBeNull();
  });

  it("asks for a place first", async () => {
    remindersApi([], { places: [] });
    open();
    expect(await screen.findByRole("link", { name: "Add a place" })).toHaveAttribute(
      "href",
      "/location/places/new",
    );
  });

  it("keeps the list offline, with nothing to change", async () => {
    remindersApi([reminder({ group: "came", lastCameAt: AT })]);
    open();
    await screen.findByText("Buy batteries");
    act(() => {
      onlineManager.setOnline(false);
    });
    expect(await screen.findByText("You're offline")).toBeVisible();
    expect(screen.getByRole("button", { name: "Add when you're online" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Clear" })).toBeDisabled();
  });

  it("reads the reminders again on their live event", () => {
    const queries = locationSurface.liveQueries?.[remindersChangedEvent.type]?.({
      type: remindersChangedEvent.type,
      occurredAt: AT,
    });
    expect(queries).toEqual([["location", "reminders"]]);
  });
});

/** The routes of a member whose location is off or paused, with Jan chosen earlier. */
const ownLocationIs = (location: "off" | "paused"): ApiRoutes => {
  const answer = {
    shareWith: [JAN],
    pausedUntil: location === "paused" ? "2099-01-01T10:00:00.000Z" : null,
    stopped: location === "off",
    location,
    temporaryShares: [],
    checkInRecipients: [],
    noticeShown: true,
    historyDays: 7,
    membersWithAccess: [ANNA, JAN],
  };
  return {
    "GET /api/v1/location/sharing": () => answer,
    "PUT /api/v1/location/switch": () => ({ ...answer, location: "on", stopped: false }),
  };
};

/** Opens the form from the empty list, once it is there: its button isn't the one shown before. */
async function openNew(user: ReturnType<typeof open>["user"]) {
  await screen.findByText("Be reminded by a place");
  await user.click(screen.getByRole("button", { name: "New reminder" }));
  return dialogNamed("New reminder");
}

/** Fills in and saves a reminder about Anna at Home. */
async function setOwnReminder(user: ReturnType<typeof open>["user"]) {
  const dialog = await openNew(user);
  await user.type(dialog.getByRole("textbox", { name: "Reminder" }), "Water the plants");
  await user.click(dialog.getByRole("combobox", { name: "Where" }));
  await user.click(screen.getByRole("option", { name: "Home" }));
  await user.click(dialog.getByRole("button", { name: "Set the reminder" }));
}

describe("a new reminder", () => {
  it("is about someone who shares, at a place, and says they aren't told", async () => {
    const calls = remindersApi([]);
    const { user } = open();

    const dialog = await openNew(user);
    await user.click(dialog.getByRole("button", { name: "Set the reminder" }));
    expect(dialog.getByText("Write what to remind you of.")).toBeVisible();
    expect(sent(calls)).toEqual([]);

    await user.type(dialog.getByRole("textbox", { name: "Reminder" }), "Give Jan the letter");
    await user.click(await dialog.findByRole("button", { name: "Jan" }));
    expect(dialog.getByText("Only you see this. Jan isn't told.")).toBeVisible();
    await user.click(dialog.getByRole("radio", { name: "Jan leaves" }));
    await user.click(dialog.getByRole("combobox", { name: "Where" }));
    // Two places are shops, so any of them can be chosen; one home isn't a kind of its own.
    expect(screen.getByRole("option", { name: /Any shopping place/ })).toBeVisible();
    expect(screen.queryByRole("option", { name: /Any home/ })).toBeNull();
    await user.click(screen.getByRole("option", { name: "Home" }));
    await user.click(dialog.getByRole("button", { name: "Set the reminder" }));

    expect(await notifications().findByText("Reminder set")).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(sent(calls)).toEqual([
      {
        method: "POST",
        path: "",
        body: {
          text: "Give Jan the letter",
          memberId: JAN,
          when: "leave",
          place: { kind: "place", placeId: HOME },
          repeat: "once",
        },
      },
    ]);
  });

  const waitsForLocation = {
    ownLocation: { on: false, blockedBy: null },
    whenAdded: { group: "not-working", notWorking: { reason: "own-location-not-used" } },
  } as const;

  it("offers to turn location on once saved while it is off, with nobody seeing the member", async () => {
    const calls = remindersApi([], { ...waitsForLocation, routes: ownLocationIs("off") });
    const { user } = open();
    await setOwnReminder(user);

    const offer = await dialogNamed("Turn on location?");
    expect(offer.getByText(/^"Water the plants" is set\./)).toBeVisible();
    expect(offer.getByRole("radio", { name: /^Nobody/ })).toBeChecked();
    await user.click(offer.getByRole("button", { name: "Turn on" }));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(calls.findLast((call) => call.method === "PUT")).toMatchObject({
      path: "/api/v1/location/switch",
      body: { to: "on", shareWith: [], temporaryShareIds: [] },
    });
  });

  it("only sets the reminder in a pause, as it works after it", async () => {
    const calls = remindersApi([], { ...waitsForLocation, routes: ownLocationIs("paused") });
    const { user } = open();
    await setOwnReminder(user);

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(calls.some((call) => call.method === "POST")).toBe(true);
    expect(calls.some((call) => call.method === "PUT")).toBe(false);
  });

  it("offers nothing on a shared device", async () => {
    remindersApi([], {
      ownLocation: { on: false, blockedBy: "shared-device" },
      whenAdded: { group: "not-working", notWorking: { reason: "shared-device" } },
    });
    const { user } = open();
    await setOwnReminder(user);

    expect(await screen.findByText("You're signed in on a shared device")).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("doesn't offer a viewer themselves", async () => {
    remindersApi([], { permission: "view" });
    const { user } = open();
    const dialog = await openNew(user);
    expect(await dialog.findByRole("button", { name: "Jan" })).toBeVisible();
    expect(dialog.queryByRole("button", { name: "You" })).toBeNull();
  });

  it("says when the most reminders are set", async () => {
    remindersApi([], {
      routes: { [`POST ${REMINDERS}`]: () => problem(problemTypes.tooManyReminders, 409) },
    });
    const { user } = open();
    await setOwnReminder(user);
    expect(await screen.findByText(/^You have 100 reminders set/)).toBeVisible();
  });
});

describe("a reminder opened by its address", () => {
  const linked = reminder({
    link: {
      state: "available",
      module: "shopping-list",
      itemId: LIST,
      title: "Weekly shop",
      path: `/shopping-list/${LIST}`,
    },
  });

  it("has its linked item one click away, and sends only what changed", async () => {
    const calls = remindersApi([linked]);
    const { user, router } = open(`/location/reminders/${BATTERIES}`);

    const dialog = await dialogNamed("Reminder");
    expect(dialog.getByRole("link", { name: /Weekly shop/ })).toHaveAttribute(
      "href",
      `/shopping-list/${LIST}`,
    );
    await user.click(dialog.getByRole("button", { name: "Remove the link" }));
    await user.click(dialog.getByRole("radio", { name: "Every time" }));
    await user.click(dialog.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/location/reminders");
    });
    expect(sent(calls)).toEqual([
      { method: "PATCH", path: `/${BATTERIES}`, body: { repeat: "every-time", link: null } },
    ]);
  });

  it("is set again after it came", async () => {
    const calls = remindersApi([reminder({ group: "came", lastCameAt: AT })]);
    const { user } = open(`/location/reminders/${BATTERIES}`);
    const dialog = await dialogNamed("Reminder");
    expect(dialog.getByText(/^Already reminded: /)).toBeVisible();
    await user.click(dialog.getByRole("button", { name: "Set again" }));
    expect(await notifications().findByText("Reminder set")).toBeVisible();
    expect(sent(calls)).toEqual([
      { method: "POST", path: `/${BATTERIES}/set-again`, body: undefined },
    ]);
  });

  it("opens from its row in the list", async () => {
    remindersApi([reminder()]);
    const { user, router } = open();
    await user.click(await screen.findByRole("link", { name: /Buy batteries/ }));
    await dialogNamed("Reminder");
    expect(router.state.location.pathname).toBe(`/location/reminders/${BATTERIES}`);
  });

  it("is deleted at once, with Undo", async () => {
    remindersApi([reminder()]);
    const { user } = open(`/location/reminders/${BATTERIES}`);
    await user.click((await dialogNamed("Reminder")).getByRole("button", { name: "Delete" }));
    expect(await notifications().findByText("Buy batteries deleted")).toBeVisible();
    expect(screen.queryByText("This reminder is gone")).toBeNull();
    await user.click(notifications().getByRole("button", { name: "Undo" }));
    expect(await screen.findByRole("list", { name: "Set" })).toBeVisible();
  });

  it("keeps a deleted place's reminder as it is while its text changes", async () => {
    const calls = remindersApi([
      letter({
        place: { kind: "place", placeId: LIST },
        group: "not-working",
        notWorking: { reason: "place-deleted" },
      }),
    ]);
    const { user } = open(`/location/reminders/${LETTER}`);
    const dialog = await dialogNamed("Reminder");
    expect(dialog.getByText("The place was deleted")).toBeVisible();
    await user.type(dialog.getByRole("textbox", { name: "Reminder" }), "!");
    await user.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(sent(calls)).toEqual([
        { method: "PATCH", path: `/${LETTER}`, body: { text: "Give Jan the letter!" } },
      ]);
    });
  });

  it("says when it is gone", async () => {
    remindersApi([letter()]);
    open(`/location/reminders/${BATTERIES}`);
    expect(await screen.findByText("This reminder is gone")).toBeVisible();
    expect(screen.getByText("Give Jan the letter")).toBeVisible();
  });
});
