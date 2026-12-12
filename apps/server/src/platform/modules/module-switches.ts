import { eq } from "drizzle-orm";
import type { Clock } from "../clock.ts";
import type { Db } from "../database/open.ts";
import { moduleSwitches } from "../database/schema.ts";
import type { DomainEventBus } from "../events/domain-event-bus.ts";
import { ModuleSwitched } from "./module-switched.ts";

export interface ModuleSwitchesDependencies {
  readonly db: Db;
  /** The instance's family, whose switches these are. */
  readonly familyId: string;
  readonly events: DomainEventBus;
  readonly clock: Clock;
}

/**
 * Whether each module is on, for the instance's family: read from memory on every request, so a
 * switch takes effect at once with no restart (docs/modules/decisions/0003-switching-at-run-time.md).
 * A module with no saved switch is on (0005). A switch is never refused because of another module
 * (0007): every module stands alone.
 */
export class ModuleSwitches {
  readonly #db: Db;
  readonly #familyId: string;
  readonly #events: DomainEventBus;
  readonly #clock: Clock;
  /** The modules switched off; every other module is on. */
  readonly #off: Set<string>;

  /** Loads the family's saved switches. */
  constructor(dependencies: ModuleSwitchesDependencies) {
    this.#db = dependencies.db;
    this.#familyId = dependencies.familyId;
    this.#events = dependencies.events;
    this.#clock = dependencies.clock;
    const rows = this.#db
      .select({ moduleKey: moduleSwitches.moduleKey, switchedOn: moduleSwitches.switchedOn })
      .from(moduleSwitches)
      .where(eq(moduleSwitches.familyId, this.#familyId))
      .all();
    this.#off = new Set(rows.filter((row) => !row.switchedOn).map((row) => row.moduleKey));
  }

  isOn(moduleKey: string): boolean {
    return !this.#off.has(moduleKey);
  }

  /**
   * Switches a module on or off, saves it, then publishes {@link ModuleSwitched}. Switching it to
   * the state it is in already saves and publishes nothing.
   *
   * @returns whether the switch changed the module's state.
   */
  async switch(moduleKey: string, on: boolean, byMemberId: string): Promise<boolean> {
    if (this.isOn(moduleKey) === on) return false;
    const at = this.#clock.now();
    const row = {
      familyId: this.#familyId,
      moduleKey,
      switchedOn: on,
      changedAt: at,
      changedByMemberId: byMemberId,
    };
    this.#db
      .insert(moduleSwitches)
      .values(row)
      .onConflictDoUpdate({
        target: [moduleSwitches.familyId, moduleSwitches.moduleKey],
        set: { switchedOn: on, changedAt: at, changedByMemberId: byMemberId },
      })
      .run();
    if (on) this.#off.delete(moduleKey);
    else this.#off.add(moduleKey);
    await this.#events.publish(new ModuleSwitched(moduleKey, on, byMemberId, at));
    return true;
  }
}
