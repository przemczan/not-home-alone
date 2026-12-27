import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makeFamily, type Family } from "../../../test/support/members.ts";
import { MadeThroughRecord } from "./made-through.ts";
import type { ItemsMadeThrough } from "./module-definition.ts";

const claude = { id: "claude", name: "Claude", memberId: "anna" };
const home = { id: "home", name: "Home Assistant", memberId: null };

let family: Family;
let record: MadeThroughRecord;
let tasks: ItemsMadeThrough;

beforeEach(async () => {
  family = await makeFamily();
  record = new MadeThroughRecord({
    db: family.database.db,
    familyId: family.familyId,
    connections: (ids) =>
      new Map([claude, home].filter(({ id }) => ids.includes(id)).map((each) => [each.id, each])),
  });
  tasks = record.of("tasks");
});
afterEach(async () => {
  await family.close();
});

describe("the made-through record", () => {
  it("keeps what an item was added through, and a change's until the next direct one", async () => {
    const item = randomUUID();
    await record.during(home.id, async () => {
      await Promise.resolve();
      tasks.added(item);
    });
    record.during(claude.id, () => {
      tasks.changed(item);
    });
    expect(tasks.of([item]).get(item)).toEqual({ addedThrough: home, changedThrough: claude });

    tasks.changed(item);
    expect(tasks.of([item]).get(item)).toEqual({ addedThrough: home });
  });

  it("carries what an item was added through on to one made out of it, whoever makes that", () => {
    const [first, next, afterDirect] = [randomUUID(), randomUUID(), randomUUID()];
    record.during(home.id, () => {
      tasks.added(first);
    });
    record.during(claude.id, () => {
      tasks.continued(next, first);
      tasks.continued(afterDirect, randomUUID());
    });
    expect(tasks.of([next, afterDirect])).toEqual(new Map([[next, { addedThrough: home }]]));
  });

  it("says nothing of an item written directly, removed, or of another module", () => {
    const [direct, removed, kept] = [randomUUID(), randomUUID(), randomUUID()];
    tasks.added(direct);
    tasks.changed(direct);
    record.during(home.id, () => {
      tasks.added(removed);
      tasks.added(kept);
    });
    tasks.removed([removed]);
    expect([...tasks.of([direct, removed, kept]).keys()]).toEqual([kept]);
    expect(record.of("notes").of([kept]).size).toBe(0);

    record.deleteForModule(family.database.db, family.familyId, "tasks");
    expect(tasks.of([kept]).size).toBe(0);
  });
});
