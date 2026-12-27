import {
  changeLocationSharingSchema,
  createTemporaryShareSchema,
  ownLocationForRemindersSchema,
  problemTypes,
  setHomeOrAwayChoiceSchema,
  type HomeOrAwayChoice,
  type LocationSharing,
  type Member,
  type OwnLocationForReminders,
  type Permission,
  type Reminder,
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
const HOME_OR_AWAY = "/api/v1/location/home-or-away/me";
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
  historyDays: 7,
  // Everyone has access; the server leaves out the caller, which the page does too.
  membersWithAccess: members.map(({ id }) => id),
  ...overrides,
});

const homeOrAway = (overrides: Partial<HomeOrAwayChoice> = {}): HomeOrAwayChoice => ({
  connectionsMayKnow: false,
  decidedBy: "member",
  state: null,
  unknownBecause: null,
  connections: [
    { id: "61cfa374-8293-4b12-8354-6f708192a3b4", name: "Home Assistant" },
    { id: "72d0b485-93a4-4c23-9465-708192a3b4c5", name: "Hall lights" },
  ],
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

/**
 * The server: the member's sharing, kept as each PUT and temporary share leaves it, on top of the
 * platform's routes.
 */
function locationApi(
  initial: LocationSharing,
  {
    session = signedInAs(),
    permission = "edit",
    routes = {},
  }: {
    readonly session?: ReturnType<typeof signedInAs>;
    readonly permission?: Permission;
    readonly routes?: ApiRoutes;
  } = {},
) {
  let current = initial;
  return stubApi({
    "GET /api/v1/session": () => session,
    "GET /api/v1/modules": () => ({
      modules: [{ key: "location", on: true, requires: [], permission }],
    }),
    "GET /api/v1/members": () => ({ members }),
    [`GET ${SHARING}`]: () => current,
    [`GET ${HOME_OR_AWAY}`]: () => homeOrAway(),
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

function puts(calls: ReturnType<typeof stubApi>) {
  return calls.filter((call) => call.method === "PUT" && call.path === SHARING).map((c) => c.body);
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

const ownSwitchSchema = ownLocationForRemindersSchema.pick({ on: true });

/** The member's own reminders: one about themselves, set, and their switch. */
function ownReminders(ownLocation: OwnLocationForReminders): ApiRoutes {
  const batteries: Reminder = {
    id: SHARE_ID,
    text: "Buy batteries",
    memberId: ANNA,
    when: "arrive",
    place: { kind: "any", icon: "shopping" },
    repeat: "once",
    link: null,
    group: "set",
    setAt: "2026-12-12T10:00:00.000Z",
    lastCameAt: null,
    notWorking: null,
  };
  let current = ownLocation;
  return {
    "GET /api/v1/location/reminders": () => ({ reminders: [batteries], ownLocation: current }),
    "PUT /api/v1/location/reminders/own-location": (call) => {
      current = { ...current, ...ownSwitchSchema.parse(call.body) };
      return current;
    },
  };
}

const OWN_SWITCH = "Use my location for my own reminders";

describe("the member's own reminders on the Sharing tab", () => {
  it("says that pausing and stopping don't stop them", async () => {
    locationApi(sharing(), { routes: ownReminders({ on: true, blockedBy: null }) });
    const { user } = openSharing();

    expect(await screen.findByRole("switch", { name: OWN_SWITCH })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Pause" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Pause sharing" }));
    expect(dialog.getByRole("switch", { name: OWN_SWITCH })).toBeChecked();
    expect(
      dialog.getByText("Your phone still sends for 1 reminder. Nobody else sees it."),
    ).toBeVisible();
    await user.click(dialog.getByRole("button", { name: "Cancel" }));

    await user.click(screen.getByRole("button", { name: "Stop sharing" }));
    expect(
      await notifications().findByText(
        'Tomek and Ewa see "Not sharing". Still used for your own reminders.',
      ),
    ).toBeVisible();
    expect(
      await screen.findByText(
        'Tomek and Ewa see "Not sharing". Your phone still sends for 1 of your own reminders, and nobody else sees it.',
      ),
    ).toBeVisible();
  });

  it("switches the member's location for them off, and the phone then takes none", async () => {
    locationApi(sharing({ stopped: true }), {
      routes: ownReminders({ on: true, blockedBy: null }),
    });
    const { user } = openSharing();
    await user.click(await screen.findByRole("switch", { name: OWN_SWITCH }));
    expect(await screen.findByText(/Your phone takes no positions\.$/)).toBeVisible();
    expect(screen.getByRole("switch", { name: OWN_SWITCH })).not.toBeChecked();
  });

  it("has no switch on a shared device", async () => {
    const calls = locationApi(sharing(), {
      routes: ownReminders({ on: false, blockedBy: "shared-device" }),
    });
    openSharing();
    await screen.findByRole("heading", { name: "You're sharing with Tomek and Ewa" });
    await waitFor(() => {
      expect(calls.some((call) => call.path === "/api/v1/location/reminders")).toBe(true);
    });
    expect(screen.queryByRole("switch", { name: OWN_SWITCH })).toBeNull();
  });

  it("still says on a shared device that the phone goes on sending", async () => {
    locationApi(sharing(), { routes: ownReminders({ on: true, blockedBy: "shared-device" }) });
    const { user } = openSharing();
    await user.click(await screen.findByRole("button", { name: "Pause" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Pause sharing" }));
    expect(
      await dialog.findByText("Your phone still sends for 1 reminder. Nobody else sees it."),
    ).toBeVisible();
    expect(dialog.queryByRole("switch")).toBeNull();
    await user.click(dialog.getByRole("button", { name: "Cancel" }));

    await user.click(screen.getByRole("button", { name: "Stop sharing" }));
    expect(await screen.findByText(/Your phone still sends for 1 of your own/)).toBeVisible();
  });
});

describe("the Sharing tab", () => {
  it("says whom a Parent shares with, and lets them choose who sees them", async () => {
    const calls = locationApi(sharing());
    const { user } = openSharing();

    expect(
      await screen.findByRole("heading", { name: "You're sharing with Tomek and Ewa" }),
    ).toBeVisible();
    expect(
      screen.getByText("Your Android phone sends your location. This browser never does."),
    ).toBeVisible();
    const whoSees = card("Who sees you");
    expect(whoSees.queryByRole("switch", { name: "Anna" })).toBeNull();
    expect(whoSees.getByRole("switch", { name: "Tomek" })).toBeChecked();
    expect(whoSees.getByRole("switch", { name: "Ewa" })).toBeChecked();
    expect(whoSees.getByRole("switch", { name: "Jan" })).not.toBeChecked();
    expect(whoSees.getAllByText("Child")).toHaveLength(2);

    await user.click(whoSees.getByRole("switch", { name: "Jan" }));

    await waitFor(() => {
      expect(card("Who sees you").getByRole("switch", { name: "Jan" })).toBeChecked();
    });
    expect(puts(calls)).toEqual([
      {
        shareWith: [TOMEK, EWA, JAN],
        pausedUntil: null,
        stopped: false,
        checkInRecipients: [TOMEK],
      },
    ]);
    expect(
      screen.getByRole("heading", { name: "You're sharing with Tomek, Ewa, and Jan" }),
    ).toBeVisible();
  });

  it("says a member shares with nobody, with nothing to pause", async () => {
    locationApi(sharing({ shareWith: [] }));
    openSharing();

    expect(
      await screen.findByRole("heading", { name: "You're not sharing with anyone" }),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Stop sharing" })).toBeNull();
  });

  it("says until when sharing is paused, and resumes it early", async () => {
    const until = new Date(Date.now() + 2 * HOUR_MS);
    const time = new Intl.DateTimeFormat("en", { timeStyle: "short" }).format(until);
    const calls = locationApi(sharing({ pausedUntil: until.toISOString() }));
    const { user } = openSharing();

    // Two hours on may be tomorrow, said with its day; the time is in it either way.
    const heading = await screen.findByRole("heading", { name: /^Paused until / });
    expect(heading).toHaveTextContent(time);
    expect(
      screen.getByText(/Tomek and Ewa see "Paused until .*"\. Sharing starts again/),
    ).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Resume sharing" }));

    expect(
      await screen.findByRole("heading", { name: "You're sharing with Tomek and Ewa" }),
    ).toBeVisible();
    expect(puts(calls)).toEqual([
      { shareWith: [TOMEK, EWA], pausedUntil: null, stopped: false, checkInRecipients: [TOMEK] },
    ]);
  });

  it("keeps whom a member chose while stopped, and shares again", async () => {
    const calls = locationApi(sharing({ stopped: true }));
    const { user } = openSharing();

    expect(await screen.findByRole("heading", { name: "You're not sharing" })).toBeVisible();
    expect(
      screen.getByText('Tomek and Ewa see "Not sharing". Your phone takes no positions.'),
    ).toBeVisible();
    const whoSees = card("Who sees you when you share");
    expect(whoSees.getByText("Kept as you set it.")).toBeVisible();
    expect(whoSees.getByRole("switch", { name: "Tomek" })).toBeChecked();
    expect(whoSees.getByRole("switch", { name: "Tomek" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Share again" }));

    expect(
      await screen.findByRole("heading", { name: "You're sharing with Tomek and Ewa" }),
    ).toBeVisible();
    expect(puts(calls)).toEqual([
      { shareWith: [TOMEK, EWA], pausedUntil: null, stopped: false, checkInRecipients: [TOMEK] },
    ]);
  });

  it("stops sharing at once, and Undo shares again", async () => {
    const calls = locationApi(sharing());
    const { user } = openSharing();

    await user.click(await screen.findByRole("button", { name: "Stop sharing" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await notifications().findByText("You stopped sharing")).toBeVisible();
    expect(notifications().getByText('Tomek and Ewa see "Not sharing".')).toBeVisible();
    expect(await screen.findByRole("heading", { name: "You're not sharing" })).toBeVisible();

    await user.click(notifications().getByRole("button", { name: "Undo" }));

    expect(
      await screen.findByRole("heading", { name: "You're sharing with Tomek and Ewa" }),
    ).toBeVisible();
    expect(puts(calls)).toEqual([
      { shareWith: [TOMEK, EWA], pausedUntil: null, stopped: true, checkInRecipients: [TOMEK] },
      { shareWith: [TOMEK, EWA], pausedUntil: null, stopped: false, checkInRecipients: [TOMEK] },
    ]);
  });

  it("keeps a change made after stopping when Undo shares again", async () => {
    const calls = locationApi(sharing());
    const { user } = openSharing();

    await user.click(await screen.findByRole("button", { name: "Stop sharing" }));
    expect(await screen.findByRole("heading", { name: "You're not sharing" })).toBeVisible();
    await user.click(
      within(screen.getByRole("group", { name: "Check-ins" })).getByRole("button", { name: "Ewa" }),
    );
    await waitFor(() => {
      expect(puts(calls)).toHaveLength(2);
    });
    await user.click(notifications().getByRole("button", { name: "Undo" }));

    expect(
      await screen.findByRole("heading", { name: "You're sharing with Tomek and Ewa" }),
    ).toBeVisible();
    expect(puts(calls).at(-1)).toEqual({
      shareWith: [TOMEK, EWA],
      pausedUntil: null,
      stopped: false,
      checkInRecipients: [TOMEK, EWA],
    });
  });

  it("pauses for an hour", async () => {
    const calls = locationApi(sharing());
    const { user } = openSharing();

    await user.click(await screen.findByRole("button", { name: "Pause" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Pause sharing" }));
    expect(
      dialog.getByText(
        'Tomek and Ewa see "Paused until …" instead of where you are. Place alerts about you stop until then.',
      ),
    ).toBeVisible();
    expect(dialog.getByRole("radio", { name: /For 1 hour/ })).toBeChecked();
    const before = Date.now();
    await user.click(dialog.getByRole("button", { name: /^Pause until / }));

    expect(await screen.findByRole("heading", { name: /^Paused until / })).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
    const body = changeLocationSharingSchema.parse(puts(calls)[0]);
    const until = new Date(body.pausedUntil ?? "").getTime();
    expect(until).toBeGreaterThanOrEqual(before + HOUR_MS - 5_000);
    expect(until).toBeLessThanOrEqual(Date.now() + HOUR_MS);
  });

  it("pauses until a time, the button saying it", async () => {
    const calls = locationApi(sharing());
    const { user } = openSharing();

    await user.click(await screen.findByRole("button", { name: "Pause" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Pause sharing" }));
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

    await waitFor(() => {
      expect(puts(calls)).toHaveLength(1);
    });
    const body = changeLocationSharingSchema.parse(puts(calls)[0]);
    const until = new Date(body.pausedUntil ?? "");
    expect([until.getHours(), until.getMinutes()]).toEqual([18, 30]);
    expect(until.getTime()).toBeGreaterThan(Date.now());
    expect(until.getTime()).toBeLessThanOrEqual(Date.now() + 24 * HOUR_MS);
  });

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

  it("tells a Child without control that they share with their parents", async () => {
    const calls = locationApi(sharing({ shareWith: [], decidesOwnLocation: false }), {
      session: signedInAs(ola),
    });
    const { user } = openSharing();

    expect(
      await screen.findByRole("heading", { name: "You share with your parents" }),
    ).toBeVisible();
    expect(
      screen.getByText(
        "Anna, Tomek, and Ewa see where you are. A parent decides this for you, so you can't pause or stop it here. Your Android phone sends your location.",
      ),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Stop sharing" })).toBeNull();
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

    expect(
      await screen.findByRole("heading", { name: "You're sharing with Anna and Ola" }),
    ).toBeVisible();
    expect(screen.getByText(/You decide about your location\./)).toBeVisible();
    expect(
      screen.getByText(
        'When you pause or stop, your parents see "Paused until …" or "Not sharing", never nothing.',
      ),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Pause" })).toBeVisible();
    expect(card("Who sees you").getAllByRole("switch")).toHaveLength(4);
  });

  it("shows a member with view only that they don't share, and their history", async () => {
    locationApi(sharing({ shareWith: [] }), { permission: "view" });
    openSharing();

    expect(
      await screen.findByRole("heading", { name: "You see the map without sharing" }),
    ).toBeVisible();
    expect(screen.queryByRole("region", { name: "Who sees you" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Check-ins" })).toBeNull();
    expect(screen.getByRole("button", { name: "Delete my history" })).toBeVisible();
  });
});

describe("home or away, on the Sharing tab", () => {
  const MAY_KNOW = { name: "Connections may know when I'm home" };

  it("is off to start, names who would be told, and once on says what they're told now", async () => {
    let choice = homeOrAway();
    const calls = locationApi(sharing(), {
      routes: {
        [`GET ${HOME_OR_AWAY}`]: () => choice,
        [`PUT ${HOME_OR_AWAY}`]: (call) => {
          const { connectionsMayKnow } = setHomeOrAwayChoiceSchema.parse(call.body);
          choice = homeOrAway({ connectionsMayKnow, state: "away" });
          return choice;
        },
      },
    });
    const { user } = openSharing();

    const mayKnow = await screen.findByRole("switch", MAY_KNOW);
    expect(mayKnow).not.toBeChecked();
    expect(mayKnow).toHaveAccessibleDescription(
      'They learn "home", "away" or "unknown". Never where you are, since when or why. Told: Home Assistant and Hall lights.',
    );
    expect(screen.queryByText(/they're told/i)).toBeNull();

    await user.click(mayKnow);

    expect(await screen.findByText("Right now they're told: away")).toBeVisible();
    expect(mayKnow).toBeChecked();
    expect(
      calls.filter((call) => call.method === "PUT").map(({ path, body }) => ({ path, body })),
    ).toEqual([{ path: HOME_OR_AWAY, body: { connectionsMayKnow: true } }]);

    // Stopping changes what they're told, so it is read again.
    choice = homeOrAway({
      connectionsMayKnow: true,
      state: "unknown",
      unknownBecause: "not-sharing",
    });
    await user.click(screen.getByRole("button", { name: "Stop sharing" }));
    expect(
      await screen.findByText("They're told unknown, as you're not sharing your location."),
    ).toBeVisible();
  });

  it("says it is still off when that couldn't be saved", async () => {
    locationApi(sharing(), {
      routes: { [`PUT ${HOME_OR_AWAY}`]: () => problem(problemTypes.internalError, 500) },
    });
    const { user } = openSharing();

    await user.click(await screen.findByRole("switch", MAY_KNOW));

    expect(
      await screen.findByText("That couldn't be saved, so it's still off. Try again."),
    ).toBeVisible();
    expect(screen.getByRole("switch", MAY_KNOW)).not.toBeChecked();
  });

  it("leads to Places while no place is Home, also for a member who only views", async () => {
    locationApi(sharing({ shareWith: [] }), {
      permission: "view",
      routes: {
        [`GET ${HOME_OR_AWAY}`]: () =>
          homeOrAway({
            connectionsMayKnow: true,
            state: "unknown",
            unknownBecause: "no-home",
            connections: [],
          }),
      },
    });
    openSharing();

    expect(await screen.findByRole("switch", MAY_KNOW)).toHaveAccessibleDescription(
      /Nothing asks for it now\. If you say yes, you're told when a connection is added later\.$/,
    );
    expect(
      screen.getByRole("link", { name: "A parent can choose it under Places" }),
    ).toHaveAttribute("href", "/location/places");
  });

  it("shows a Child without control the choice, which a Parent makes", async () => {
    locationApi(sharing({ shareWith: [], decidesOwnLocation: false }), {
      session: signedInAs(ola),
      routes: {
        [`GET ${HOME_OR_AWAY}`]: () =>
          homeOrAway({ connectionsMayKnow: true, decidedBy: "parent", state: "home" }),
      },
    });
    openSharing();

    const mayKnow = await screen.findByRole("switch", MAY_KNOW);
    expect(mayKnow).toBeChecked();
    expect(mayKnow).toBeDisabled();
    expect(
      screen.getByText("A parent decides this for you. You're told when it changes."),
    ).toBeVisible();
    expect(screen.getByText("Right now they're told: home")).toBeVisible();
  });
});
