import { canShare, isChildWithoutControl, ownSharingState } from "../domain/who-sees-whom.ts";
import type { Clock } from "../ports/clock.ts";
import type { ConnectionsChoiceRepository } from "../ports/connections-choice-repository.ts";
import type { HomeOrAwayEndingRepository } from "../ports/home-or-away-ending-repository.ts";
import type { LocationNotifications } from "../ports/location-notifications.ts";
import type { Families } from "../ports/position-repository.ts";
import type { FamilySharing } from "./family-sharing.ts";

export interface TellHomeOrAwayEndedDependencies {
  readonly families: Families;
  readonly sharing: FamilySharing;
  readonly choices: Pick<ConnectionsChoiceRepository, "of" | "toAsk" | "asked">;
  readonly endings: HomeOrAwayEndingRepository;
  readonly notifications: Pick<LocationNotifications, "connectionsNews">;
  readonly tellAdmins: () => Promise<void>;
  /** Whether Location is switched on for the family now. */
  readonly isOn: () => boolean;
  readonly clock: Clock;
}

/**
 * Tells, once, of the update that ended home or away
 * (docs/integrations/decisions/0008-places-for-connections.md): the admins what to do, and the
 * members whose yes doesn't cover sending without sharing and who don't share, so connections no
 * longer know of them. Each is recorded only once sent, so what fails is tried at the next start.
 */
export class TellHomeOrAwayEnded {
  readonly #dependencies: TellHomeOrAwayEndedDependencies;

  constructor(dependencies: TellHomeOrAwayEndedDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(): Promise<void> {
    const { families, endings, tellAdmins } = this.#dependencies;
    for (const familyId of families.ids()) {
      if (endings.isToTell(familyId)) {
        await tellAdmins();
        endings.told(familyId);
      }
      await this.#askMembers(familyId);
    }
  }

  /** The others see the question where they pause or stop sharing. */
  async #askMembers(familyId: string): Promise<void> {
    const { sharing, choices, notifications, isOn, clock } = this.#dependencies;
    const toAsk = new Set(choices.toAsk(familyId));
    // The offer can't be opened while Location is switched off, so they are asked at a later start.
    if (toAsk.size === 0 || !isOn()) return;
    const snapshot = sharing.read(familyId);
    const now = clock.now();
    const notSharing = snapshot.members.filter((member) => {
      if (!toAsk.has(member.memberId) || !canShare(member)) return false;
      const memberSharing = snapshot.sharingOf(member.memberId);
      const { mayKnow, withoutSharingSince } = choices.of(familyId, member.memberId);
      return (
        mayKnow &&
        withoutSharingSince === null &&
        !isChildWithoutControl(member, memberSharing.settings) &&
        ownSharingState(member, memberSharing, snapshot.members, now) !== "on"
      );
    });
    await notifications.connectionsNews(
      { kind: "ask-without-sharing" },
      notSharing.map(({ memberId }) => memberId),
    );
    choices.asked(familyId);
  }
}
