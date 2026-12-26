import { afterEach, beforeEach, expect, it } from "vitest";
import {
  assistantCode,
  changeAssistantSettings,
  connectAssistant,
  refreshAssistant,
  registerAssistantApp,
  requestAs,
} from "../../../../test/support/assistants.ts";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../test/support/members.ts";
import {
  SqliteAssistantClientRepository,
  SqliteAssistantCodeRepository,
  SqliteAssistantTokenRepository,
} from "../adapters/sqlite/sqlite-assistant-repositories.ts";
import { SqliteConnectionRepository } from "../adapters/sqlite/sqlite-connection-repository.ts";
import { SqliteTransactionRunner } from "../adapters/sqlite/sqlite-transaction-runner.ts";
import { RemoveEndedAssistants } from "./assistant-tokens.ts";

let family: Family;
let admin: SignedInTestMember;

beforeEach(async () => {
  family = await makeFamily();
  admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  await changeAssistantSettings(family, admin);
});
afterEach(async () => {
  await family.close();
});

function sweep(): number {
  const { db, sqlite } = family.database;
  return new RemoveEndedAssistants({
    clients: new SqliteAssistantClientRepository(db),
    codes: new SqliteAssistantCodeRepository(db),
    assistantTokens: new SqliteAssistantTokenRepository(db),
    connections: new SqliteConnectionRepository(db),
    transactions: new SqliteTransactionRunner(sqlite),
    clock: family.clock,
  }).execute(family.familyId);
}

function count(table: "oauth_clients" | "oauth_codes"): number {
  return family.database.sqlite.prepare(`SELECT 1 FROM ${table}`).all().length;
}

it("ends an assistant unused for 90 days, and leaves one in use and integration sessions", async () => {
  await connectAssistant(family, admin);
  const used = await connectAssistant(family, admin);
  const url = "/api/v1/integrations/connections";
  await requestAs(family, admin, "POST", url, { name: "Home Assistant" });
  family.clock.advance({ days: 89 });
  expect(sweep()).toBe(0);
  expect((await refreshAssistant(family, used)).statusCode).toBe(200);
  family.clock.advance({ days: 1 });

  expect(sweep()).toBe(1);
  const active = family.database.sqlite
    .prepare("SELECT kind FROM connections WHERE ended_at IS NULL ORDER BY kind")
    .all();
  expect(active).toEqual([{ kind: "assistant" }, { kind: "integration-session" }]);
});

it("removes a code and an app never used after a day", async () => {
  await assistantCode(family, admin, await registerAssistantApp(family));
  sweep();
  expect([count("oauth_codes"), count("oauth_clients")]).toEqual([1, 1]);
  family.clock.advance({ days: 1, minutes: 2 });
  sweep();
  expect([count("oauth_codes"), count("oauth_clients")]).toEqual([0, 0]);
});
