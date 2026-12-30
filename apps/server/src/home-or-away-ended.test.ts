import { randomBytes } from "node:crypto";
import type { NotificationPage } from "@nothomealone/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { makeFamily, type Family, type SignedInTestMember } from "../test/support/members.ts";
import { apiHeaders, migratedDatabase } from "./test-support/test-app.ts";

const families: Family[] = [];

afterEach(async () => {
  await Promise.all(families.splice(0).map((family) => family.close()));
});

/** A server on the same data, so each one after the first is a restart. */
function servers() {
  const options = { database: migratedDatabase(), secretKey: randomBytes(32) };
  return {
    run: (sql: string, ...values: string[]) => options.database.sqlite.prepare(sql).run(...values),
    start: async (): Promise<Family> => {
      const family = await makeFamily(options);
      families.push(family);
      return family;
    },
    stop: async (): Promise<void> => {
      await families.pop()?.close();
    },
  };
}

async function send(
  family: Family,
  { cookie }: SignedInTestMember,
  method: "GET" | "POST" | "PUT",
  path: string,
  payload?: object,
) {
  const response = await family.app.inject({
    method,
    url: `/api/v1${path}`,
    headers: { ...apiHeaders, cookie },
    ...(payload === undefined ? {} : { payload }),
  });
  expect(response.statusCode, response.body).toBeLessThan(300);
  return response;
}

async function toldTo(family: Family, member: SignedInTestMember) {
  const page = (await send(family, member, "GET", "/notifications")).json<NotificationPage>();
  return page.notifications.map(({ type, bodyKey, params }) => ({ type, bodyKey, params }));
}

describe("the first start after home or away ended", () => {
  it("tells the admins what to do, once, and nobody else", async () => {
    const server = servers();
    const before = await server.start();
    const admin = await before.makeSignedInMember({ role: "parent", isAdmin: true });
    const other = await before.makeSignedInMember({ role: "parent" });
    await send(before, admin, "POST", "/integrations/connections", {
      name: "Home Assistant",
      abilities: { knowWhoIsHome: true },
    });
    for (const name of ["Hall lights", "Workshop"]) {
      await send(before, admin, "POST", "/webhooks", {
        name,
        address: "https://receiver.example/hook",
        inHomeNetwork: false,
        events: ["task-added"],
      });
    }
    await server.stop();
    // What the migration leaves of a server that had home or away.
    server.run("INSERT INTO location_home_or_away_endings (family_id) SELECT id FROM families");
    server.run("UPDATE webhooks SET set_up_again = 1 WHERE name = 'Hall lights'");

    await server.start();
    await server.stop();
    const after = await server.start();

    const toAdmin = await toldTo(after, admin);
    expect(toAdmin).toHaveLength(2);
    expect(toAdmin).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: "connections-need-update" }),
        expect.objectContaining({
          type: "webhooks-to-set-up-again",
          params: { names: "Hall lights" },
        }),
      ]),
    );
    expect(await toldTo(after, other)).toEqual([]);
  });

  it("tells admins nothing that doesn't apply", async () => {
    const server = servers();
    const before = await server.start();
    const admin = await before.makeSignedInMember({ role: "parent", isAdmin: true });
    await server.stop();
    server.run("INSERT INTO location_home_or_away_endings (family_id) SELECT id FROM families");

    expect(await toldTo(await server.start(), admin)).toEqual([]);
  });
});
