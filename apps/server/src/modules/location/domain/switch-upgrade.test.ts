import { describe, expect, it } from "vitest";
import {
  settingsNeverStored,
  upgradeToSwitch,
  type BeforeSwitch,
  type SwitchNotice,
} from "./switch-upgrade.ts";
import {
  locationState,
  sharingViewerIds,
  type LocationMember,
  type LocationState,
  type SharingSettings,
  type TemporaryShare,
} from "./who-sees-whom.ts";

const NOW = new Date("2026-12-30T12:00:00Z");
const LATER = new Date("2026-12-30T14:00:00Z");
const dad: LocationMember = { memberId: "dad", role: "parent", permission: "edit" };
const mum: LocationMember = { memberId: "mum", role: "parent", permission: "edit" };

type Stored = "on" | "paused" | "off";

function stored(state: Stored, chosenViewerIds: readonly string[]): SharingSettings {
  const settings = { ...settingsNeverStored("dad"), chosenViewerIds };
  if (state === "off") return { ...settings, stopped: true, onSince: null };
  return state === "on" ? settings : { ...settings, pausedUntil: LATER, onSince: LATER };
}

function before(state: Stored, given: Partial<BeforeSwitch> = {}, people = false): BeforeSwitch {
  return {
    member: dad,
    sharing: { settings: stored(state, people ? ["mum"] : []), temporaryShares: [] },
    family: [dad, mum],
    ownRemindersAllowed: false,
    ownRemindersSet: 0,
    connections: "no",
    connectionsAsk: false,
    ...given,
  };
}

function stateAfter(given: BeforeSwitch, now = NOW): LocationState {
  const { settings } = upgradeToSwitch(given, NOW);
  return locationState(dad, { ...given.sharing, settings }, now);
}

const allowed = { ownRemindersAllowed: true, ownRemindersSet: 2 };
const also = { connections: "also", connectionsAsk: true } as const;
const older = { connections: "older", connectionsAsk: true } as const;

function told(news: SwitchNotice["news"], reminders: number, integrations = false): SwitchNotice {
  return { news, reminders, integrations };
}

describe("upgradeToSwitch", () => {
  it.each<[string, BeforeSwitch, LocationState, SwitchNotice | null]>([
    ["1, however much is allowed", before("on", { ...allowed, ...also }, true), "on", null],
    ["1, a reminder without its yes", before("on", { ownRemindersSet: 1 }, true), "on", null],
    ["2", before("on", { ownRemindersSet: 1 }), "off", null],
    ["3", before("on", older), "off", null],
    ["4", before("on", also), "on", null],
    ["4, sent already", before("on", { ...also, ownRemindersSet: 1 }), "on", told("works", 1)],
    [
      "4, only a reminder would start the phone",
      before("on", { connections: "also", ownRemindersSet: 1 }),
      "off",
      told("waits", 1),
    ],
    ["5", before("on", allowed), "on", null],
    ["6", before("on", { ...allowed, ...older }), "on", null],
    ["7", before("paused", { ...older, ownRemindersSet: 1 }, true), "paused", null],
    ["8", before("paused", allowed, true), "paused", told("paused", 2)],
    ["9", before("paused", also, true), "paused", told("paused", 0, true)],
    ["9, nothing asks", before("paused", { connections: "also" }, true), "paused", null],
    ["10", before("paused", { ...allowed, ...also }, true), "paused", told("paused", 2, true)],
    ["11", before("paused", { ownRemindersSet: 1 }), "off", null],
    ["12", before("paused", older), "off", null],
    ["13", before("paused", { ...allowed, ...older }), "paused", told("paused", 2)],
    ["14", before("paused", also), "paused", told("paused", 0, true)],
    ["14, as in 4", before("paused", { connections: "also", ownRemindersSet: 1 }), "off", null],
    ["15", before("off", { ownRemindersSet: 1 }), "off", null],
    ["16", before("off", older, true), "off", null],
    ["17", before("off", { ...allowed, ...older }, true), "off", told("stopped", 2)],
    ["17, none set", before("off", { ownRemindersAllowed: true }), "off", null],
    ["18", before("off", also), "off", told("stopped", 0, true)],
    ["19", before("off", { ...allowed, ...also }), "off", told("stopped", 2, true)],
  ])("row %s", (_row, given, state, notice) => {
    expect(stateAfter(given)).toBe(state);
    const after = upgradeToSwitch(given, NOW);
    expect(after.notice).toEqual(notice);
    // The same people see them as before, now and once a pause ends.
    for (const now of [NOW, LATER]) {
      expect(
        sharingViewerIds(dad, { ...given.sharing, settings: after.settings }, [dad, mum], now),
      ).toEqual(sharingViewerIds(dad, given.sharing, [dad, mum], now));
    }
  });

  it("is On for a share for a while alone, and then what the rest of their choices say", () => {
    const share: TemporaryShare = {
      id: "share",
      memberId: "dad",
      viewerIds: ["mum"],
      from: new Date("2026-12-30T11:00:00Z"),
      until: LATER,
    };
    const shared = (given: Partial<BeforeSwitch>) => {
      const base = before("on", given);
      return { ...base, sharing: { ...base.sharing, temporaryShares: [share] } };
    };
    expect(stateAfter(shared(older))).toBe("on");
    expect(stateAfter(shared(older), LATER)).toBe("off");
    expect(stateAfter(shared(allowed), LATER)).toBe("on");
  });

  it("moves the settings of a member who may only view, and tells them nothing", () => {
    const viewer = { ...dad, permission: "view" } as const;
    const given = { member: viewer, ...allowed, ...also };
    expect(upgradeToSwitch({ ...before("off"), ...given }, NOW).notice).toBeNull();
    const { settings } = upgradeToSwitch({ ...before("on"), member: viewer }, NOW);
    expect(settings.stopped).toBe(true);
  });
});
