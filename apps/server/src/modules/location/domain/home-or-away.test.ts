import { describe, expect, it } from "vitest";
import {
  HOME_EVENT_MAX_AGE_MS,
  homeOrAwayOf,
  isEveryoneOut,
  isRecentHomeTransition,
  netHomeTransition,
  type HomeTransition,
  type Whereabouts,
} from "./home-or-away.ts";
import {
  defaultSharingSettings,
  type LocationMember,
  type SharingSettings,
} from "./who-sees-whom.ts";

const NOW = new Date("2027-03-10T10:00:00.000Z");
const HOUR_MS = 60 * 60 * 1000;

function ago(ms: number): Date {
  return new Date(NOW.getTime() - ms);
}

const dad: LocationMember = { memberId: "dad", role: "parent", permission: "edit" };
const mum: LocationMember = { memberId: "mum", role: "parent", permission: "edit" };
const ola: LocationMember = { memberId: "ola", role: "child", permission: "edit" };

const atHome: Whereabouts = {
  latest: { recordedAt: ago(1000), silentAtRest: null },
  phone: null,
  home: "inside",
};

/** Dad's, who shares with Mum. */
function stateOf(
  settings: Partial<SharingSettings> = {},
  whereabouts: Partial<Whereabouts> = {},
  member = dad,
  family = [dad, mum],
): string {
  const sharing = {
    settings: {
      ...defaultSharingSettings(member.memberId),
      chosenViewerIds: ["mum"],
      ...settings,
    },
    temporaryShares: [],
  };
  const now = homeOrAwayOf(member, sharing, family, { ...atHome, ...whereabouts }, NOW);
  return now.unknownBecause ?? now.state;
}

describe("whether a member is home", () => {
  it("is home inside Home and away outside it", () => {
    expect(stateOf()).toBe("home");
    expect(stateOf({}, { home: "outside" })).toBe("away");
  });

  it("is unknown for the first reason that holds: sharing, then Home, then the phone, then the position", () => {
    const nothing: Whereabouts = {
      latest: undefined,
      phone: { state: "location-off", at: NOW },
      home: "not-marked",
    };
    expect(stateOf({}, nothing, { ...dad, permission: "view" })).toBe("not-sharing");
    expect(stateOf({ stopped: true }, nothing)).toBe("not-sharing");
    expect(stateOf({ pausedUntil: new Date(NOW.getTime() + 1) }, nothing)).toBe("paused");
    expect(stateOf({ chosenViewerIds: [] }, nothing)).toBe("shares-with-nobody");
    expect(stateOf({}, nothing)).toBe("no-home");
    expect(stateOf({}, { ...nothing, home: "outside" })).toBe("location-off");
    expect(stateOf({}, { latest: undefined })).toBe("no-recent-position");
    expect(stateOf({}, { latest: { recordedAt: ago(2 * HOUR_MS), silentAtRest: null } })).toBe(
      "no-recent-position",
    );
    expect(stateOf({}, { home: "unsure" })).toBe("position-not-precise");
  });

  it("never says a Child without control stopped, as they can't", () => {
    expect(stateOf({ chosenViewerIds: [] }, {}, ola, [ola])).toBe("shares-with-nobody");
  });
});

describe("everyone is out", () => {
  it("needs someone who shares it, and every one of them away", () => {
    expect(isEveryoneOut([])).toBe(false);
    expect(isEveryoneOut([{ state: "away" }, { state: "away" }])).toBe(true);
    expect(isEveryoneOut([{ state: "away" }, { state: "unknown" }])).toBe(false);
    expect(isEveryoneOut([{ state: "away" }, { state: "home" }])).toBe(false);
  });
});

describe("a home transition", () => {
  const arrived: HomeTransition = { kind: "arrived", at: ago(2000) };
  const left: HomeTransition = { kind: "left", at: ago(1000) };

  it("is told of for 30 minutes", () => {
    expect(isRecentHomeTransition({ kind: "left", at: ago(HOME_EVENT_MAX_AGE_MS) }, NOW)).toBe(
      true,
    );
    expect(isRecentHomeTransition({ kind: "left", at: ago(HOME_EVENT_MAX_AGE_MS + 1) }, NOW)).toBe(
      false,
    );
  });

  it("counts for a batch only when it ends elsewhere than it began", () => {
    expect(netHomeTransition([])).toBeUndefined();
    expect(netHomeTransition([left])).toBe(left);
    expect(netHomeTransition([arrived, left])).toBeUndefined();
    const lastArrival: HomeTransition = { kind: "arrived", at: NOW };
    expect(netHomeTransition([arrived, left, lastArrival])).toBe(lastArrival);
  });
});
