import {
  activePause,
  baseViewerIds,
  canShare,
  defaultSharingSettings,
  sharingViewerIds,
  SINCE_ALWAYS,
  switched,
  type LocationMember,
  type MemberSharing,
  type SharingSettings,
} from "./who-sees-whom.ts";

// How the settings from before the one switch become its state: every row of
// docs/location/decisions/0012-one-location-switch.md#what-the-update-does. Nobody becomes visible
// to anyone new, and no phone starts sending.

/** What a member had chosen before the upgrade; never a Child without control, who has no switch. */
export interface BeforeSwitch {
  readonly member: LocationMember;
  readonly sharing: MemberSharing;
  readonly family: readonly LocationMember[];
  /** "Use my location for my own reminders" was on. */
  readonly ownRemindersAllowed: boolean;
  /** How many reminders about themselves are set. */
  readonly ownRemindersSet: number;
  /** Their yes to connections: `older` covers only times when someone sees them. */
  readonly connections: "no" | "older" | "also";
  /** Whether a connection or webhook asks for places, and one is ticked. */
  readonly connectionsAsk: boolean;
}

/** What a member is told, once, of what the upgrade changed for them. */
export interface SwitchNotice {
  /** `works` and `waits` are about their reminders alone. */
  readonly news: "stopped" | "paused" | "works" | "waits";
  /** How many of their reminders about themselves it concerns. */
  readonly reminders: number;
  /** Whether it concerns integrations too. */
  readonly integrations: boolean;
}

export interface AfterSwitch {
  readonly settings: SharingSettings;
  readonly notice: SwitchNotice | null;
}

/** Before the switch, a member with nothing stored was On, with nobody. */
export function settingsNeverStored(memberId: string): SharingSettings {
  return { ...defaultSharingSettings(memberId), stopped: false, onSince: SINCE_ALWAYS };
}

export function upgradeToSwitch(before: BeforeSwitch, now: Date): AfterSwitch {
  // The settings of a member who may only view follow the same rows, for when they may share later.
  const asSharer: BeforeSwitch = { ...before, member: { ...before.member, permission: "edit" } };
  const seen = seenThrough(asSharer, now);
  return {
    settings: settingsAfter(asSharer, seen, now),
    notice: canShare(before.member) ? noticeAfter(asSharer, seen, now) : null,
  };
}

/** Through what anyone sees the member, or would without the pause. */
type SeenThrough = "choice" | "share-for-a-while" | "nothing";

function seenThrough({ member, sharing, family }: BeforeSwitch, now: Date): SeenThrough {
  if (baseViewerIds(member, sharing, family).size > 0) return "choice";
  const unpaused = { ...sharing, settings: { ...sharing.settings, pausedUntil: null } };
  return sharingViewerIds(member, unpaused, family, now).size > 0 ? "share-for-a-while" : "nothing";
}

function settingsAfter(before: BeforeSwitch, seen: SeenThrough, now: Date): SharingSettings {
  const { member, sharing } = before;
  if (sharing.settings.stopped || seen === "choice" || staysOnWithNobody(before)) {
    return sharing.settings;
  }
  if (seen === "share-for-a-while") return { ...sharing.settings, onForSharesOnly: true };
  return switched(member, sharing, { to: "off" }, now);
}

/** A yes to integrations isn't one to reminders, so a reminder alone must not start the phone. */
function staysOnWithNobody(before: BeforeSwitch): boolean {
  if (before.ownRemindersAllowed) return true;
  return before.connections === "also" && (before.connectionsAsk || before.ownRemindersSet === 0);
}

function noticeAfter(before: BeforeSwitch, seen: SeenThrough, now: Date): SwitchNotice | null {
  const { settings } = before.sharing;
  const integrations = before.connections === "also" && before.connectionsAsk;
  if (settings.stopped || activePause(settings, now) !== null) {
    const reminders = before.ownRemindersAllowed ? before.ownRemindersSet : 0;
    if (reminders === 0 && !integrations) return null;
    return { news: settings.stopped ? "stopped" : "paused", reminders, integrations };
  }
  const isNewlyDecided =
    seen === "nothing" &&
    before.connections === "also" &&
    !before.ownRemindersAllowed &&
    before.ownRemindersSet > 0;
  if (!isNewlyDecided) return null;
  return {
    news: integrations ? "works" : "waits",
    reminders: before.ownRemindersSet,
    integrations: false,
  };
}
