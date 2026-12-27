import { eq } from "drizzle-orm";
import type { Clock } from "../clock.ts";
import type { Db } from "../database/open.ts";
import { moduleSwitches } from "../database/schema.ts";
import type { DomainEventBus } from "../events/domain-event-bus.ts";
import type { ModuleRegistry } from "./module-registry.ts";
import { ModuleSwitched } from "./module-switched.ts";

export interface ModuleSwitchesDependencies {
  readonly db: Db;
  /** The instance's family, whose switches these are. */
  readonly familyId: string;
  readonly events: DomainEventBus;
  readonly clock: Clock;
  /** The modules told, in the switch's transaction, when one is switched off. */
  readonly registry: ModuleRegistry;
}

/**
 * Switching a module on while a module it requires is off
 * (docs/modules/decisions/0016-required-modules.md): nothing is saved.
 */
export class ModuleRequiresModule extends Error {
  override readonly name = "ModuleRequiresModule";
  /** The module asked to go on. */
  readonly moduleKey: string;
  /** The modules it requires that are off, which must go on first. */
  readonly requiredOff: readonly string[];

  constructor(moduleKey: string, requiredOff: readonly string[]) {
    super(`Module ${moduleKey} requires ${requiredOff.join(", ")}, which is off`);
    this.moduleKey = moduleKey;
    this.requiredOff = requiredOff;
  }
}

/**
 * Whether each module is on, for the instance's family: read from memory on every request, so a
 * switch takes effect at once with no restart (docs/modules/decisions/0003-switching-at-run-time.md).
 * A module with no saved switch is on (0005). A module that requires others is only on while they
 * are (0016, which supersedes 0007).
 */
export class ModuleSwitches {
  readonly #db: Db;
  readonly #familyId: string;
  readonly #events: DomainEventBus;
  readonly #clock: Clock;
  readonly #registry: ModuleRegistry;
  /** The modules switched off; every other module is on. */
  readonly #off: Set<string>;

  /** Loads the family's saved switches. */
  constructor(dependencies: ModuleSwitchesDependencies) {
    this.#db = dependencies.db;
    this.#familyId = dependencies.familyId;
    this.#events = dependencies.events;
    this.#clock = dependencies.clock;
    this.#registry = dependencies.registry;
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
   * The modules that go off with the module if it is switched off now: those on that need it,
   * directly or through another, in the order they are listed.
   */
  switchedOffWith(moduleKey: string): readonly string[] {
    return this.#registry.dependantsOf(moduleKey).filter((key) => this.isOn(key));
  }

  /**
   * Switches a module on or off, saves it, then publishes one {@link ModuleSwitched} for each
   * module whose state changed. Switching it to the state it is in already saves and publishes
   * nothing. Switching it on while a module it requires is off throws {@link ModuleRequiresModule}.
   * Switching it off also switches off every module on that needs it, in the same transaction
   * (docs/modules/decisions/0016-required-modules.md), and calls each one's `accessLost` for
   * everyone there (docs/modules/decisions/0014-member-change-hooks.md). Switching it on never
   * switches another module on.
   *
   * @returns the keys of the modules whose state changed, the module itself first; none when it
   * was in that state already.
   */
  async switch(moduleKey: string, on: boolean, byMemberId: string): Promise<readonly string[]> {
    if (this.isOn(moduleKey) === on) return [];
    if (on) {
      const requiredOff = this.#registry.requirementsOf(moduleKey).filter((key) => !this.isOn(key));
      if (requiredOff.length > 0) throw new ModuleRequiresModule(moduleKey, requiredOff);
    }
    const switched = on ? [moduleKey] : [moduleKey, ...this.switchedOffWith(moduleKey)];
    const at = this.#clock.now();
    this.#db.transaction(
      () => {
        for (const key of switched) this.#save(key, on, at, byMemberId);
        if (!on) {
          for (const key of switched) {
            this.#registry
              .get(key)
              ?.accessLost?.({ tx: this.#db, familyId: this.#familyId, memberId: null });
            this.#registry.webhooks()?.moduleSwitchedOff(key);
          }
        }
      },
      { behavior: "immediate" },
    );
    for (const key of switched) {
      if (on) this.#off.delete(key);
      else this.#off.add(key);
    }
    for (const key of switched) {
      await this.#events.publish(new ModuleSwitched(key, on, byMemberId, at));
    }
    return switched;
  }

  #save(moduleKey: string, on: boolean, at: Date, byMemberId: string): void {
    this.#db
      .insert(moduleSwitches)
      .values({
        familyId: this.#familyId,
        moduleKey,
        switchedOn: on,
        changedAt: at,
        changedByMemberId: byMemberId,
      })
      .onConflictDoUpdate({
        target: [moduleSwitches.familyId, moduleSwitches.moduleKey],
        set: { switchedOn: on, changedAt: at, changedByMemberId: byMemberId },
      })
      .run();
  }
}
