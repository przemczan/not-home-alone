import { describe, expect, it } from "vitest";
import { FIXTURE_MODULE_KEY, fixtureModule } from "../../../test/fixture-module/index.ts";
import { FakeClock } from "../../test-support/fake-clock.ts";
import { migratedDatabase, silentLogger } from "../../test-support/test-app.ts";
import { DomainEventBus } from "../events/domain-event-bus.ts";
import { ensureInstanceFamily } from "../family.ts";
import type { AccessLostContext, ModuleDefinition } from "./module-definition.ts";
import { ModuleRegistry } from "./module-registry.ts";
import { ModuleSwitched } from "./module-switched.ts";
import { ModuleRequiresModule, ModuleSwitches } from "./module-switches.ts";

function setup(accessLost: (context: AccessLostContext) => void) {
  const database = migratedDatabase();
  const familyId = ensureInstanceFamily(database.db);
  const switches = new ModuleSwitches({
    db: database.db,
    familyId,
    events: new DomainEventBus(silentLogger),
    clock: new FakeClock(),
    registry: new ModuleRegistry([{ ...fixtureModule(), accessLost }]),
  });
  return { database, familyId, switches };
}

describe("ModuleSwitches", () => {
  it("tells the module, in the switch's transaction, that everyone lost it when it is switched off", async () => {
    const calls: { familyId: string; memberId: string | null; inTransaction: boolean }[] = [];
    const { database, familyId, switches } = setup(({ familyId: family, memberId }) => {
      calls.push({ familyId: family, memberId, inTransaction: database.sqlite.inTransaction });
    });

    await switches.switch(FIXTURE_MODULE_KEY, false, "admin-1");
    expect(calls).toEqual([{ familyId, memberId: null, inTransaction: true }]);

    // Switching it on, or off again while it is off, loses nothing.
    await switches.switch(FIXTURE_MODULE_KEY, false, "admin-1");
    await switches.switch(FIXTURE_MODULE_KEY, true, "admin-1");
    expect(calls).toHaveLength(1);
  });

  it("keeps the module on when it fails to end what it gave out", async () => {
    const { database, switches } = setup(() => {
      throw new Error("The module failed");
    });

    await expect(switches.switch(FIXTURE_MODULE_KEY, false, "admin-1")).rejects.toThrow(
      "The module failed",
    );

    expect(switches.isOn(FIXTURE_MODULE_KEY)).toBe(true);
    expect(database.sqlite.prepare("SELECT * FROM module_switches").all()).toEqual([]);
  });
});

const DEPENDANT_KEY = "fixture-extra";

/**
 * The fixture and a module requiring it, each recording the `accessLost` calls it gets, and the
 * ModuleSwitched events published.
 */
function setupWithDependant() {
  const database = migratedDatabase();
  const familyId = ensureInstanceFamily(database.db);
  const lost: { moduleKey: string; inTransaction: boolean }[] = [];
  const losing = (moduleKey: string) => () => {
    lost.push({ moduleKey, inTransaction: database.sqlite.inTransaction });
  };
  const dependant: ModuleDefinition = {
    ...fixtureModule(),
    key: DEPENDANT_KEY,
    routes: [],
    eventTypes: [],
    requires: [FIXTURE_MODULE_KEY],
    accessLost: losing(DEPENDANT_KEY),
  };
  const events = new DomainEventBus(silentLogger);
  const published: { moduleKey: string; on: boolean }[] = [];
  events.subscribe(ModuleSwitched, ({ moduleKey, on }) => {
    published.push({ moduleKey, on });
  });
  const switches = new ModuleSwitches({
    db: database.db,
    familyId,
    events,
    clock: new FakeClock(),
    registry: new ModuleRegistry([
      { ...fixtureModule(), accessLost: losing(FIXTURE_MODULE_KEY) },
      dependant,
    ]),
  });
  const saved = (): { module_key: string; switched_on: number }[] =>
    database.sqlite
      .prepare<[], { module_key: string; switched_on: number }>(
        "SELECT module_key, switched_on FROM module_switches ORDER BY module_key",
      )
      .all();
  return { switches, lost, published, saved };
}

describe("ModuleSwitches with a required module", () => {
  it("refuses switching a module on while a module it requires is off, saving nothing", async () => {
    const { switches, published, saved } = setupWithDependant();
    await switches.switch(FIXTURE_MODULE_KEY, false, "admin-1");
    published.splice(0);
    const before = saved();

    const refused = switches.switch(DEPENDANT_KEY, true, "admin-1");

    await expect(refused).rejects.toThrow(ModuleRequiresModule);
    await expect(refused).rejects.toMatchObject({
      moduleKey: DEPENDANT_KEY,
      requiredOff: [FIXTURE_MODULE_KEY],
    });
    expect(switches.isOn(DEPENDANT_KEY)).toBe(false);
    expect(saved()).toEqual(before);
    expect(published).toEqual([]);
  });

  it("switches the modules needing it off with it, in one transaction, each told and published", async () => {
    const { switches, lost, published, saved } = setupWithDependant();
    expect(switches.switchedOffWith(FIXTURE_MODULE_KEY)).toEqual([DEPENDANT_KEY]);

    expect(await switches.switch(FIXTURE_MODULE_KEY, false, "admin-1")).toEqual([
      FIXTURE_MODULE_KEY,
      DEPENDANT_KEY,
    ]);

    expect(switches.isOn(FIXTURE_MODULE_KEY)).toBe(false);
    expect(switches.isOn(DEPENDANT_KEY)).toBe(false);
    expect(saved()).toEqual([
      { module_key: DEPENDANT_KEY, switched_on: 0 },
      { module_key: FIXTURE_MODULE_KEY, switched_on: 0 },
    ]);
    expect(lost).toEqual([
      { moduleKey: FIXTURE_MODULE_KEY, inTransaction: true },
      { moduleKey: DEPENDANT_KEY, inTransaction: true },
    ]);
    expect(published).toEqual([
      { moduleKey: FIXTURE_MODULE_KEY, on: false },
      { moduleKey: DEPENDANT_KEY, on: false },
    ]);
  });

  it("leaves the module needing it off when the required one goes back on", async () => {
    const { switches, published } = setupWithDependant();
    await switches.switch(FIXTURE_MODULE_KEY, false, "admin-1");
    published.splice(0);

    expect(await switches.switch(FIXTURE_MODULE_KEY, true, "admin-1")).toEqual([
      FIXTURE_MODULE_KEY,
    ]);

    expect(switches.isOn(DEPENDANT_KEY)).toBe(false);
    expect(published).toEqual([{ moduleKey: FIXTURE_MODULE_KEY, on: true }]);
    // Now the admin may switch it on.
    expect(await switches.switch(DEPENDANT_KEY, true, "admin-1")).toEqual([DEPENDANT_KEY]);
  });

  it("switches a module needing another off alone, leaving the one it requires on", async () => {
    const { switches, lost } = setupWithDependant();

    expect(await switches.switch(DEPENDANT_KEY, false, "admin-1")).toEqual([DEPENDANT_KEY]);

    expect(switches.isOn(FIXTURE_MODULE_KEY)).toBe(true);
    expect(lost).toEqual([{ moduleKey: DEPENDANT_KEY, inTransaction: true }]);
  });
});
