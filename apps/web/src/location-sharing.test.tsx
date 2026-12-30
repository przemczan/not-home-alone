import {
  changeLocationSharingSchema,
  changeLocationSwitchSchema,
  createTemporaryShareSchema,
  ownLocationChangedEvent,
  problemTypes,
  setConnectionsChoiceSchema,
  type ConnectionsChoice,
  type LocationSharing,
  type Member,
  type Permission,
  type Reminder,
  type ReminderNotWorkingReason,
} from "@nothomealone/contracts";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { locationSurface } from "./surfaces/location/location-surface.tsx";
import { problem, renderApp, signedInAs, stubApi, type ApiRoutes } from "./test-app.tsx";

afterEach(() => {
  vi.unstubAllGlobals();
});

const ANNA = "0b6f4d1e-2c3a-4b5c-8d9e-0f1a2b3c4d5e";
const TOMEK = "1c7a5e2f-3d4b-4c6d-9e0f-1a2b3c4d5e6f";
const EWA = "2d8b6f30-4e5c-4d7e-8f10-2b3c4d5e6f70";
const JAN = "3e9c7041-5f6d-4e8f-9021-3c4d5e6f7081";
const OLA = "4fad8152-6071-4f90-a132-4d5e6f708192";
const SHARE_ID = "50be9263-7182-4a01-b243-5e6f708192a3";
const SHARING = "/api/v1/location/sharing";
const SWITCH = "/api/v1/location/switch";
const CONNECTIONS = "/api/v1/location/connections/me";
const HOME = "61cfa374-8293-4b12-8354-6f708192a3b4";
const ALLOTMENT = "72d0b485-93a4-4c23-9465-708192a3b4c5";
const HOUR_MS = 60 * 60 * 1000;

function member(id: string, displayName: string, role: Member["role"]): Member {
  return {
    id,
    username: displayName.toLowerCase(),
    displayName,
    role,
    isAdmin: id === ANNA,
    state: "active",
    colour: "teal",
    customColour: null,
    avatarUrl: null,
    birthday: null,
  };
}

const members: readonly Member[] = [
  member(ANNA, "Anna", "parent"),
  member(TOMEK, "Tomek", "parent"),
  member(EWA, "Ewa", "parent"),
  member(JAN, "Jan", "child"),
  member(OLA, "Ola", "child"),
];

const sharing = (overrides: Partial<LocationSharing> = {}): LocationSharing => ({
  shareWith: [TOMEK, EWA],
  pausedUntil: null,
  stopped: false,
  temporaryShares: [],
  checkInRecipients: [TOMEK],
  noticeShown: true,
  location: "on",
  historyDays: 7,
  // Everyone has access; the server leaves out the caller, which the page does too.
  membersWithAccess: members.map(({ id }) => id),
  ...overrides,
});

const off = (overrides: Partial<LocationSharing> = {}) =>
  sharing({ stopped: true, location: "off", ...overrides });

/** Paused for two hours from now. */
const paused = (overrides: Partial<LocationSharing> = {}) =>
  sharing({
    pausedUntil: new Date(Date.now() + 2 * HOUR_MS).toISOString(),
    location: "paused",
    ...overrides,
  });

/** The member's choice, off as it starts, with Home ticked and Home Assistant asking. */
const connections = (overrides: Partial<ConnectionsChoice> = {}): ConnectionsChoice => ({
  mayKnow: false,
  withoutSharing: false,
  whileNobodySees: false,
  decidedBy: "member",
  connections: [{ id: SHARE_ID, name: "Home Assistant" }],
  places: [{ id: HOME, name: "Home", icon: "home" }],
  told: null,
  unknownBecause: null,
  ...overrides,
});

/** The choice once allowed, told to be at Home. */
const allowed = (overrides: Partial<ConnectionsChoice> = {}): ConnectionsChoice =>
  connections({
    mayKnow: true,
    withoutSharing: true,
    whileNobodySees: true,
    told: [{ placeId: HOME, state: "at" }],
    ...overrides,
  });

const ola = {
  id: OLA,
  username: "ola",
  displayName: "Ola",
  role: "child",
  isAdmin: false,
} as const;
const jan = {
  id: JAN,
  username: "jan",
  displayName: "Jan",
  role: "child",
  isAdmin: false,
} as const;

/** A reminder about Anna, which needs her location. */
const batteries = (reason?: ReminderNotWorkingReason): Reminder => ({
  id: SHARE_ID,
  text: "Buy batteries",
  memberId: ANNA,
  when: "arrive",
  place: { kind: "any", icon: "shopping" },
  repeat: "once",
  link: null,
  group: reason === undefined ? "set" : "not-working",
  setAt: "2026-12-12T10:00:00.000Z",
  lastCameAt: null,
  notWorking: reason === undefined ? null : { reason },
});

/**
 * The server: the member's sharing, kept as each change and temporary share leaves it, on top of
 * the platform's routes.
 */
function locationApi(
  initial: LocationSharing,
  {
    session = signedInAs(),
    permission = "edit",
    reminders = [],
    choice = connections({ connections: [] }),
    routes = {},
  }: {
    readonly session?: ReturnType<typeof signedInAs>;
    readonly permission?: Permission;
    readonly reminders?: readonly Reminder[];
    readonly choice?: ConnectionsChoice;
    readonly routes?: ApiRoutes;
  } = {},
) {
  let current = initial;
  let currentChoice = choice;
  return stubApi({
    "GET /api/v1/session": () => session,
    "GET /api/v1/modules": () => ({
      modules: [{ key: "location", on: true, requires: [], permission }],
    }),
    "GET /api/v1/members": () => ({ members }),
    [`GET ${SHARING}`]: () => current,
    [`GET ${CONNECTIONS}`]: () => currentChoice,
    [`PUT ${CONNECTIONS}`]: (call) => {
      const { mayKnow } = setConnectionsChoiceSchema.parse(call.body);
      currentChoice = mayKnow ? allowed() : connections();
      return currentChoice;
    },
    "GET /api/v1/location/reminders": () => ({
      reminders,
      ownLocation: { on: true, blockedBy: null },
    }),
    [`PUT ${SWITCH}`]: (call) => {
      const change = changeLocationSwitchSchema.parse(call.body);
      current = {
        ...current,
        location: change.to,
        stopped: change.to === "off",
        pausedUntil: change.to === "paused" ? change.until : null,
      };
      if (change.to === "on") {
        current = {
          ...current,
          shareWith: change.shareWith,
          temporaryShares: current.temporaryShares.filter(({ id }) =>
            change.temporaryShareIds.includes(id),
          ),
        };
        if (change.mayKnow === true) currentChoice = allowed();
      }
      return current;
    },
    [`PUT ${SHARING}`]: (call) => {
      current = { ...current, ...changeLocationSharingSchema.parse(call.body) };
      return current;
    },
    "POST /api/v1/location/temporary-shares": (call) => {
      const body = createTemporaryShareSchema.parse(call.body);
      const share = { id: SHARE_ID, ...body, from: new Date().toISOString() };
      current = { ...current, temporaryShares: [...current.temporaryShares, share] };
      return Response.json(share, { status: 201 });
    },
    [`DELETE /api/v1/location/temporary-shares/${SHARE_ID}`]: () => {
      current = { ...current, temporaryShares: [] };
      return new Response(null, { status: 204 });
    },
    [`DELETE /api/v1/location/members/${ANNA}/history`]: () => new Response(null, { status: 204 }),
    ...routes,
  });
}

function puts(calls: ReturnType<typeof stubApi>, path = SHARING) {
  return calls.filter((call) => call.method === "PUT" && call.path === path).map((c) => c.body);
}

function notifications() {
  return within(screen.getByRole("region", { name: "Notifications" }));
}

function card(name: string) {
  return within(screen.getByRole("region", { name }));
}

function openSharing() {
  return renderApp("/location/sharing", [locationSurface]);
}

type User = ReturnType<typeof openSharing>["user"];

/** Picks a state on the switch, once the page is there. */
async function pickState(user: User, name: "On" | "Paused" | "Off") {
  await user.click(await screen.findByRole("radio", { name }));
}

async function dialogNamed(name: string) {
  return within(await screen.findByRole("dialog", { name }));
}

async function dialogGone() {
  await waitFor(() => {
    expect(screen.queryByRole("dialog")).toBeNull();
  });
}

const IS_ON = { name: "Your location is on" };
const INTEGRATIONS = { name: "Share with integrations" };

/** Asks to share with Jan until stopped, while location is off or paused. */
async function shareWithJan(user: User) {
  await user.click(await screen.findByRole("button", { name: "Share my location for a while" }));
  const share = await dialogNamed("Share my location for a while");
  await user.click(share.getByRole("button", { name: "Jan" }));
  await user.click(share.getByRole("radio", { name: "Until I stop" }));
  await user.click(share.getByRole("button", { name: "Share with Jan" }));
  return dialogNamed("Turn on location to share it?");
}

const failed = () => problem("/problems/internal-error", 500);

describe("the location switch", () => {
  it("says who sees the member and what else uses it, and saves whom they pick at once", async () => {
    const calls = locationApi(sharing(), { reminders: [batteries()] });
    const { user } = openSharing();

    expect(await screen.findByRole("heading", IS_ON)).toBeVisible();
    expect(
      screen.getByText(
        "Tomek and Ewa see you. Also used for 1 reminder. Your phone sends it. This browser never does.",
      ),
    ).toBeVisible();
    const whoSees = card("Who sees you");
    expect(whoSees.queryByRole("switch", { name: "Anna" })).toBeNull();
    expect(whoSees.getByRole("switch", { name: "Tomek" })).toBeChecked();
    // Nothing connected asks for it.
    expect(whoSees.queryByRole("switch", INTEGRATIONS)).toBeNull();

    await user.click(whoSees.getByRole("switch", { name: "Jan" }));

    expect(await screen.findByText(/^Tomek, Ewa, and Jan see you\./)).toBeVisible();
    expect(puts(calls)).toEqual([
      {
        shareWith: [TOMEK, EWA, JAN],
        pausedUntil: null,
        stopped: false,
        checkInRecipients: [TOMEK],
      },
    ]);
  });

  it("says when no phone of the member's sends it yet", async () => {
    locationApi(sharing(), { reminders: [batteries("waiting-for-phone")] });
    openSharing();

    expect(await screen.findByText("Your phone doesn't send it yet")).toBeVisible();
    expect(screen.getByText("Tomek and Ewa may see you.")).toBeVisible();
  });

  it("turns on only once it is said who will see the member", async () => {
    const calls = locationApi(off(), { reminders: [batteries("own-location-not-used")] });
    const { user } = openSharing();

    expect(await screen.findByRole("heading", { name: "Your location is off" })).toBeVisible();
    expect(screen.getByText("1 reminder waits")).toBeVisible();
    // A pause ends by turning on, which would ask nobody who sees them.
    expect(screen.queryByRole("radio", { name: "Paused" })).toBeNull();

    await pickState(user, "On");
    let dialog = await dialogNamed("Turn on location?");
    expect(dialog.getByRole("radio", { name: /^Tomek and Ewa/ })).toBeChecked();
    await user.click(dialog.getByRole("button", { name: "Not now" }));
    await dialogGone();
    expect(puts(calls, SWITCH)).toEqual([]);

    await pickState(user, "On");
    dialog = await dialogNamed("Turn on location?");
    await user.click(dialog.getByRole("radio", { name: /^Nobody/ }));
    await user.click(dialog.getByRole("button", { name: "Turn on" }));

    expect(await screen.findByText(/^Nobody sees you\. Used for 1 reminder\./)).toBeVisible();
    expect(puts(calls, SWITCH)).toEqual([{ to: "on", shareWith: [], temporaryShareIds: [] }]);
  });

  it("asks before a person picked while off sees the member, beside those chosen earlier", async () => {
    const calls = locationApi(off());
    const { user } = openSharing();

    await user.click(await screen.findByRole("switch", { name: "Jan" }));
    const dialog = await dialogNamed("Turn on location?");
    expect(dialog.getByRole("radio", { name: /^Jan, Tomek, and Ewa/ })).toBeChecked();
    await user.click(dialog.getByRole("radio", { name: "Only Jan" }));
    await user.click(dialog.getByRole("button", { name: "Turn on" }));

    expect(await screen.findByRole("heading", IS_ON)).toBeVisible();
    expect(puts(calls, SWITCH)).toEqual([{ to: "on", shareWith: [JAN], temporaryShareIds: [] }]);
    expect(puts(calls)).toEqual([]);
  });

  it("lets the member choose the people one by one", async () => {
    const calls = locationApi(off());
    const { user } = openSharing();

    await pickState(user, "On");
    const dialog = await dialogNamed("Turn on location?");
    await user.click(dialog.getByRole("button", { name: "Choose people" }));
    const people = within(dialog.getByRole("group", { name: "Who will see you" }));
    await user.click(people.getByRole("button", { name: "Tomek" }));
    await user.click(people.getByRole("button", { name: "Ola" }));
    await user.click(dialog.getByRole("button", { name: "Turn on" }));

    await dialogGone();
    expect(puts(calls, SWITCH)).toEqual([
      { to: "on", shareWith: [EWA, OLA], temporaryShareIds: [] },
    ]);
  });

  it("turns on for a share for a while alone, before which nothing is saved", async () => {
    const calls = locationApi(off());
    const { user } = openSharing();

    const dialog = await shareWithJan(user);
    expect(dialog.getByRole("radio", { name: "Only Jan, until you stop" })).toBeChecked();
    expect(calls.some((call) => call.method === "POST")).toBe(false);
    await user.click(dialog.getByRole("button", { name: "Turn on" }));

    expect(await screen.findByText(/^Jan sees you\./)).toBeVisible();
    expect(puts(calls, SWITCH)).toEqual([
      { to: "on", shareWith: [], temporaryShareIds: [SHARE_ID] },
    ]);
  });

  it("deletes the new share again when location couldn't be turned on", async () => {
    const calls = locationApi(off(), {
      routes: { [`PUT ${SWITCH}`]: () => problem(problemTypes.sharedDevice, 403) },
    });
    const { user } = openSharing();

    const dialog = await shareWithJan(user);
    await user.click(dialog.getByRole("button", { name: "Turn on" }));

    expect(
      await dialog.findByText(/signed in as a shared device, so it can't turn your location on/),
    ).toBeVisible();
    expect(calls.filter((call) => call.method === "DELETE")).toHaveLength(1);
  });

  it("pauses for an hour, saying what stops until then", async () => {
    const calls = locationApi(sharing(), { reminders: [batteries()], choice: allowed() });
    const { user } = openSharing();

    await pickState(user, "Paused");
    const dialog = await dialogNamed("Pause location");
    expect(dialog.getByText(/^Tomek and Ewa see "Paused until .*"$/)).toBeVisible();
    expect(dialog.getByText("1 reminder about you doesn't come")).toBeVisible();
    expect(dialog.getByText('Integrations are told "unknown"')).toBeVisible();
    expect(dialog.getByRole("radio", { name: /For 1 hour/ })).toBeChecked();
    const before = Date.now();
    await user.click(dialog.getByRole("button", { name: /^Pause until / }));

    expect(await screen.findByRole("heading", { name: /^Paused until / })).toBeVisible();
    await dialogGone();
    expect(screen.getByText("1 reminder and integrations wait")).toBeVisible();
    const change = changeLocationSwitchSchema.parse(puts(calls, SWITCH)[0]);
    const until = change.to === "paused" ? new Date(change.until).getTime() : 0;
    expect(until).toBeGreaterThanOrEqual(before + HOUR_MS - 5_000);
    expect(until).toBeLessThanOrEqual(Date.now() + HOUR_MS);
  });

  it("pauses until a time, the button saying it", async () => {
    const calls = locationApi(sharing());
    const { user } = openSharing();

    await pickState(user, "Paused");
    const dialog = await dialogNamed("Pause location");
    await user.click(dialog.getByRole("radio", { name: "Until a time" }));
    const time = dialog.getByLabelText("Time");
    await user.clear(time);
    await user.type(time, "18:30");
    const confirm = dialog.getByRole("button", { name: /^Pause until / });
    const sixThirty = new Intl.DateTimeFormat("en", { timeStyle: "short" }).format(
      new Date(2026, 0, 1, 18, 30),
    );
    expect(confirm).toHaveTextContent(sixThirty);
    await user.click(confirm);

    await dialogGone();
    const change = changeLocationSwitchSchema.parse(puts(calls, SWITCH)[0]);
    const until = new Date(change.to === "paused" ? change.until : 0);
    expect([until.getHours(), until.getMinutes()]).toEqual([18, 30]);
    expect(until.getTime()).toBeGreaterThan(Date.now());
    expect(until.getTime()).toBeLessThanOrEqual(Date.now() + 24 * HOUR_MS);
  });

  it("saves a person picked in a pause without asking, and offers to turn on now", async () => {
    const calls = locationApi(paused());
    const { user } = openSharing();

    await user.click(await screen.findByRole("switch", { name: "Jan" }));
    await waitFor(() => {
      expect(puts(calls)).toMatchObject([{ shareWith: [TOMEK, EWA, JAN], stopped: false }]);
    });
    expect(puts(calls)).not.toMatchObject([{ pausedUntil: null }]);

    await user.click(screen.getByRole("button", { name: "Turn on now" }));
    const dialog = await dialogNamed("Turn on location?");
    expect(dialog.getByRole("radio", { name: /^Tomek, Ewa, and Jan/ })).toBeChecked();
  });

  it("turns off at once when only people stop seeing the member, and Undo puts all back", async () => {
    const share = { id: SHARE_ID, memberIds: [OLA], from: new Date().toISOString(), until: null };
    const calls = locationApi(sharing({ temporaryShares: [share] }));
    const { user } = openSharing();

    await pickState(user, "Off");
    expect(await notifications().findByText("Location is off")).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(
      await screen.findByText('Tomek, Ewa, and Ola see "Not sharing". Your phone sends nothing.'),
    ).toBeVisible();

    await user.click(notifications().getByRole("button", { name: "Undo" }));

    expect(await screen.findByRole("heading", IS_ON)).toBeVisible();
    expect(puts(calls, SWITCH)).toEqual([
      { to: "off" },
      { to: "on", shareWith: [TOMEK, EWA], temporaryShareIds: [SHARE_ID] },
    ]);
  });

  it("says first what else turning off stops, and Undo brings the pause back", async () => {
    const before = paused();
    const calls = locationApi(before, { reminders: [batteries("own-location-not-used")] });
    const { user } = openSharing();

    await pickState(user, "Off");
    const dialog = await dialogNamed("Turn off location?");
    expect(dialog.getByText('Tomek and Ewa see "Not sharing"')).toBeVisible();
    expect(dialog.getByText("1 reminder about you doesn't come")).toBeVisible();
    expect(puts(calls, SWITCH)).toEqual([]);
    await user.click(dialog.getByRole("button", { name: "Turn off" }));
    await user.click(await notifications().findByRole("button", { name: "Undo" }));

    expect(await screen.findByRole("heading", { name: /^Paused until / })).toBeVisible();
    expect(puts(calls, SWITCH)).toEqual([
      { to: "off" },
      { to: "paused", until: before.pausedUntil },
    ]);
  });

  it("leads from what stops to the people, to hide from the family only", async () => {
    locationApi(sharing(), { reminders: [batteries()] });
    const { user } = openSharing();

    await pickState(user, "Off");
    const dialog = await dialogNamed("Turn off location?");
    await user.click(dialog.getByRole("button", { name: "Who sees you" }));

    await dialogGone();
    await waitFor(() => {
      expect(document.activeElement).toContainElement(screen.getByRole("switch", { name: "Ewa" }));
    });
  });

  it("says what still uses it once the last person is turned off", async () => {
    locationApi(sharing({ shareWith: [TOMEK] }), { reminders: [batteries()] });
    const { user } = openSharing();

    await user.click(await screen.findByRole("switch", { name: "Tomek" }));

    expect(await notifications().findByText("Nobody sees you now")).toBeVisible();
    expect(notifications().getByText("Used for 1 reminder.")).toBeVisible();
  });

  it("shows the switch also when what uses the location can't be read", async () => {
    locationApi(sharing(), {
      routes: { "GET /api/v1/location/reminders": failed, [`GET ${CONNECTIONS}`]: failed },
    });
    openSharing();

    expect(await screen.findByText("Couldn't load what integrations may know.")).toBeVisible();
    expect(screen.getByRole("radio", { name: "Off" })).toBeVisible();
  });

  it("reads the member's location again on its live event", () => {
    const queries = locationSurface.liveQueries?.[ownLocationChangedEvent.type]?.({
      type: ownLocationChangedEvent.type,
      occurredAt: "2026-12-12T10:00:00.000Z",
    });
    expect(queries).toEqual(
      expect.arrayContaining([
        ["location", "sharing"],
        ["location", "members"],
        ["location", "connections"],
      ]),
    );
  });
});

describe("Share with integrations", () => {
  it("saves at once while on, then says what they're told", async () => {
    const calls = locationApi(sharing(), { choice: connections() });
    const { user } = openSharing();

    const row = await screen.findByRole("switch", INTEGRATIONS);
    expect(row).toHaveAccessibleDescription(
      "They learn only whether you're at this place: Home. Never your position on the map. Connected: Home Assistant.",
    );
    await user.click(row);

    expect(await screen.findByText("at Home")).toBeVisible();
    expect(row).toBeChecked();
    await user.click(row);
    await waitFor(() => {
      expect(row).not.toBeChecked();
    });
    expect(puts(calls, CONNECTIONS)).toEqual([{ mayKnow: true }, { mayKnow: false }]);
  });

  it("says once that the member's phone sends nothing, under the switch", async () => {
    locationApi(sharing(), {
      reminders: [batteries("waiting-for-phone")],
      choice: allowed({ told: null, unknownBecause: "no-recent-position" }),
    });
    openSharing();

    expect(await screen.findByRole("switch", INTEGRATIONS)).toBeChecked();
    expect(await screen.findByText("Your phone doesn't send it yet")).toBeVisible();
    expect(screen.queryByText("No news from your phone for a while")).toBeNull();
  });

  it("turns location on with it while off, picking nobody first", async () => {
    const calls = locationApi(off(), { choice: connections() });
    const { user } = openSharing();

    await user.click(await screen.findByRole("switch", INTEGRATIONS));
    const dialog = await dialogNamed("Turn on location for integrations?");
    expect(dialog.getByRole("radio", { name: /^Nobody/ })).toBeChecked();
    await user.click(dialog.getByRole("button", { name: "Turn on" }));

    expect(await screen.findByText(/^Nobody sees you\. Used for integrations\./)).toBeVisible();
    expect(puts(calls, SWITCH)).toEqual([
      { to: "on", shareWith: [], temporaryShareIds: [], mayKnow: true },
    ]);
    expect(puts(calls, CONNECTIONS)).toEqual([]);
  });

  it("says why a shared device can't allow it", async () => {
    locationApi(sharing(), {
      choice: connections(),
      routes: { [`PUT ${CONNECTIONS}`]: () => problem(problemTypes.sharedDevice, 403) },
    });
    const { user } = openSharing();

    await user.click(await screen.findByRole("switch", INTEGRATIONS));

    expect(await screen.findByText(/so it can only turn this off/)).toBeVisible();
  });

  it("offers to stretch an older yes to when nobody sees the member", async () => {
    const calls = locationApi(sharing({ shareWith: [] }), {
      choice: allowed({
        withoutSharing: false,
        whileNobodySees: false,
        told: [{ placeId: HOME, state: "unknown" }],
        unknownBecause: "not-sharing",
      }),
    });
    const { user } = openSharing();

    expect(await screen.findByText(/^Allowed only while someone sees you\. Nobody/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Allow it also when nobody sees you" }));

    expect(await screen.findByText("at Home")).toBeVisible();
    expect(screen.queryByText(/^Allowed only while someone sees you/)).toBeNull();
    expect(puts(calls, CONNECTIONS)).toEqual([{ mayKnow: true }]);
  });

  it("promises nothing for integrations by an older yes once nobody sees the member", async () => {
    locationApi(off(), {
      choice: allowed({ withoutSharing: false, whileNobodySees: false, told: null }),
    });
    const { user } = openSharing();

    await pickState(user, "On");
    const dialog = await dialogNamed("Turn on location?");
    expect(dialog.getByText("Integrations start again too.")).toBeVisible();
    await user.click(dialog.getByRole("radio", { name: /^Nobody/ }));

    expect(dialog.queryByText("Integrations start again too.")).toBeNull();
    expect(dialog.getByText('Reminders still work. Integrations are told "unknown"')).toBeVisible();
    await user.click(dialog.getByRole("button", { name: "Turn on" }));

    // Turning people off to hide from the family only would stop integrations too.
    await dialogGone();
    await user.click(await screen.findByRole("switch", { name: "Tomek" }));
    await screen.findByText(/^Tomek sees you\. Also used for integrations/);
    await pickState(user, "Off");
    const turnOff = await dialogNamed("Turn off location?");
    expect(turnOff.getByText('Integrations are told "unknown"')).toBeVisible();
    expect(turnOff.queryByText("Only hide from the family?")).toBeNull();
  });

  it("names a place that can't be told, and claims nothing of the others", async () => {
    locationApi(sharing(), {
      choice: allowed({
        places: [
          { id: ALLOTMENT, name: "Allotment", icon: "home" },
          { id: HOME, name: "Home", icon: "home" },
        ],
        told: [
          { placeId: ALLOTMENT, state: "unknown" },
          { placeId: HOME, state: "not-at" },
        ],
      }),
    });
    openSharing();

    expect(await screen.findByText(/^For Allotment they're told "unknown"/)).toBeVisible();
    expect(screen.getByText("at none of the others")).toBeVisible();
  });

  it("shows a Child their Parent's choice, which they can't change", async () => {
    locationApi(sharing({ shareWith: [], decidesOwnLocation: false }), {
      session: signedInAs(ola),
      choice: allowed({
        decidedBy: "parent",
        withoutSharing: false,
        whileNobodySees: false,
        places: [],
        told: [],
        unknownBecause: "no-place-ticked",
      }),
    });
    openSharing();

    const row = await screen.findByRole("switch", { name: "Shared with integrations" });
    expect(row).toBeDisabled();
    expect(row).toHaveAccessibleDescription(/A Parent can choose them in Places\./);
    expect(screen.queryByRole("link", { name: "Choose places" })).toBeNull();
    expect(screen.getByText("A parent decides this for you.")).toBeVisible();
  });
});

describe("Your location", () => {
  it("shares for a while with members not seeing the member yet, and ends it", async () => {
    const calls = locationApi(sharing());
    const { user } = openSharing();

    await user.click(await screen.findByRole("button", { name: "Share my location for a while" }));
    const dialog = within(
      await screen.findByRole("dialog", { name: "Share my location for a while" }),
    );
    expect(dialog.getByText("Tomek and Ewa already see you.")).toBeVisible();
    const chips = within(dialog.getByRole("group", { name: "With" }));
    expect(chips.queryByRole("button", { name: "Tomek" })).toBeNull();
    expect(chips.getByRole("button", { name: "Ola" })).toHaveAttribute("aria-pressed", "false");
    await user.click(chips.getByRole("button", { name: "Jan" }));
    expect(chips.getByRole("button", { name: "Jan" })).toHaveAttribute("aria-pressed", "true");
    await user.click(dialog.getByRole("radio", { name: "Until I stop" }));
    await user.click(dialog.getByRole("button", { name: "Share with Jan" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    const posted = calls.find((call) => call.method === "POST");
    expect(posted?.body).toEqual({ memberIds: [JAN], until: null });
    const shares = card("Share for a while");
    expect(await shares.findByText("Until you stop")).toBeVisible();

    await user.click(shares.getByRole("button", { name: "End sharing with Jan" }));

    await waitFor(() => {
      expect(card("Share for a while").queryByText("Until you stop")).toBeNull();
    });
    expect(calls.some((call) => call.method === "DELETE")).toBe(true);
  });

  it("asks for someone to share with before sharing for a while", async () => {
    const calls = locationApi(sharing());
    const { user } = openSharing();

    await user.click(await screen.findByRole("button", { name: "Share my location for a while" }));
    const dialog = within(
      await screen.findByRole("dialog", { name: "Share my location for a while" }),
    );
    await user.click(dialog.getByRole("button", { name: "Share" }));

    expect(dialog.getByRole("alert")).toHaveTextContent("Pick someone to share with.");
    expect(calls.some((call) => call.method === "POST")).toBe(false);
  });

  it("picks whom check-ins go to", async () => {
    const calls = locationApi(sharing());
    const { user } = openSharing();

    const chips = within(await screen.findByRole("group", { name: "Check-ins" }));
    expect(chips.getByRole("button", { name: "Tomek" })).toHaveAttribute("aria-pressed", "true");
    await user.click(chips.getByRole("button", { name: "Ola" }));

    await waitFor(() => {
      expect(puts(calls)).toEqual([
        {
          shareWith: [TOMEK, EWA],
          pausedUntil: null,
          stopped: false,
          checkInRecipients: [TOMEK, OLA],
        },
      ]);
    });
  });

  it("offers only members with access to Location, as the server refuses the others", async () => {
    locationApi(sharing({ membersWithAccess: [TOMEK, EWA, JAN] }));
    openSharing();

    const whoSees = within(await screen.findByRole("region", { name: "Who sees you" }));
    expect(whoSees.getByRole("switch", { name: "Jan" })).toBeVisible();
    expect(whoSees.queryByRole("switch", { name: "Ola" })).toBeNull();
    const chips = within(screen.getByRole("group", { name: "Check-ins" }));
    expect(chips.getByRole("button", { name: "Jan" })).toBeVisible();
    expect(chips.queryByRole("button", { name: "Ola" })).toBeNull();
  });

  it.each([
    { historyDays: 7, kept: "Kept 7 days, as an admin set for the family." },
    { historyDays: 1, kept: "Kept 1 day, as an admin set for the family." },
    { historyDays: 0, kept: "Only your newest position is kept, as an admin set for the family." },
  ] as const)(
    "says how long the family keeps the history: $historyDays days",
    async ({ historyDays, kept }) => {
      locationApi(sharing({ historyDays }));
      openSharing();

      await screen.findByRole("button", { name: "Delete my history" });
      expect(card("Your history").getByText(kept)).toBeVisible();
    },
  );

  it("deletes the member's own history once confirmed", async () => {
    const calls = locationApi(sharing());
    const { user } = openSharing();

    await user.click(await screen.findByRole("button", { name: "Delete my history" }));
    const dialog = within(
      await screen.findByRole("dialog", { name: "Delete your location history?" }),
    );
    expect(
      dialog.getByText(
        "This deletes every position kept for you, your newest one too, so nobody sees where you were. It can't be undone.",
      ),
    ).toBeVisible();
    expect(dialog.getByText(/^Backups keep deleted positions until newer backups/)).toBeVisible();
    await user.click(dialog.getByRole("button", { name: "Delete history" }));

    expect(await notifications().findByText("Your location history is deleted.")).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(
      calls.some(
        (call) =>
          call.method === "DELETE" && call.path === `/api/v1/location/members/${ANNA}/history`,
      ),
    ).toBe(true);
  });

  it("cancels deleting the history", async () => {
    const calls = locationApi(sharing());
    const { user } = openSharing();

    await user.click(await screen.findByRole("button", { name: "Delete my history" }));
    const dialog = within(
      await screen.findByRole("dialog", { name: "Delete your location history?" }),
    );
    await user.click(dialog.getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);
  });

  it("says why a change was refused", async () => {
    locationApi(sharing(), {
      routes: { [`PUT ${SHARING}`]: () => problem(problemTypes.sharedDevice, 403) },
    });
    const { user } = openSharing();

    await user.click(await screen.findByRole("switch", { name: "Jan" }));

    expect(
      await notifications().findByText(
        "This browser is signed in as a shared device, so it can't switch sharing on or add anyone.",
      ),
    ).toBeVisible();
    expect(screen.getByRole("switch", { name: "Jan" })).not.toBeChecked();
  });

  it("tells a Child without control that their location is always on", async () => {
    const calls = locationApi(sharing({ shareWith: [], decidesOwnLocation: false }), {
      session: signedInAs(ola),
    });
    const { user } = openSharing();

    expect(
      await screen.findByRole("heading", { name: "Your location is always on" }),
    ).toBeVisible();
    expect(
      screen.getByText("Anna, Tomek, and Ewa see you. A parent decides this for you."),
    ).toBeVisible();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByRole("region", { name: "Share for a while" })).toBeNull();
    const children = card("Other children");
    expect(
      children.getByText("Choose whether they see you too. Off until you choose."),
    ).toBeVisible();
    expect(children.getAllByRole("switch")).toHaveLength(1);

    await user.click(children.getByRole("switch", { name: "Jan" }));

    await waitFor(() => {
      expect(puts(calls)).toEqual([
        { shareWith: [JAN], pausedUntil: null, stopped: false, checkInRecipients: [TOMEK] },
      ]);
    });
  });

  it("reminds a Child with control what their parents see", async () => {
    locationApi(sharing({ shareWith: [ANNA, OLA], decidesOwnLocation: true }), {
      session: signedInAs(jan),
    });
    openSharing();

    expect(await screen.findByText(/^Anna and Ola see you\./)).toBeVisible();
    expect(
      screen.getByText(
        'When you pause or stop, your parents see "Paused until …" or "Not sharing", never nothing.',
      ),
    ).toBeVisible();
    expect(screen.getByRole("radio", { name: "Paused" })).toBeVisible();
    expect(card("Who sees you").getAllByRole("switch")).toHaveLength(4);
  });

  it("shows a member with view only that they don't share, and their history", async () => {
    locationApi(sharing({ shareWith: [] }), { permission: "view" });
    openSharing();

    expect(
      await screen.findByRole("heading", { name: "You see the map without sharing" }),
    ).toBeVisible();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByRole("region", { name: "Who sees you" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Check-ins" })).toBeNull();
    expect(screen.getByRole("button", { name: "Delete my history" })).toBeVisible();
  });
});
