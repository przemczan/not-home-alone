import type { Clock } from "../ports/clock.ts";
import type { Members } from "../ports/members.ts";
import type { LocationSettingsRepository } from "../ports/position-repository.ts";
import type { Actor } from "./actor.ts";
import type { FamilySharing } from "./family-sharing.ts";
import { memberOf, ownSharingOf, type OwnSharing } from "./own-sharing.ts";

/** Reads the caller's own sharing settings. */
export class GetLocationSharing {
  readonly #members: Members;
  readonly #sharing: FamilySharing;
  readonly #familySettings: LocationSettingsRepository;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly members: Members;
    readonly sharing: FamilySharing;
    readonly familySettings: LocationSettingsRepository;
    readonly clock: Clock;
  }) {
    this.#members = dependencies.members;
    this.#sharing = dependencies.sharing;
    this.#familySettings = dependencies.familySettings;
    this.#clock = dependencies.clock;
  }

  execute(actor: Actor): OwnSharing {
    const member = memberOf(this.#members, actor);
    const sharing = this.#sharing.read(actor.familyId).sharingOf(actor.memberId);
    return ownSharingOf(
      this.#members,
      member,
      sharing,
      this.#familySettings.historyDays(actor.familyId),
      this.#clock.now(),
    );
  }
}
