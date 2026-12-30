import {
  HistoryDeletionNotAllowed,
  InvalidHistoryRange,
  LocationMemberNotFound,
  NotSharedWithYou,
} from "../domain/errors.ts";
import { placeContaining, type Place } from "../domain/place-names.ts";
import {
  historyStart,
  locationOffReason,
  type MemberLocationState,
  type Position,
} from "../domain/positions.ts";
import {
  activePause,
  covers,
  isChildWithoutControl,
  locationState,
  ownSharingState,
  sharingViewerIds,
  type LocationMember,
  type LocationState,
  type MemberSharing,
  type SharingInterval,
  type ShownState,
} from "../domain/who-sees-whom.ts";
import type { Clock } from "../ports/clock.ts";
import type { RequestOrigin, LocationAudit } from "../ports/location-audit.ts";
import type { LocationChanges } from "../ports/location-changes.ts";
import type { Members } from "../ports/members.ts";
import type { NearName, NearNames } from "../ports/near-names.ts";
import type { PlaceList } from "../ports/place-repository.ts";
import type {
  Families,
  LocationSettingsRepository,
  PhoneStateRepository,
  PositionRepository,
} from "../ports/position-repository.ts";
import type { SharingPeriodRepository } from "../ports/sharing-repository.ts";
import type { ReminderRepository } from "../ports/reminder-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import type { ConnectionTrack } from "./connection-track.ts";
import type { FamilySharing } from "./family-sharing.ts";
import { isWatchedForLocationOff, type LocationOffWatch } from "./location-off.ts";
import { memberOf } from "./own-sharing.ts";
import type { OwnTrack } from "./own-track.ts";
import type { Watching } from "./watching.ts";

/** A member on the caller's map: their state, and their newest position while they share. */
export interface MemberOnMap {
  readonly memberId: string;
  /** The caller, shown with their own sharing state and newest position. */
  readonly isYou: boolean;
  readonly state: MemberLocationState;
  /** For the caller alone: their switch, whoever sees them. */
  readonly location?: LocationState;
  /** While `paused`. */
  readonly pausedUntil?: Date;
  /** While they share with the caller, once they sent a position; always for the caller. */
  readonly latest?: { readonly position: Position; readonly name: PositionName | undefined };
}

/** What a position is called: the family place it lies in, else the road and area near it. */
export type PositionName =
  { readonly kind: "place"; readonly place: Place } | ({ readonly kind: "near" } & NearName);

/**
 * The members on the caller's map (docs/location/api.md#routes): the caller, with their own sharing
 * state, and each whose state the caller is shown, by who sees whom; a Child without control whose
 * location is off shows `location-off`.
 */
export class ListLocationMembers {
  readonly #members: Members;
  readonly #sharing: FamilySharing;
  readonly #positions: PositionRepository;
  readonly #phoneStates: PhoneStateRepository;
  readonly #places: PlaceList;
  readonly #nearNames: NearNames;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly members: Members;
    readonly sharing: FamilySharing;
    readonly positions: PositionRepository;
    readonly phoneStates: PhoneStateRepository;
    readonly places: PlaceList;
    readonly nearNames: NearNames;
    readonly clock: Clock;
  }) {
    this.#members = dependencies.members;
    this.#sharing = dependencies.sharing;
    this.#positions = dependencies.positions;
    this.#phoneStates = dependencies.phoneStates;
    this.#places = dependencies.places;
    this.#nearNames = dependencies.nearNames;
    this.#clock = dependencies.clock;
  }

  async execute(actor: Actor): Promise<readonly MemberOnMap[]> {
    const now = this.#clock.now();
    const caller = memberOf(this.#members, actor);
    const snapshot = this.#sharing.read(actor.familyId);
    const latest = new Map(
      this.#positions.listLatest(actor.familyId).map((position) => [position.memberId, position]),
    );
    const phoneStates = this.#phoneStates.list(actor.familyId);
    const places = this.#places.list(actor.familyId);
    const onMap: MemberOnMap[] = [];
    for (const member of snapshot.members) {
      const isYou = member.memberId === caller.memberId;
      const sharing = snapshot.sharingOf(member.memberId);
      const shown = isYou
        ? ownShownState(member, sharing, snapshot.members, now)
        : this.#sharing.shownOf(snapshot, member.memberId, now).get(caller.memberId);
      if (shown === undefined) continue;
      const position = latest.get(member.memberId);
      const own = isYou ? { location: locationState(member, sharing, now) } : {};
      const withLatest =
        position === undefined || (!isYou && shown.kind !== "sharing")
          ? {}
          : { latest: { position, name: await this.#nameOf(position, places) } };
      if (shown.kind === "paused") {
        onMap.push({
          memberId: member.memberId,
          isYou,
          state: "paused",
          pausedUntil: shown.until,
          ...own,
          ...withLatest,
        });
        continue;
      }
      if (shown.kind === "not-sharing") {
        onMap.push({
          memberId: member.memberId,
          isYou,
          state: "not-sharing",
          ...own,
          ...withLatest,
        });
        continue;
      }
      const off =
        isWatchedForLocationOff(member, sharing) &&
        locationOffReason(position, phoneStates.get(member.memberId) ?? null, now) !== null;
      onMap.push({
        memberId: member.memberId,
        isYou,
        state: off ? "location-off" : "sharing",
        ...own,
        ...withLatest,
      });
    }
    return onMap;
  }

  /** The family's place first; the map file is read only for a position outside them all. */
  async #nameOf(position: Position, places: readonly Place[]): Promise<PositionName | undefined> {
    const place = placeContaining(position, places);
    if (place !== undefined) return { kind: "place", place };
    const near = await this.#nearNames.near(position);
    return near === undefined ? undefined : { kind: "near", ...near };
  }
}

/**
 * A member's path between two instants (docs/location/api.md#routes): only from the times they
 * shared with the caller and within the family's history. The caller's own path is all theirs.
 */
export class GetLocationHistory {
  readonly #members: Members;
  readonly #sharing: FamilySharing;
  readonly #positions: PositionRepository;
  readonly #periods: SharingPeriodRepository;
  readonly #settings: LocationSettingsRepository;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly members: Members;
    readonly sharing: FamilySharing;
    readonly positions: PositionRepository;
    readonly periods: SharingPeriodRepository;
    readonly settings: LocationSettingsRepository;
    readonly clock: Clock;
  }) {
    this.#members = dependencies.members;
    this.#sharing = dependencies.sharing;
    this.#positions = dependencies.positions;
    this.#periods = dependencies.periods;
    this.#settings = dependencies.settings;
    this.#clock = dependencies.clock;
  }

  /**
   * Throws `InvalidHistoryRange` when `to` isn't after `from`, `LocationMemberNotFound` for an
   * unknown or removed member, and `NotSharedWithYou` for one who doesn't share with the caller now.
   */
  execute(actor: Actor, memberId: string, from: Date, to: Date): readonly Position[] {
    if (to <= from) throw new InvalidHistoryRange();
    const now = this.#clock.now();
    if (this.#members.find(memberId) === undefined) throw new LocationMemberNotFound();
    const start = historyStart(now, this.#settings.historyDays(actor.familyId));
    const rangeStart = from > start ? from : start;
    const intervals = this.#intervalsSeen(actor, memberId, rangeStart, to, now);
    if (rangeStart >= to) return [];
    return this.#positions
      .listBetween(actor.familyId, memberId, rangeStart, to)
      .filter((position) => intervals.some((interval) => covers(interval, position.recordedAt)));
  }

  #intervalsSeen(
    actor: Actor,
    memberId: string,
    from: Date,
    to: Date,
    now: Date,
  ): readonly SharingInterval[] {
    if (memberId === actor.memberId) return [{ from, to: null }];
    const shown = this.#sharing
      .shownOf(this.#sharing.read(actor.familyId), memberId, now)
      .get(actor.memberId);
    if (shown?.kind !== "sharing") throw new NotSharedWithYou();
    if (from >= to) return [];
    return this.#periods.listBetween(actor.familyId, memberId, actor.memberId, from, to);
  }
}

/**
 * The caller's own sharing as their map shows it (docs/location/design/location-fixes.html#s-you):
 * sharing while anyone sees them, else paused or not sharing.
 */
function ownShownState(
  caller: LocationMember,
  sharing: MemberSharing,
  family: readonly LocationMember[],
  now: Date,
): ShownState {
  const state = ownSharingState(caller, sharing, family, now);
  const pausedUntil = activePause(sharing.settings, now);
  if (state === "paused" && pausedUntil !== null) return { kind: "paused", until: pausedUntil };
  return state === "on" ? { kind: "sharing" } : { kind: "not-sharing" };
}

/** Keeps what the caller's open map shows (docs/location/api.md#watching). */
export class SetLocationWatching {
  readonly #watching: Watching;
  readonly #clock: Clock;

  constructor(dependencies: { readonly watching: Watching; readonly clock: Clock }) {
    this.#watching = dependencies.watching;
    this.#clock = dependencies.clock;
  }

  execute(actor: Actor, sessionId: string, memberIds: readonly string[]): void {
    this.#watching.watch(sessionId, actor, memberIds, this.#clock.now());
  }
}

/**
 * Deletes all of a member's positions, the newest and those only for reminders or connections included (docs/location/data.md#who-deletes-history):
 * the member themselves, or a Parent for a Child without control, which the audit log records.
 */
export class DeleteLocationHistory {
  readonly #members: Members;
  readonly #sharing: FamilySharing;
  readonly #positions: PositionRepository;
  readonly #locationOff: LocationOffWatch;
  readonly #ownTrack: OwnTrack;
  readonly #connectionTrack: ConnectionTrack;
  readonly #reminders: Pick<ReminderRepository, "forgetNotYetToldOf">;
  readonly #audit: LocationAudit;
  readonly #transactions: TransactionRunner;
  readonly #changes: LocationChanges;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly members: Members;
    readonly sharing: FamilySharing;
    readonly positions: PositionRepository;
    readonly locationOff: LocationOffWatch;
    readonly ownTrack: OwnTrack;
    readonly connectionTrack: ConnectionTrack;
    readonly reminders: Pick<ReminderRepository, "forgetNotYetToldOf">;
    readonly audit: LocationAudit;
    readonly transactions: TransactionRunner;
    readonly changes: LocationChanges;
    readonly clock: Clock;
  }) {
    this.#members = dependencies.members;
    this.#sharing = dependencies.sharing;
    this.#positions = dependencies.positions;
    this.#locationOff = dependencies.locationOff;
    this.#ownTrack = dependencies.ownTrack;
    this.#connectionTrack = dependencies.connectionTrack;
    this.#reminders = dependencies.reminders;
    this.#audit = dependencies.audit;
    this.#transactions = dependencies.transactions;
    this.#changes = dependencies.changes;
    this.#clock = dependencies.clock;
  }

  /**
   * Throws `LocationMemberNotFound` for an unknown or removed member and
   * `HistoryDeletionNotAllowed` for anyone but the member or a Parent of a Child without control.
   */
  execute(actor: Actor, memberId: string, origin: RequestOrigin): void {
    const now = this.#clock.now();
    const viewerIds = this.#transactions.run(() => {
      const caller = memberOf(this.#members, actor);
      const member = this.#members.find(memberId);
      if (member === undefined) throw new LocationMemberNotFound();
      const snapshot = this.#sharing.read(actor.familyId);
      const sharing = snapshot.sharingOf(memberId);
      const own = memberId === caller.memberId;
      const byParent =
        !own && caller.role === "parent" && isChildWithoutControl(member, sharing.settings);
      if (!own && !byParent) throw new HistoryDeletionNotAllowed();
      this.#positions.deleteAllOf(actor.familyId, memberId);
      this.#ownTrack.clear(actor.familyId, memberId);
      this.#connectionTrack.clear(actor.familyId, memberId);
      this.#reminders.forgetNotYetToldOf(actor.familyId, memberId);
      this.#locationOff.forget(memberId);
      if (byParent) {
        this.#audit.childHistoryDeleted({ parentId: caller.memberId, childId: memberId, origin });
      }
      return sharingViewerIds(member, sharing, snapshot.members, now);
    });
    this.#changes.positionChanged(viewerIds, memberId);
  }
}

/**
 * The hourly purge (docs/location/data.md#history): deletes each family's positions older than its
 * history setting and the sharing periods that ended before it. It runs while the module is off too.
 */
export class PurgeHistory {
  readonly #families: Pick<Families, "ids">;
  readonly #positions: PositionRepository;
  readonly #periods: SharingPeriodRepository;
  readonly #settings: LocationSettingsRepository;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly families: Pick<Families, "ids">;
    readonly positions: PositionRepository;
    readonly periods: SharingPeriodRepository;
    readonly settings: LocationSettingsRepository;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
  }) {
    this.#families = dependencies.families;
    this.#positions = dependencies.positions;
    this.#periods = dependencies.periods;
    this.#settings = dependencies.settings;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
  }

  run(): void {
    const now = this.#clock.now();
    for (const familyId of this.#families.ids()) {
      this.#transactions.run(() => {
        const start = historyStart(now, this.#settings.historyDays(familyId));
        this.#positions.deleteTakenBefore(familyId, start);
        this.#periods.deleteEndedBefore(familyId, start);
      });
    }
  }
}
