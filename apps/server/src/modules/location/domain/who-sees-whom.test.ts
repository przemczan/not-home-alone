import { describe, expect, it } from "vitest";
import {
  addsViewers,
  defaultSharingSettings,
  locationState,
  onSince,
  ownSharingState,
  plannedSharing,
  sharingViewerIds,
  shownChanges,
  shownTo,
  switched,
  turnsOn,
  type LocationMember,
  type MemberSharing,
  type SharingSettings,
  type ShownState,
  type TemporaryShare,
} from "./who-sees-whom.ts";

const now = new Date("2026-12-19T12:00:00.000Z");
const inAnHour = new Date("2026-12-19T13:00:00.000Z");
const inTwoHours = new Date("2026-12-19T14:00:00.000Z");
const anHourAgo = new Date("2026-12-19T11:00:00.000Z");

const mum: LocationMember = { memberId: "mum", role: "parent", permission: "edit" };
const dad: LocationMember = { memberId: "dad", role: "parent", permission: "view" };
const gran: LocationMember = { memberId: "gran", role: "parent", permission: "none" };
const ola: LocationMember = { memberId: "ola", role: "child", permission: "edit" };
const tom: LocationMember = { memberId: "tom", role: "child", permission: "edit" };
const family = [mum, dad, gran, ola, tom];

/** The member's sharing with their location On, unless `settings` says otherwise. */
function sharingOf(
  member: LocationMember,
  settings: Partial<SharingSettings> = {},
  temporaryShares: readonly TemporaryShare[] = [],
): MemberSharing {
  return {
    settings: { ...defaultSharingSettings(member.memberId), stopped: false, ...settings },
    temporaryShares,
  };
}

function temporaryShare(viewerIds: readonly string[], until: Date | null): TemporaryShare {
  return { id: "share-1", memberId: mum.memberId, viewerIds, from: anHourAgo, until };
}

const sharing: ShownState = { kind: "sharing" };
const notSharing: ShownState = { kind: "not-sharing" };

describe("who sees whom", () => {
  it("lets a Parent share with nobody until they choose", () => {
    expect(shownTo(mum, sharingOf(mum), family, now)).toEqual(new Map());
  });

  it("shares a Parent with the members they chose who have view or edit, never themselves", () => {
    const chosen = sharingOf(mum, { chosenViewerIds: ["dad", "gran", "mum", "ola"] });

    expect(sharingViewerIds(mum, chosen, family, now)).toEqual(new Set(["dad", "ola"]));
  });

  it("shares a Child without control with every Parent who has view or edit and the Children they chose", () => {
    expect(sharingViewerIds(ola, sharingOf(ola), family, now)).toEqual(new Set(["mum", "dad"]));
    expect(
      sharingViewerIds(ola, sharingOf(ola, { chosenViewerIds: ["tom"] }), family, now),
    ).toEqual(new Set(["mum", "dad", "tom"]));
  });

  it("ignores a pause or stop of a Child without control", () => {
    const held = sharingOf(ola, { stopped: true, pausedUntil: inAnHour });

    expect(sharingViewerIds(ola, held, family, now)).toEqual(new Set(["mum", "dad"]));
  });

  it("shows a paused or stopped Parent as such to the members they chose, temporary viewers included", () => {
    const paused = sharingOf(mum, { chosenViewerIds: ["dad"], pausedUntil: inAnHour }, [
      temporaryShare(["tom"], inTwoHours),
    ]);
    const stopped = sharingOf(mum, { chosenViewerIds: ["dad"], stopped: true });

    expect(shownTo(mum, paused, family, now)).toEqual(
      new Map([
        ["dad", { kind: "paused", until: inAnHour }],
        ["tom", { kind: "paused", until: inAnHour }],
      ]),
    );
    expect(shownTo(mum, stopped, family, now)).toEqual(new Map([["dad", notSharing]]));
  });

  it("takes a pause that passed as no pause", () => {
    const passed = sharingOf(mum, { chosenViewerIds: ["dad"], pausedUntil: anHourAgo });

    expect(shownTo(mum, passed, family, now)).toEqual(new Map([["dad", sharing]]));
  });

  it("shows a Child with control to every Parent at least as not sharing", () => {
    const withControl = sharingOf(ola, { decidesOwnLocation: true, chosenViewerIds: ["tom"] });

    expect(shownTo(ola, withControl, family, now)).toEqual(
      new Map<string, ShownState>([
        ["tom", sharing],
        ["mum", notSharing],
        ["dad", notSharing],
      ]),
    );
  });

  it("shows a paused Child with control to every Parent as paused", () => {
    const paused = sharingOf(ola, { decidesOwnLocation: true, pausedUntil: inAnHour });

    expect(shownTo(ola, paused, family, now).get("dad")).toEqual({
      kind: "paused",
      until: inAnHour,
    });
  });

  it("adds a temporary share's viewers while it lasts, and only those with view or edit", () => {
    const active = sharingOf(mum, {}, [temporaryShare(["tom", "gran"], inAnHour)]);
    const ended = sharingOf(mum, {}, [temporaryShare(["tom"], anHourAgo)]);

    expect(sharingViewerIds(mum, active, family, now)).toEqual(new Set(["tom"]));
    expect(sharingViewerIds(mum, ended, family, now)).toEqual(new Set());
  });

  it("shows a member without edit to nobody", () => {
    expect(shownTo(dad, sharingOf(dad, { chosenViewerIds: ["mum"] }), family, now)).toEqual(
      new Map(),
    );
  });

  it("tells whether a change lets anyone new see the member", () => {
    const before = sharingOf(mum, { chosenViewerIds: ["dad"] });
    const fewer = sharingOf(mum, { chosenViewerIds: [] });
    const more = sharingOf(mum, { chosenViewerIds: ["dad", "ola"] });

    expect(addsViewers(mum, before, fewer, family, now)).toBe(false);
    expect(addsViewers(mum, before, more, family, now)).toBe(true);
  });

  it("counts a viewer added behind a pause, and a pause ended, as letting someone new see the member", () => {
    const paused = sharingOf(mum, { chosenViewerIds: ["dad"], pausedUntil: inAnHour });
    const pausedWithMore = sharingOf(mum, {
      chosenViewerIds: ["dad", "ola"],
      pausedUntil: inAnHour,
    });
    const pausedLonger = sharingOf(mum, { chosenViewerIds: ["dad"], pausedUntil: inTwoHours });
    const pausedWithShare = sharingOf(mum, { chosenViewerIds: ["dad"], pausedUntil: inAnHour }, [
      temporaryShare(["tom"], inTwoHours),
    ]);
    const resumed = sharingOf(mum, { chosenViewerIds: ["dad"] });

    expect(addsViewers(mum, paused, pausedWithMore, family, now)).toBe(true);
    expect(addsViewers(mum, paused, pausedWithShare, family, now)).toBe(true);
    expect(addsViewers(mum, paused, resumed, family, now)).toBe(true);
    expect(addsViewers(mum, paused, pausedLonger, family, now)).toBe(false);
  });
});

describe("planned sharing", () => {
  it("plans the chosen viewers from now on", () => {
    expect(plannedSharing(mum, sharingOf(mum, { chosenViewerIds: ["dad"] }), family, now)).toEqual(
      new Map([["dad", [{ from: now, to: null }]]]),
    );
  });

  it("starts the chosen viewers' stretch when a pause ends, and plans nothing while stopped", () => {
    const paused = sharingOf(mum, { chosenViewerIds: ["dad"], pausedUntil: inAnHour });
    const stopped = sharingOf(mum, { chosenViewerIds: ["dad"], stopped: true });

    expect(plannedSharing(mum, paused, family, now)).toEqual(
      new Map([["dad", [{ from: inAnHour, to: null }]]]),
    );
    expect(plannedSharing(mum, stopped, family, now)).toEqual(new Map());
  });

  it("plans a temporary share up to its end, after any pause, merged with the chosen stretch", () => {
    const paused = sharingOf(mum, { chosenViewerIds: ["dad"], pausedUntil: inAnHour }, [
      temporaryShare(["tom", "dad"], inTwoHours),
    ]);

    expect(plannedSharing(mum, paused, family, now)).toEqual(
      new Map([
        ["dad", [{ from: inAnHour, to: null }]],
        ["tom", [{ from: inAnHour, to: inTwoHours }]],
      ]),
    );
  });

  it("plans a Child without control from now on whatever their pause", () => {
    const held = sharingOf(ola, { pausedUntil: inAnHour });

    expect(plannedSharing(ola, held, family, now)).toEqual(
      new Map([
        ["mum", [{ from: now, to: null }]],
        ["dad", [{ from: now, to: null }]],
      ]),
    );
  });
});

describe("shown changes", () => {
  it("shows a viewer who starts seeing the position and hides one who stops", () => {
    const changes = shownChanges(
      new Map([["dad", sharing]]),
      new Map<string, ShownState>([
        ["dad", notSharing],
        ["tom", sharing],
      ]),
    );

    expect(changes).toEqual(
      new Map([
        ["dad", "hidden"],
        ["tom", "shown"],
      ]),
    );
  });

  it("shows a viewer whose state changed while one remains, and hides one left with none", () => {
    const changes = shownChanges(
      new Map<string, ShownState>([
        ["dad", notSharing],
        ["mum", notSharing],
      ]),
      new Map([["dad", { kind: "paused", until: inAnHour }]]),
    );

    expect(changes).toEqual(
      new Map([
        ["dad", "shown"],
        ["mum", "hidden"],
      ]),
    );
  });

  it("tells nobody whose state stayed the same", () => {
    const paused: ShownState = { kind: "paused", until: inAnHour };

    expect(
      shownChanges(
        new Map([["dad", paused]]),
        new Map([["dad", { kind: "paused", until: new Date(inAnHour) }]]),
      ),
    ).toEqual(new Map());
  });
});

describe("own sharing state", () => {
  it("is on while someone sees the member", () => {
    expect(ownSharingState(ola, sharingOf(ola), family, now)).toBe("on");
    expect(ownSharingState(mum, sharingOf(mum, { chosenViewerIds: ["dad"] }), family, now)).toBe(
      "on",
    );
  });

  it("is off while nobody sees them, they stopped, or they can't share", () => {
    expect(ownSharingState(mum, sharingOf(mum), family, now)).toBe("off");
    expect(
      ownSharingState(
        mum,
        sharingOf(mum, { chosenViewerIds: ["dad"], stopped: true }),
        family,
        now,
      ),
    ).toBe("off");
    expect(ownSharingState(dad, sharingOf(dad, { chosenViewerIds: ["mum"] }), family, now)).toBe(
      "off",
    );
  });

  it("is paused while a pause holds, whether or not anyone would see them", () => {
    expect(ownSharingState(mum, sharingOf(mum, { pausedUntil: inAnHour }), family, now)).toBe(
      "paused",
    );
    expect(
      ownSharingState(
        mum,
        sharingOf(mum, { chosenViewerIds: ["dad"], pausedUntil: anHourAgo }),
        family,
        now,
      ),
    ).toBe("on");
  });

  it("ignores a pause or stop left on a Child without control", () => {
    expect(ownSharingState(ola, sharingOf(ola, { stopped: true }), family, now)).toBe("on");
  });
});

describe("the switch", () => {
  it("is Off for a new member", () => {
    const newMember = { settings: defaultSharingSettings("mum"), temporaryShares: [] };
    expect(locationState(mum, newMember, now)).toBe("off");
  });

  it("is on with nobody, always on for a Child without control, and off for view alone", () => {
    expect(locationState(mum, sharingOf(mum), now)).toBe("on");
    expect(locationState(mum, sharingOf(mum, { pausedUntil: inAnHour }), now)).toBe("paused");
    expect(locationState(mum, sharingOf(mum, { stopped: true }), now)).toBe("off");
    expect(locationState(ola, sharingOf(ola, { stopped: true }), now)).toBe("on");
    expect(locationState(dad, sharingOf(dad), now)).toBe("off");
  });

  it("knows since when it has been on without a break", () => {
    const off = switched(mum, sharingOf(mum), { to: "off" }, now);
    const on = switched(mum, sharingOf(mum, off), { to: "on" }, now);
    const paused = switched(mum, sharingOf(mum, on), { to: "paused", until: inAnHour }, now);

    expect(onSince(mum, sharingOf(mum, off), now)).toBeNull();
    expect(onSince(mum, sharingOf(mum, on), inAnHour)).toEqual(now);
    expect(switched(mum, sharingOf(mum, on), { to: "on" }, inAnHour).onSince).toEqual(now);
    expect(onSince(mum, sharingOf(mum, paused), now)).toBeNull();
    expect(onSince(mum, sharingOf(mum, paused), inTwoHours)).toEqual(inAnHour);
  });

  it("goes off with the last share when it was on for shares only", () => {
    const settings = { chosenViewerIds: ["ola"], onForSharesOnly: true };
    const during = sharingOf(mum, settings, [temporaryShare(["dad"], inAnHour)]);

    expect(locationState(mum, during, now)).toBe("on");
    expect(locationState(mum, during, inAnHour)).toBe("off");
    expect(sharingViewerIds(mum, during, family, inAnHour)).toEqual(new Set());
    expect(plannedSharing(mum, during, family, now)).toEqual(
      new Map([
        ["ola", [{ from: now, to: inAnHour }]],
        ["dad", [{ from: now, to: inAnHour }]],
      ]),
    );
  });

  it("turns on from Off, also into a pause, and by ending a pause sooner", () => {
    const [on, off] = [sharingOf(mum), sharingOf(mum, { stopped: true })];
    const [short, long] = [
      sharingOf(mum, { pausedUntil: inAnHour }),
      sharingOf(mum, { pausedUntil: inTwoHours }),
    ];

    expect(turnsOn(off, on, now)).toBe(true);
    expect(turnsOn(off, long, now)).toBe(true);
    expect(turnsOn(long, short, now)).toBe(true);
    expect(turnsOn(short, long, now)).toBe(false);
    expect(turnsOn(on, short, now)).toBe(false);
  });
});
