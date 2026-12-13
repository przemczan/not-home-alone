import { afterEach, describe, expect, it } from "vitest";
import { migratedDatabase } from "../test-support/test-app.ts";
import { families } from "./database/schema.ts";
import { ensureInstanceFamily } from "./family.ts";

describe("ensureInstanceFamily", () => {
  const database = migratedDatabase();
  afterEach(() => {
    database.db.delete(families).run();
  });

  it("creates the instance's family once and answers the same one after", () => {
    const createdAt = new Date("2026-12-12T10:00:00Z");
    const id = ensureInstanceFamily(database.db, () => createdAt);
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(ensureInstanceFamily(database.db)).toBe(id);
    expect(database.db.select().from(families).all()).toEqual([
      { id, createdAt, name: null, timeZone: null },
    ]);
  });
});
