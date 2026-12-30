/**
 * Who sees whom (docs/location/spec.md#who-sees-whom, location 0001 and 0002): pure rules over the
 * family's members, their permission on location and each member's sharing settings.
 */

export type LocationPermission = "none" | "view" | "edit";

/** A member of the family as location sees them: never a removed one. */
export interface LocationMember {
  readonly memberId: string;
  readonly role: "parent" | "child";
  readonly permission: LocationPermission;
}

/** A member's own sharing settings; a member who never opened the module has the defaults. */
export interface SharingSettings {
  readonly memberId: string;
  /** The members they chose to share with; for a Child without control, the other Children only. */
  readonly chosenViewerIds: readonly string[];
  readonly pausedUntil: Date | null;
  readonly stopped: boolean;
  /**
   * Since when location has been On: the end of the pause while paused, null while stopped. No
   * position taken before it counts for own reminders or connections (location 0012).
   */
  readonly onSince: Date | null;
  /** On only for a "Share for a while" that an older app started: Off once none runs. */
  readonly onForSharesOnly: boolean;
  /** A Child's "Decides about their own location"; false for a Parent. */
  readonly decidesOwnLocation: boolean;
  readonly noticeShownAt: Date | null;
  readonly checkInRecipientIds: readonly string[];
}

/** A "Share my location for a while": these viewers see the member from `from` until `until`. */
export interface TemporaryShare {
  readonly id: string;
  readonly memberId: string;
  readonly viewerIds: readonly string[];
  readonly from: Date;
  /** Null for "until I stop", which only deleting it ends. */
  readonly until: Date | null;
}

/** What a viewer is shown of a member now. A viewer with no state is shown nothing. */
export type ShownState =
  | { readonly kind: "sharing" }
  | { readonly kind: "paused"; readonly until: Date }
  | { readonly kind: "not-sharing" };

/** Everything the rules read of one member's sharing. */
export interface MemberSharing {
  readonly settings: SharingSettings;
  /** The member's temporary shares; ended ones are ignored. */
  readonly temporaryShares: readonly TemporaryShare[];
}

/** A stretch of time a viewer sees a member; `to` null while it lasts. */
export interface SharingInterval {
  readonly from: Date;
  readonly to: Date | null;
}

/** What of the intervals comes from `since` on; nothing for null. */
export function intervalsSince(
  intervals: readonly SharingInterval[],
  since: Date | null,
): readonly SharingInterval[] {
  if (since === null) return [];
  return intervals
    .filter(({ to }) => to === null || to > since)
    .map(({ from, to }) => ({ from: laterOf(from, since), to }));
}

/** Whether the moment lies in the interval, its end left out. */
export function covers(interval: SharingInterval, moment: Date): boolean {
  return interval.from <= moment && (interval.to === null || moment < interval.to);
}

/** A new member's: Off, until they turn location on (location 0012). */
export function defaultSharingSettings(memberId: string): SharingSettings {
  return {
    memberId,
    chosenViewerIds: [],
    pausedUntil: null,
    stopped: true,
    onSince: null,
    onForSharesOnly: false,
    decidesOwnLocation: false,
    noticeShownAt: null,
    checkInRecipientIds: [],
  };
}

/** Whether the member may see whoever shares with them: view or edit. */
export function canView(member: LocationMember): boolean {
  return member.permission !== "none";
}

/** Whether the member shares their own location at all: edit only. */
export function canShare(member: LocationMember): boolean {
  return member.permission === "edit";
}

/** A Child whom a Parent didn't let decide about their own location. */
export function isChildWithoutControl(member: LocationMember, settings: SharingSettings): boolean {
  return member.role === "child" && !settings.decidesOwnLocation;
}

/** Whether the viewer may be shared with by the sharer: view or edit, and never the sharer. */
export function isEligibleViewer(sharer: LocationMember, viewer: LocationMember): boolean {
  return viewer.memberId !== sharer.memberId && canView(viewer);
}

/** A pause still to come at `now`, or null: a pause that passed is no pause. */
export function activePause(settings: SharingSettings, now: Date): Date | null {
  if (settings.pausedUntil === null || settings.pausedUntil <= now) return null;
  return settings.pausedUntil;
}

export function isTemporaryShareActive(share: TemporaryShare, now: Date): boolean {
  return share.from <= now && (share.until === null || share.until > now);
}

/**
 * The viewers the member shares with by their settings alone, ignoring a pause or stop: every
 * eligible Parent plus the chosen Children for a Child without control, the chosen members for
 * anyone else.
 */
export function baseViewerIds(
  sharer: LocationMember,
  sharing: MemberSharing,
  family: readonly LocationMember[],
): ReadonlySet<string> {
  const eligible = family.filter((viewer) => isEligibleViewer(sharer, viewer));
  const chosen = new Set(sharing.settings.chosenViewerIds);
  const childWithoutControl = isChildWithoutControl(sharer, sharing.settings);
  return new Set(
    eligible
      .filter((viewer) =>
        childWithoutControl
          ? viewer.role === "parent" || (viewer.role === "child" && chosen.has(viewer.memberId))
          : chosen.has(viewer.memberId),
      )
      .map((viewer) => viewer.memberId),
  );
}

/**
 * The viewers who see the member's position now: the base viewers and the active temporary
 * shares', unless a pause or stop holds, which a Child without control can't have.
 */
export function sharingViewerIds(
  sharer: LocationMember,
  sharing: MemberSharing,
  family: readonly LocationMember[],
  now: Date,
): ReadonlySet<string> {
  if (!canShare(sharer)) return new Set();
  const base = baseViewerIds(sharer, sharing, family);
  if (!isChildWithoutControl(sharer, sharing.settings) && isHeld(sharing, now)) {
    return new Set();
  }
  const eligible = eligibleViewerIds(sharer, family);
  const viewers = new Set(base);
  for (const share of sharing.temporaryShares) {
    if (!isTemporaryShareActive(share, now)) continue;
    for (const viewerId of share.viewerIds) if (eligible.has(viewerId)) viewers.add(viewerId);
  }
  return viewers;
}

/** The switch of a member's location: whether the app may use it at all (location 0012). */
export type LocationState = "on" | "paused" | "off";

/**
 * Always `on` for a Child without control, who has no switch, and `off` for a member who may only
 * view, who sends nothing.
 */
export function locationState(
  member: LocationMember,
  sharing: MemberSharing,
  now: Date,
): LocationState {
  if (!canShare(member)) return "off";
  if (isChildWithoutControl(member, sharing.settings)) return "on";
  if (isStopped(sharing, now)) return "off";
  return activePause(sharing.settings, now) === null ? "on" : "paused";
}

/** When the pause that holds the member's location ends; null while it isn't Paused. */
export function pauseEnd(member: LocationMember, sharing: MemberSharing, now: Date): Date | null {
  return locationState(member, sharing, now) === "paused"
    ? activePause(sharing.settings, now)
    : null;
}

/** Since when the member's location has been On without a break; null while it isn't On. */
export function onSince(member: LocationMember, sharing: MemberSharing, now: Date): Date | null {
  if (locationState(member, sharing, now) !== "on") return null;
  if (isChildWithoutControl(member, sharing.settings)) return SINCE_ALWAYS;
  return sharing.settings.onSince ?? SINCE_ALWAYS;
}

/** For location that was never switched on at a known moment. */
export const SINCE_ALWAYS = new Date(0);

/** Where the switch goes; a pause ends in the future. */
export type SwitchChange =
  { readonly to: "on" } | { readonly to: "paused"; readonly until: Date } | { readonly to: "off" };

/** The member's settings with the switch changed; who they chose stays as it is. */
export function switched(
  member: LocationMember,
  before: MemberSharing,
  change: SwitchChange,
  now: Date,
): SharingSettings {
  const settings = { ...before.settings, onForSharesOnly: false };
  if (change.to === "off") return { ...settings, pausedUntil: null, stopped: true, onSince: null };
  if (change.to === "paused") {
    return {
      ...settings,
      pausedUntil: change.until,
      stopped: false,
      onSince: change.until,
      // A pause is no wish to stay on once the share it was on for has ended.
      onForSharesOnly: before.settings.onForSharesOnly && !isStopped(before, now),
    };
  }
  return {
    ...settings,
    pausedUntil: null,
    stopped: false,
    onSince: onSince(member, before, now) ?? now,
  };
}

/**
 * Whether the change turns location on, or on sooner, which a shared device may not do, whoever
 * sees the member then.
 */
export function turnsOn(before: MemberSharing, after: MemberSharing, now: Date): boolean {
  if (isStopped(after, now)) return false;
  if (isStopped(before, now)) return true;
  const [was, is] = [activePause(before.settings, now), activePause(after.settings, now)];
  return was !== null && (is === null || is < was);
}

/** Whether the member shares from the phone now, as the phone hears it. */
export type OwnSharingState = "on" | "paused" | "off";

/**
 * `paused` while a pause holds, `off` when they can't share, stopped, or nobody sees them now, so
 * the phone stops its service; `on` otherwise. A Child without control can't pause or stop.
 */
export function ownSharingState(
  sharer: LocationMember,
  sharing: MemberSharing,
  family: readonly LocationMember[],
  now: Date,
): OwnSharingState {
  const state = locationState(sharer, sharing, now);
  if (state !== "on") return state;
  return sharingViewerIds(sharer, sharing, family, now).size > 0 ? "on" : "off";
}

/**
 * Whether the change lets anyone see the member's position who doesn't now, or who wasn't to once a
 * pause ends, which a shared device may not do (docs/location/android.md#the-location-service).
 * Ending a pause or stop counts, as it switches sharing on.
 */
export function addsViewers(
  sharer: LocationMember,
  before: MemberSharing,
  after: MemberSharing,
  family: readonly LocationMember[],
  now: Date,
): boolean {
  return (
    addsAny(
      sharingViewerIds(sharer, before, family, now),
      sharingViewerIds(sharer, after, family, now),
    ) ||
    addsAny(
      new Set(plannedSharing(sharer, before, family, now).keys()),
      plannedSharing(sharer, after, family, now).keys(),
    )
  );
}

/**
 * What each viewer is shown of the member now, by viewer id; a viewer left out is shown nothing.
 * While paused or stopped, the viewers the member would share with see "Paused until …" or "Not
 * sharing"; every Parent sees a Child with control at least as "Not sharing", never nothing.
 */
export function shownTo(
  sharer: LocationMember,
  sharing: MemberSharing,
  family: readonly LocationMember[],
  now: Date,
): ReadonlyMap<string, ShownState> {
  const shown = new Map<string, ShownState>();
  if (!canShare(sharer)) return shown;
  const sharingNow = sharingViewerIds(sharer, sharing, family, now);
  for (const viewerId of sharingNow) shown.set(viewerId, { kind: "sharing" });
  if (isChildWithoutControl(sharer, sharing.settings)) return shown;

  const held = heldState(sharing, now);
  if (held !== null) {
    for (const viewerId of wouldShareWithIds(sharer, sharing, family, now)) {
      shown.set(viewerId, held);
    }
  }
  if (sharer.role === "child") {
    for (const parent of family) {
      if (parent.role !== "parent" || !isEligibleViewer(sharer, parent)) continue;
      if (!shown.has(parent.memberId)) shown.set(parent.memberId, held ?? { kind: "not-sharing" });
    }
  }
  return shown;
}

/**
 * The stretches of time from `now` on that each viewer will see the member, as the settings and
 * temporary shares stand: what the sharing periods must hold from now on. A pause until a set time
 * starts the base viewers' stretch then; a temporary share stops at its end.
 */
export function plannedSharing(
  sharer: LocationMember,
  sharing: MemberSharing,
  family: readonly LocationMember[],
  now: Date,
): ReadonlyMap<string, readonly SharingInterval[]> {
  const planned = new Map<string, SharingInterval[]>();
  if (!canShare(sharer)) return planned;
  const { settings } = sharing;
  const childWithoutControl = isChildWithoutControl(sharer, settings);
  if (!childWithoutControl && isStopped(sharing, now)) return planned;
  const start = childWithoutControl ? now : (activePause(settings, now) ?? now);

  const add = (viewerId: string, interval: SharingInterval): void => {
    planned.set(viewerId, [...(planned.get(viewerId) ?? []), interval]);
  };
  const baseEnd =
    !childWithoutControl && settings.onForSharesOnly ? lastShareEnd(sharing.temporaryShares) : null;
  if (baseEnd === null || baseEnd > start) {
    for (const viewerId of baseViewerIds(sharer, sharing, family))
      add(viewerId, { from: start, to: baseEnd });
  }
  const eligible = eligibleViewerIds(sharer, family);
  for (const share of sharing.temporaryShares) {
    const from = laterOf(share.from, start);
    if (share.until !== null && share.until <= from) continue;
    for (const viewerId of share.viewerIds) {
      if (eligible.has(viewerId)) add(viewerId, { from, to: share.until });
    }
  }
  return new Map([...planned].map(([viewerId, intervals]) => [viewerId, merged(intervals)]));
}

/** Who saw the change of what a viewer is shown, as `member-shown` or `member-hidden`. */
export type ShownChange = "shown" | "hidden";

/**
 * How each viewer whose state changed hears of it: one who starts seeing the member's position is
 * shown it, one who stops is hidden it; any other change is shown while a state remains.
 */
export function shownChanges(
  before: ReadonlyMap<string, ShownState>,
  after: ReadonlyMap<string, ShownState>,
): ReadonlyMap<string, ShownChange> {
  const changes = new Map<string, ShownChange>();
  for (const viewerId of new Set([...before.keys(), ...after.keys()])) {
    const was = before.get(viewerId);
    const is = after.get(viewerId);
    if (sameState(was, is)) continue;
    if (is?.kind === "sharing") changes.set(viewerId, "shown");
    else if (was?.kind === "sharing") changes.set(viewerId, "hidden");
    else changes.set(viewerId, is === undefined ? "hidden" : "shown");
  }
  return changes;
}

function addsAny(was: ReadonlySet<string>, is: Iterable<string>): boolean {
  return [...is].some((viewerId) => !was.has(viewerId));
}

function eligibleViewerIds(
  sharer: LocationMember,
  family: readonly LocationMember[],
): ReadonlySet<string> {
  return new Set(
    family.filter((viewer) => isEligibleViewer(sharer, viewer)).map((viewer) => viewer.memberId),
  );
}

/** Whether location is Off, also once the last share it was on for has ended. */
export function isStopped({ settings, temporaryShares }: MemberSharing, now: Date): boolean {
  if (settings.stopped) return true;
  return (
    settings.onForSharesOnly && !temporaryShares.some((share) => isTemporaryShareActive(share, now))
  );
}

/** When the last of the shares ends; null when one lasts until it is stopped. */
function lastShareEnd(shares: readonly TemporaryShare[]): Date | null {
  return shares.reduce<Date | null>((latest, share) => laterEnd(latest, share.until), SINCE_ALWAYS);
}

function isHeld(sharing: MemberSharing, now: Date): boolean {
  return isStopped(sharing, now) || activePause(sharing.settings, now) !== null;
}

function heldState(sharing: MemberSharing, now: Date): ShownState | null {
  if (isStopped(sharing, now)) return { kind: "not-sharing" };
  const until = activePause(sharing.settings, now);
  return until === null ? null : { kind: "paused", until };
}

/** The viewers the member would share with now were they not paused or stopped. */
function wouldShareWithIds(
  sharer: LocationMember,
  sharing: MemberSharing,
  family: readonly LocationMember[],
  now: Date,
): ReadonlySet<string> {
  const unheld: MemberSharing = {
    ...sharing,
    settings: { ...sharing.settings, pausedUntil: null, stopped: false, onForSharesOnly: false },
  };
  return sharingViewerIds(sharer, unheld, family, now);
}

function sameState(a: ShownState | undefined, b: ShownState | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;
  if (a.kind === "paused" && b.kind === "paused") return a.until.getTime() === b.until.getTime();
  return a.kind === b.kind;
}

/** Joins overlapping or touching intervals, ordered by start. */
function merged(intervals: readonly SharingInterval[]): SharingInterval[] {
  const sorted = [...intervals].toSorted((a, b) => a.from.getTime() - b.from.getTime());
  const result: SharingInterval[] = [];
  for (const interval of sorted) {
    const last = result.at(-1);
    if (last !== undefined && (last.to === null || last.to >= interval.from)) {
      result[result.length - 1] = { from: last.from, to: laterEnd(last.to, interval.to) };
    } else {
      result.push(interval);
    }
  }
  return result;
}

function laterEnd(a: Date | null, b: Date | null): Date | null {
  if (a === null || b === null) return null;
  return laterOf(a, b);
}

export function laterOf(a: Date, b: Date): Date {
  return a >= b ? a : b;
}
