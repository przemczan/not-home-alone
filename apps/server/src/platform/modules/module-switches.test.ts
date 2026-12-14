import { describe, expect, it } from "vitest";
import { FIXTURE_MODULE_KEY, fixtureModule } from "../../../test/fixture-module/index.ts";
import { FakeClock } from "../../test-support/fake-clock.ts";
import { migratedDatabase, silentLogger } from "../../test-support/test-app.ts";
import { DomainEventBus } from "../events/domain-event-bus.ts";
import { ensureInstanceFamily } from "../family.ts";
import type { AccessLostContext } from "./module-definition.ts";
import { ModuleRegistry } from "./module-registry.ts";
import { ModuleSwitches } from "./module-switches.ts";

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
