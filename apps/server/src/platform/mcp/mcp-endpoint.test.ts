import { once } from "node:events";
import { EVENTS_PATH, problemTypes, type ConnectionWithToken } from "@nothomealone/contracts";
import { afterEach, beforeEach, expect, it } from "vitest";
import { WebSocket } from "ws";
import {
  callAction,
  callMcp,
  changeAssistantSettings,
  connectAssistant,
  mcpResult,
  requestAs,
  type ConnectedAssistant,
} from "../../../test/support/assistants.ts";
import { makeFamily, type Family, type SignedInTestMember } from "../../../test/support/members.ts";

const REQUEST_LIMIT = 200;
const ONE_ADDRESS = "203.0.113.7";

let family: Family;
let admin: SignedInTestMember;
let assistant: ConnectedAssistant;

beforeEach(async () => {
  family = await makeFamily({ apiRateLimit: { limit: REQUEST_LIMIT, windowMs: 60_000 } });
  admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  await changeAssistantSettings(family, admin);
  assistant = await connectAssistant(family, admin);
});
afterEach(async () => {
  await family.close();
});

it("tells an app without a working token where to sign in", async () => {
  const metadata = `resource_metadata="${family.origin}/.well-known/oauth-protected-resource/mcp"`;
  const without = await callMcp(family, undefined);
  expect(without.statusCode).toBe(401);
  expect(without.headers["www-authenticate"]).toBe(`Bearer ${metadata}, scope="family"`);
  const refused = await callMcp(family, "made-up");
  expect(refused.statusCode).toBe(401);
  expect(refused.headers["www-authenticate"]).toContain('error="invalid_token"');
});

it("answers an assistant's calls, and has no stream or session", async () => {
  const { accessToken: token } = assistant;
  const started = await mcpResult(family, token, "initialize", {
    protocolVersion: "2025-11-25",
    capabilities: {},
    clientInfo: { name: "Claude", version: "1" },
  });
  expect(started).toMatchObject({
    protocolVersion: "2025-11-25",
    serverInfo: { name: "nothomealone" },
  });
  expect(await callAction(family, assistant, "list_members")).toEqual({
    items: [expect.objectContaining({ id: admin.member.id, role: "parent", you: true })],
  });
  for (const method of ["GET", "DELETE"] as const) {
    const headers = { authorization: `Bearer ${token}` };
    const response = await family.app.inject({ method, url: "/mcp", headers });
    expect([response.statusCode, response.headers["allow"]]).toEqual([405, "POST"]);
  }
});

it("refuses several calls in one request, which would get past the limit", async () => {
  const batch = await family.app.inject({
    method: "POST",
    url: "/mcp",
    headers: { authorization: `Bearer ${assistant.accessToken}` },
    payload: [{ jsonrpc: "2.0", id: 1, method: "tools/list" }],
  });
  expect(batch.statusCode).toBe(400);
});

it("refuses another site's page, and takes the instance's own", async () => {
  const from = (origin: string) =>
    callMcp(family, assistant.accessToken, { headers: { origin } }).then((each) => each.statusCode);
  expect(await from("https://evil.example.test")).toBe(403);
  expect(await from("null")).toBe(403);
  expect(await from(family.origin)).toBe(200);
});

it("takes no session, no integration session's token and no refresh token", async () => {
  const made = await requestAs(family, admin, "POST", "/api/v1/integrations/connections", {
    name: "Home Assistant",
  });
  const { token } = made.json<ConnectionWithToken>();
  const appToken = await family.signInApp(admin);
  for (const refused of [admin.token, appToken, token, assistant.refreshToken]) {
    expect((await callMcp(family, refused)).statusCode).toBe(401);
  }
  const withCookie = await callMcp(family, undefined, { headers: { cookie: admin.cookie } });
  expect(withCookie.statusCode).toBe(401);
});

it("keeps an assistant's tokens out of the REST API and the live-updates socket", async () => {
  await family.app.listen({ host: "127.0.0.1", port: 0 });
  const address = family.app.server.address();
  if (address === null || typeof address === "string") throw new Error("Not listening on a port");
  for (const token of [assistant.accessToken, assistant.refreshToken]) {
    const headers = { authorization: `Bearer ${token}` };
    for (const url of [
      "/api/v1/members",
      "/api/v1/tasks?view=all",
      "/api/v1/integrations/this-connection",
      "/api/v1/account/assistants",
    ]) {
      const response = await family.app.inject({ method: "GET", url, headers });
      expect(response.json(), url).toMatchObject({
        status: 401,
        type: problemTypes.signInRequired,
      });
    }
    const socket = new WebSocket(`ws://127.0.0.1:${String(address.port)}${EVENTS_PATH}`, {
      headers,
    });
    await expect(once(socket, "open")).rejects.toThrow("401");
  }
});

it("limits a connection to 120 calls a minute, whatever address they come from", async () => {
  for (let count = 0; count < 120; count += 1) await callMcp(family, assistant.accessToken);
  expect((await callMcp(family, assistant.accessToken)).statusCode).toBe(429);
  family.clock.advance({ minutes: 1 });
  expect((await callMcp(family, assistant.accessToken)).statusCode).toBe(200);
});

it("counts every request by address, however its path is written", async () => {
  const post = (url: string) =>
    family.app.inject({ method: "POST", url, remoteAddress: ONE_ADDRESS, payload: {} });
  for (let count = 0; count < REQUEST_LIMIT / 2; count += 1) {
    expect((await post("/mcp")).statusCode).toBe(401);
    expect((await post("/%6dcp")).statusCode).toBe(401);
  }
  expect((await post("/%6dcp")).statusCode).toBe(429);
  const metadata = await family.app.inject({
    method: "GET",
    url: "/.well-known/oauth-authorization-server",
    remoteAddress: ONE_ADDRESS,
  });
  expect(metadata.statusCode).toBe(429);
});
