import { reconcileSharingPeriods, hasNoChanges } from "../domain/sharing-periods.ts";
import {
  defaultSharingSettings,
  plannedSharing,
  shownChanges,
  shownTo,
  type MemberSharing,
  type ShownChange,
  type ShownState,
} from "../domain/who-sees-whom.ts";
import type { LocationChanges } from "../ports/location-changes.ts";
import type { Members, NamedLocationMember } from "../ports/members.ts";
import type {
  SharingPeriodRepository,
  SharingSettingsRepository,
  TemporaryShareRepository,
} from "../ports/sharing-repository.ts";

/** The family's members and everyone's sharing, as read at one moment. */
export interface FamilySnapshot {
  readonly members: readonly NamedLocationMember[];
  sharingOf(memberId: string): MemberSharing;
}

/** What each viewer hears of a change to one member's sharing, to publish once it commits. */
export interface ShownChanges {
  readonly memberId: string;
  readonly changes: ReadonlyMap<string, ShownChange>;
}

/**
 * Reads the family's sharing and keeps what follows from it in step: the sharing periods history
 * and alerts read, and the events that tell viewers to refetch. Runs inside the caller's
 * transaction.
 */
export class FamilySharing {
  readonly #members: Members;
  readonly #settings: SharingSettingsRepository;
  readonly #temporaryShares: TemporaryShareRepository;
  readonly #periods: SharingPeriodRepository;

  constructor(dependencies: {
    readonly members: Members;
    readonly settings: SharingSettingsRepository;
    readonly temporaryShares: TemporaryShareRepository;
    readonly periods: SharingPeriodRepository;
  }) {
    this.#members = dependencies.members;
    this.#settings = dependencies.settings;
    this.#temporaryShares = dependencies.temporaryShares;
    this.#periods = dependencies.periods;
  }

  read(familyId: string): FamilySnapshot {
    const members = this.#members.list();
    const settings = new Map(
      this.#settings.list(familyId).map((stored) => [stored.memberId, stored]),
    );
    const temporaryShares = this.#temporaryShares.list(familyId);
    return {
      members,
      sharingOf: (memberId) => ({
        settings: settings.get(memberId) ?? defaultSharingSettings(memberId),
        temporaryShares: temporaryShares.filter((share) => share.memberId === memberId),
      }),
    };
  }

  /** What each viewer is shown of the member; nothing for a removed or unknown one. */
  shownOf(snapshot: FamilySnapshot, memberId: string, now: Date): ReadonlyMap<string, ShownState> {
    const member = snapshot.members.find((candidate) => candidate.memberId === memberId);
    if (member === undefined) return new Map();
    return shownTo(member, snapshot.sharingOf(memberId), snapshot.members, now);
  }

  /** Brings the member's sharing periods in line with their sharing as it stands now. */
  reconcile(familyId: string, snapshot: FamilySnapshot, memberId: string, now: Date): void {
    const member = snapshot.members.find((candidate) => candidate.memberId === memberId);
    const planned =
      member === undefined
        ? new Map()
        : plannedSharing(member, snapshot.sharingOf(memberId), snapshot.members, now);
    const stored = this.#periods.listCurrentAndComing(familyId, memberId, now);
    const changes = reconcileSharingPeriods(stored, planned, now);
    if (!hasNoChanges(changes)) this.#periods.apply(familyId, memberId, changes);
  }

  /**
   * Records the member as sharing since then when nothing is recorded of their sharing from then
   * on: a Child who was in the family before Location shares by default, with no change that would
   * have written their periods.
   */
  recordUnrecorded(
    familyId: string,
    snapshot: FamilySnapshot,
    memberId: string,
    since: Date,
  ): void {
    if (this.#periods.listCurrentAndComing(familyId, memberId, since).length > 0) return;
    this.reconcile(familyId, snapshot, memberId, since);
  }

  /**
   * Reconciles every member's periods, after a change that may touch anyone's viewers, such as a
   * member joining or losing access.
   */
  reconcileFamily(familyId: string, now: Date): void {
    const snapshot = this.read(familyId);
    for (const member of snapshot.members) this.reconcile(familyId, snapshot, member.memberId, now);
  }

  /**
   * Runs a change to one member's sharing: reads the family before and after it, reconciles the
   * member's periods and answers what each viewer hears, to publish with {@link publish} once the
   * transaction commits.
   */
  change<Result>(
    familyId: string,
    memberId: string,
    now: Date,
    work: () => Result,
  ): { readonly result: Result; readonly shown: ShownChanges } {
    const before = this.shownOf(this.read(familyId), memberId, now);
    const result = work();
    const after = this.read(familyId);
    this.reconcile(familyId, after, memberId, now);
    const changes = shownChanges(before, this.shownOf(after, memberId, now));
    return { result, shown: { memberId, changes } };
  }
}

/** Tells each viewer of a change what it means for them. */
export function publish(events: LocationChanges, shown: ShownChanges): void {
  for (const [viewerId, change] of shown.changes) {
    if (change === "shown") events.memberShown(viewerId, shown.memberId);
    else events.memberHidden(viewerId, shown.memberId);
  }
}
