import type { HomeOrAwayEndingRepository } from "../ports/home-or-away-ending-repository.ts";
import type { Families } from "../ports/position-repository.ts";

export interface TellHomeOrAwayEndedDependencies {
  readonly families: Families;
  readonly endings: HomeOrAwayEndingRepository;
  readonly tellAdmins: () => Promise<void>;
}

/**
 * Tells the admins, once, of the update that ended home or away
 * (docs/integrations/decisions/0008-places-for-connections.md) what to do. It is recorded only once
 * sent, so what fails is tried at the next start.
 */
export class TellHomeOrAwayEnded {
  readonly #dependencies: TellHomeOrAwayEndedDependencies;

  constructor(dependencies: TellHomeOrAwayEndedDependencies) {
    this.#dependencies = dependencies;
  }

  async execute(): Promise<void> {
    const { families, endings, tellAdmins } = this.#dependencies;
    for (const familyId of families.ids()) {
      if (!endings.isToTell(familyId)) continue;
      await tellAdmins();
      endings.told(familyId);
    }
  }
}
