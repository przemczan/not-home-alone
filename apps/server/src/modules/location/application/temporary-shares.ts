import { randomUUID } from "node:crypto";
import { InvalidTemporaryShare, SharedDevice, TemporaryShareNotFound } from "../domain/errors.ts";
import { addsViewers, type TemporaryShare } from "../domain/who-sees-whom.ts";
import type { Clock } from "../ports/clock.ts";
import type { LocationChanges } from "../ports/location-changes.ts";
import type { Members } from "../ports/members.ts";
import type { TemporaryShareRepository } from "../ports/sharing-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { publish, type FamilySharing } from "./family-sharing.ts";
import { allowedViewerIds, memberOf } from "./own-sharing.ts";

interface TemporaryShareDependencies {
  readonly members: Members;
  readonly temporaryShares: TemporaryShareRepository;
  readonly sharing: FamilySharing;
  readonly transactions: TransactionRunner;
  readonly changes: LocationChanges;
  readonly clock: Clock;
}

/** Starts a "Share my location for a while" (docs/location/spec.md#who-sees-whom). */
export class CreateTemporaryShare {
  readonly #dependencies: TemporaryShareDependencies;

  constructor(dependencies: TemporaryShareDependencies) {
    this.#dependencies = dependencies;
  }

  /**
   * Throws `LocationMemberNotAllowed` for a member who can't be named, `InvalidTemporaryShare` for
   * an end not in the future, and `SharedDevice` when a shared device's session would let anyone
   * new see the caller.
   */
  execute(
    actor: Actor,
    request: { readonly memberIds: readonly string[]; readonly until: Date | null },
  ): TemporaryShare {
    const { members, temporaryShares, sharing, transactions, changes, clock } = this.#dependencies;
    const now = clock.now();
    if (request.until !== null && request.until <= now) {
      throw new InvalidTemporaryShare("A temporary share must end in the future.");
    }
    const { result, shown } = transactions.run(() =>
      sharing.change(actor.familyId, actor.memberId, now, () => {
        const member = memberOf(members, actor);
        const share: TemporaryShare = {
          id: randomUUID(),
          memberId: actor.memberId,
          viewerIds: allowedViewerIds(members, member, request.memberIds),
          from: now,
          until: request.until,
        };
        temporaryShares.deleteEnded(actor.familyId, actor.memberId, now);
        const snapshot = sharing.read(actor.familyId);
        const before = snapshot.sharingOf(actor.memberId);
        const after = { ...before, temporaryShares: [...before.temporaryShares, share] };
        if (actor.sharedDevice && addsViewers(member, before, after, snapshot.members, now)) {
          throw new SharedDevice();
        }
        temporaryShares.add(actor.familyId, share);
        return share;
      }),
    );
    publish(changes, shown);
    return result;
  }
}

/** Ends one of the caller's "Share my location for a while" now. */
export class DeleteTemporaryShare {
  readonly #dependencies: TemporaryShareDependencies;

  constructor(dependencies: TemporaryShareDependencies) {
    this.#dependencies = dependencies;
  }

  /** Throws `TemporaryShareNotFound` for another member's share, or one that ended. */
  execute(actor: Actor, shareId: string): void {
    const { temporaryShares, sharing, transactions, changes, clock } = this.#dependencies;
    const now = clock.now();
    const { shown } = transactions.run(() =>
      sharing.change(actor.familyId, actor.memberId, now, () => {
        temporaryShares.deleteEnded(actor.familyId, actor.memberId, now);
        const own = temporaryShares
          .listOf(actor.familyId, actor.memberId)
          .some((share) => share.id === shareId);
        if (!own) throw new TemporaryShareNotFound();
        temporaryShares.delete(actor.familyId, shareId);
      }),
    );
    publish(changes, shown);
  }
}
