import { expect, it } from "vitest";
import { ensureInstanceFamily } from "../../../../platform/family.ts";
import { migratedDatabase } from "../../../../test-support/test-app.ts";
import {
  SqliteAssistantClientRepository,
  SqliteAssistantTokenRepository,
} from "./sqlite-assistant-repositories.ts";
import { SqliteConnectionRepository } from "./sqlite-connection-repository.ts";

const DAY_MS = 24 * 60 * 60 * 1000;
const day = (count: number) => new Date(count * DAY_MS);

function setup() {
  const database = migratedDatabase();
  const familyId = ensureInstanceFamily(database.db);
  database.sqlite
    .prepare(
      "INSERT INTO members (id, family_id, username, display_name, role, is_admin, created_at, colour) VALUES ('ola', ?, 'ola', 'Ola', 'parent', 0, 0, 'red')",
    )
    .run(familyId);
  const clients = new SqliteAssistantClientRepository(database.db);
  const connections = new SqliteConnectionRepository(database.db);
  const tokens = new SqliteAssistantTokenRepository(database.db);
  const addClient = (id: string, createdAt: Date, lastUsedAt: Date | null): void => {
    const redirectUris = ["http://localhost/callback"];
    clients.save({ id, familyId, name: "Claude", redirectUris, createdAt, lastUsedAt });
  };
  const connect = (id: string, clientId: string): void => {
    connections.add({
      id,
      familyId,
      kind: "assistant",
      name: "Claude",
      madeBy: "ola",
      memberId: "ola",
      createdAt: day(0),
      lastUsedAt: null,
      endedAt: null,
      modules: [{ key: "calendar", permission: "edit" }],
      abilities: { sendNotifications: false, createTasks: false, knowWhoIsHome: false },
      clientId,
      outsideCalendars: false,
    });
  };
  return { familyId, clients, connections, tokens, addClient, connect };
}

it("removes apps never used or left by everyone, and keeps an ended connection's name", () => {
  const { familyId, clients, connections, addClient, connect } = setup();
  addClient("never-used", day(1), null);
  addClient("just-registered", day(3), null);
  addClient("left", day(0), day(1));
  addClient("connected", day(0), day(1));
  connect("ended", "left");
  connections.end(familyId, "ended", day(1));
  connect("active", "connected");

  expect(clients.removeStale(familyId, { unusedBefore: day(2), leftBefore: day(2) })).toBe(2);

  const kept = ["never-used", "just-registered", "left", "connected"].filter(
    (id) => clients.find(familyId, id) !== undefined,
  );
  expect(kept).toEqual(["just-registered", "connected"]);
  expect(connections.listByIds(familyId, ["ended"])).toMatchObject([
    { name: "Claude", clientId: null },
  ]);
  expect(connections.listActiveAssistants(familyId, "ola")).toMatchObject([{ id: "active" }]);
});

it("replaces refresh tokens alone, sweeps expired ones, and ends all with the connection", () => {
  const { familyId, connections, tokens, addClient, connect } = setup();
  addClient("claude", day(0), null);
  connect("connection", "claude");
  const token = { familyId, connectionId: "connection", createdAt: day(0), replacedAt: null };
  const access = { ...token, kind: "assistant-access", tokenHash: Buffer.from("a") } as const;
  const refresh = { ...token, kind: "assistant-refresh", tokenHash: Buffer.from("r") } as const;
  tokens.add({ ...access, expiresAt: day(1) });
  tokens.add({ ...refresh, expiresAt: day(90) });

  tokens.replaceRefreshTokens(familyId, "connection", day(1));
  expect(tokens.find(familyId, access.kind, access.tokenHash)?.replacedAt).toBeNull();
  expect(tokens.find(familyId, refresh.kind, refresh.tokenHash)?.replacedAt).toEqual(day(1));
  expect(tokens.find(familyId, access.kind, refresh.tokenHash)).toBeUndefined();

  expect(tokens.removeExpired(familyId, day(1))).toBe(1);
  connections.end(familyId, "connection", day(2));
  expect(tokens.find(familyId, refresh.kind, refresh.tokenHash)).toBeUndefined();
});
