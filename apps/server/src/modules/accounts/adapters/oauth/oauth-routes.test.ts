import { problemTypes } from "@nothomealone/contracts";
import type { LightMyRequestResponse } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  allowAssistant,
  assistantCode,
  ASSISTANT_WAY_BACK,
  callMcp,
  changeAssistantSettings,
  connectAssistant,
  postForm,
  refreshAssistant,
  registerAssistantApp,
  requestAs,
  swapAssistantCode,
  type AnsweredTokens,
  type OAuthForm,
} from "../../../../../test/support/assistants.ts";
import { auditEntries, auditRows } from "../../../../../test/support/audit.ts";
import {
  challengeCookieHeader,
  challengeTokenOf,
  makeFamily,
  MEMBER_PASSWORD,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import type { OutgoingFetch } from "../../../../platform/outgoing-requests/outgoing-fetch.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";

const DOCUMENT_ID = "https://assistant.example.test/client.json";
const ONE_ADDRESS = "203.0.113.7";

/** What happens while the app's metadata document is read. */
let whileReading: () => Promise<unknown>;

/** Answers the app's metadata document at its address, and nothing anywhere else. */
const documentFetch: OutgoingFetch = {
  fetchableUrl: (link) => new URL(link),
  fetch: ({ url }) =>
    whileReading().then(() =>
      url.href === DOCUMENT_ID
        ? {
            kind: "fetched",
            body: Buffer.from(
              JSON.stringify({
                client_id: DOCUMENT_ID,
                client_name: "Claude",
                redirect_uris: [ASSISTANT_WAY_BACK],
              }),
            ),
            validators: { etag: null, lastModified: null },
          }
        : { kind: "failed", reason: "unreachable" },
    ),
};

let family: Family;
let admin: SignedInTestMember;

beforeEach(async () => {
  whileReading = () => Promise.resolve();
  family = await makeFamily({ outgoingFetch: documentFetch });
  admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
  await changeAssistantSettings(family, admin);
});
afterEach(async () => {
  await family.close();
});

function expectRefused(response: LightMyRequestResponse, error: string, status = 400): void {
  expect([response.statusCode, response.json()]).toEqual([status, { error }]);
}

function activeAssistants(): number {
  return family.database.sqlite
    .prepare("SELECT id FROM connections WHERE kind = 'assistant' AND ended_at IS NULL")
    .all().length;
}

async function opensMcp(token: string): Promise<boolean> {
  const { statusCode } = await callMcp(family, token);
  expect([200, 401]).toContain(statusCode);
  return statusCode === 200;
}

function register(
  payload: Record<string, unknown>,
  remoteAddress = family.nextAddress(),
): Promise<LightMyRequestResponse> {
  return family.app.inject({ method: "POST", url: "/oauth/register", remoteAddress, payload });
}

function signInUrl(query: Record<string, string>): string {
  return `/api/v1/assistant-sign-in?${new URLSearchParams(query).toString()}`;
}

describe("the metadata", () => {
  it("leads from the MCP server to the sign-in, and no other well-known path answers", async () => {
    const { origin } = family;
    const read = (url: string) => family.app.inject({ method: "GET", url });
    for (const path of ["", "/mcp"]) {
      expect((await read(`/.well-known/oauth-protected-resource${path}`)).json()).toMatchObject({
        resource: `${origin}/mcp`,
        authorization_servers: [origin],
      });
    }
    expect((await read("/.well-known/oauth-authorization-server")).json()).toMatchObject({
      issuer: origin,
      authorization_endpoint: `${origin}/connect-assistant`,
      token_endpoint: `${origin}/oauth/token`,
      code_challenge_methods_supported: ["S256"],
      client_id_metadata_document_supported: true,
    });
    expect((await read("/.well-known/openid-configuration")).statusCode).toBe(404);
  });
});

describe("registering an app", () => {
  it("refuses an unsafe way back and an app with a secret", async () => {
    expectRefused(
      await register({ redirect_uris: ["http://assistant.example.test/callback"] }),
      "invalid_redirect_uri",
    );
    expectRefused(
      await register({
        redirect_uris: [ASSISTANT_WAY_BACK],
        token_endpoint_auth_method: "client_secret_basic",
      }),
      "invalid_client_metadata",
    );
    expectRefused(await register({ client_name: "Claude" }), "invalid_client_metadata");
  });

  it("is limited to 10 an hour per address", async () => {
    const details = { redirect_uris: [ASSISTANT_WAY_BACK] };
    for (let count = 0; count < 10; count += 1) {
      expect((await register(details, ONE_ADDRESS)).statusCode).toBe(201);
    }
    expect((await register(details, ONE_ADDRESS)).statusCode).toBe(429);
    expect((await register(details)).statusCode).toBe(201);
    family.clock.advance({ minutes: 60 });
    expect((await register(details, ONE_ADDRESS)).statusCode).toBe(201);
  });
});

describe("the member's side", () => {
  it("shows the app of a metadata document, and sends the member back with a code", async () => {
    const request = { clientId: DOCUMENT_ID, redirectUri: ASSISTANT_WAY_BACK, state: "s 1" };
    const read = await requestAs(family, admin, "GET", signInUrl(request));
    expect(read.json(), read.body).toEqual({
      appName: "Claude",
      returnHost: "assistant.example.test",
      onThisComputer: false,
      refusal: null,
      modules: ["calendar", "tasks", "shopping-list", "notes"],
      cancelTo: expect.stringContaining("error=access_denied"),
    });

    const allowed = await allowAssistant(family, admin, DOCUMENT_ID, { state: "s 1" });
    const wayBack = new URL(allowed.json<{ redirectTo: string }>().redirectTo);
    expect(`${wayBack.origin}${wayBack.pathname}`).toBe(ASSISTANT_WAY_BACK);
    expect(wayBack.searchParams.get("state")).toBe("s 1");
    expect(wayBack.searchParams.get("iss")).toBe(family.origin);
    const code = wayBack.searchParams.get("code") ?? "";
    expect((await swapAssistantCode(family, DOCUMENT_ID, code)).statusCode).toBe(200);
  });

  it("refuses an unknown app, another way back and another resource, with nowhere to go", async () => {
    const clientId = await registerAssistantApp(family);
    const cases = [
      { clientId: "made-up" },
      { clientId: "https://unreachable.example.test/client.json" },
      { redirectUri: `${ASSISTANT_WAY_BACK}/more` },
      { redirectUri: "https://evil.example.test/callback" },
      { resource: "https://other.example.test/mcp" },
    ];
    const reasons = [];
    for (const changed of cases) {
      const request = { clientId, redirectUri: ASSISTANT_WAY_BACK, ...changed };
      const read = await requestAs(family, admin, "GET", signInUrl(request));
      const allowed = await allowAssistant(family, admin, clientId, changed);
      for (const refused of [read, allowed]) {
        expect(refused.json(), refused.body).toMatchObject({
          status: 400,
          type: problemTypes.assistantSignInInvalid,
        });
        expect(refused.body).not.toContain("example.test/callback");
      }
      reasons.push(...read.json<{ reasons: string[] }>().reasons);
    }
    expect(reasons).toEqual([
      "unknown-app",
      "app-details-unusable",
      "way-back-not-registered",
      "way-back-not-registered",
      "another-resource",
    ]);
  });

  it("needs a whole and recent sign-in, second factor included", async () => {
    const clientId = await registerAssistantApp(family);
    const halfway = await family.app.inject({
      method: "POST",
      url: "/api/v1/session",
      headers: apiHeaders,
      remoteAddress: family.nextAddress(),
      payload: { username: admin.member.username, password: MEMBER_PASSWORD },
    });
    const cookie = challengeCookieHeader(challengeTokenOf(halfway) ?? "none");
    expect((await allowAssistant(family, { cookie }, clientId)).statusCode).toBe(401);

    family.clock.advance({ minutes: 11 });
    expect((await allowAssistant(family, admin, clientId)).json()).toMatchObject({
      type: problemTypes.recentSignInRequired,
    });
    const again = await family.signInWithTotp(
      admin.member.username,
      admin.secondFactor?.setupKey ?? "",
    );
    expect((await allowAssistant(family, again, clientId)).statusCode).toBe(200);
  });

  it("gives no code once the member's sessions ended while the app's details were read", async () => {
    const parent = await family.makeSignedInMember({ role: "parent" });
    whileReading = () =>
      requestAs(family, admin, "DELETE", `/api/v1/members/${parent.member.id}/sessions`);
    expect((await allowAssistant(family, parent, DOCUMENT_ID)).json()).toMatchObject({
      type: problemTypes.recentSignInRequired,
    });
    expect(family.database.sqlite.prepare("SELECT id FROM oauth_codes").all()).toEqual([]);
  });

  it("is for a Parent, once allowed, and for modules on offer only", async () => {
    const clientId = await registerAssistantApp(family);
    const child = await family.makeSignedInMember({ role: "child" });
    const refusalFor = async (member: SignedInTestMember): Promise<unknown> => {
      const request = { clientId, redirectUri: ASSISTANT_WAY_BACK };
      const { refusal, modules } = (
        await requestAs(family, member, "GET", signInUrl(request))
      ).json<{ refusal: string | null; modules: string[] }>();
      return [refusal, modules.length];
    };
    expect(await refusalFor(child)).toEqual(["child", 0]);
    expect((await allowAssistant(family, child, clientId)).statusCode).toBe(403);
    const chat = await allowAssistant(family, admin, clientId, { modules: ["tasks", "chat"] });
    expect(chat.json()).toMatchObject({ type: problemTypes.assistantModuleNotOffered });

    await changeAssistantSettings(family, admin, { allowed: false });
    expect(await refusalFor(admin)).toEqual(["not-allowed", 0]);
    expect((await allowAssistant(family, admin, clientId)).statusCode).toBe(409);
  });
});

describe("swapping the code", () => {
  it("connects the assistant, tells its member, and keeps no token or code readable", async () => {
    const clientId = await registerAssistantApp(family);
    const code = await assistantCode(family, admin, clientId, { modules: ["tasks", "calendar"] });
    const swapped = await swapAssistantCode(family, clientId, code, {
      resource: `${family.origin}/mcp`,
    });
    expect(swapped.headers["cache-control"]).toBe("no-store");
    const tokens = swapped.json<AnsweredTokens>();
    expect(tokens).toMatchObject({ token_type: "Bearer", expires_in: 3600 });
    expect(await opensMcp(tokens.access_token)).toBe(true);

    const [entry] = auditEntries(family, "connection.made");
    expect(entry).toMatchObject({
      actor: { memberId: admin.member.id },
      details: { kind: "assistant", name: "Claude" },
    });
    const stored = JSON.stringify([
      auditRows(family),
      ...["connections", "connection_tokens", "oauth_codes"].map((table) =>
        family.database.sqlite.prepare(`SELECT * FROM ${table}`).all(),
      ),
    ]);
    for (const secret of [code, tokens.access_token, tokens.refresh_token]) {
      expect(stored).not.toContain(secret);
      expect(stored).not.toContain(JSON.stringify([...Buffer.from(secret)]));
    }
    const notified = await requestAs(family, admin, "GET", "/api/v1/notifications");
    expect(notified.body).toContain('"assistant-connected"');
  });

  it.each<[string, OAuthForm, string, number]>([
    ["another way back", { redirect_uri: "https://evil.example.test/" }, "invalid_grant", 400],
    ["a wrong verifier", { code_verifier: "x".repeat(43) }, "invalid_grant", 400],
    ["no verifier", { code_verifier: undefined }, "invalid_request", 400],
    ["another resource", { resource: "https://other.example.test/mcp" }, "invalid_target", 400],
    ["an unknown app", { client_id: "made-up" }, "invalid_client", 401],
    ["a made-up code", { code: "made-up" }, "invalid_grant", 400],
    ["another grant type", { grant_type: "password" }, "unsupported_grant_type", 400],
  ])("refuses %s and connects nothing", async (_what, changed, error, status) => {
    const clientId = await registerAssistantApp(family);
    const code = await assistantCode(family, admin, clientId);
    expectRefused(await swapAssistantCode(family, clientId, code, changed), error, status);
    expect(activeAssistants()).toBe(0);
  });

  it("refuses a code after 60 seconds", async () => {
    const clientId = await registerAssistantApp(family);
    const code = await assistantCode(family, admin, clientId);
    family.clock.advance({ minutes: 1 });
    expectRefused(await swapAssistantCode(family, clientId, code), "invalid_grant");
    expect(activeAssistants()).toBe(0);
  });

  it("ends the connection of a code used twice, but not for another app", async () => {
    const clientId = await registerAssistantApp(family);
    const other = await registerAssistantApp(family);
    const code = await assistantCode(family, admin, clientId);
    expectRefused(await swapAssistantCode(family, other, code), "invalid_grant");
    const { access_token: token } = (
      await swapAssistantCode(family, clientId, code)
    ).json<AnsweredTokens>();
    expectRefused(await swapAssistantCode(family, other, code), "invalid_grant");
    expect(await opensMcp(token)).toBe(true);

    expectRefused(await swapAssistantCode(family, clientId, code), "invalid_grant");
    expect(await opensMcp(token)).toBe(false);
    expect(auditEntries(family, "connection.ended")).toHaveLength(1);
  });

  it("refuses a parameter given twice, and a body that isn't a form", async () => {
    const clientId = await registerAssistantApp(family);
    const post = (type: string, payload: string) =>
      family.app.inject({
        method: "POST",
        url: "/oauth/token",
        headers: { "content-type": type },
        payload,
      });
    const twice = `grant_type=refresh_token&refresh_token=a&client_id=${clientId}&client_id=b`;
    expectRefused(await post("application/x-www-form-urlencoded", twice), "invalid_request");
    expect((await post("application/json", "{}")).statusCode).toBe(415);
  });
});

describe("refreshing", () => {
  it("replaces the refresh token, taking the old one for 60 seconds more", async () => {
    const assistant = await connectAssistant(family, admin);
    const first = (await refreshAssistant(family, assistant)).json<AnsweredTokens>();
    family.clock.advance({ ms: 59_000 });
    const second = (await refreshAssistant(family, assistant)).json<AnsweredTokens>();
    expect(await opensMcp(second.access_token)).toBe(true);

    family.clock.advance({ ms: 1000 });
    expectRefused(await refreshAssistant(family, assistant), "invalid_grant");
    for (const token of [assistant.accessToken, first.access_token, second.access_token]) {
      expect(await opensMcp(token)).toBe(false);
    }
    const latest = { clientId: assistant.clientId, refreshToken: second.refresh_token };
    expectRefused(await refreshAssistant(family, latest), "invalid_grant");
  });

  it("refuses another app's token, an access token and another resource, ending nothing", async () => {
    const assistant = await connectAssistant(family, admin);
    const other = await registerAssistantApp(family);
    const { clientId, accessToken } = assistant;
    expectRefused(
      await refreshAssistant(family, { ...assistant, clientId: other }),
      "invalid_grant",
    );
    expectRefused(
      await refreshAssistant(family, { clientId, refreshToken: accessToken }),
      "invalid_grant",
    );
    expectRefused(
      await refreshAssistant(family, assistant, { resource: "https://other.example.test/mcp" }),
      "invalid_target",
    );
    expect(await opensMcp(accessToken)).toBe(true);
    expect((await refreshAssistant(family, assistant)).statusCode).toBe(200);
  });

  it("works on after the access token's hour, until 90 days without use", async () => {
    const assistant = await connectAssistant(family, admin);
    family.clock.advance({ minutes: 60 });
    expect(await opensMcp(assistant.accessToken)).toBe(false);
    const { refresh_token: refreshToken } = (
      await refreshAssistant(family, assistant)
    ).json<AnsweredTokens>();
    family.clock.advance({ days: 90 });
    expectRefused(
      await refreshAssistant(family, { clientId: assistant.clientId, refreshToken }),
      "invalid_grant",
    );
  });

  it("is limited to 60 an hour per address and app, unknown apps together", async () => {
    const { clientId } = await connectAssistant(family, admin);
    const ask = (id: string) =>
      postForm(
        family,
        "/oauth/token",
        { grant_type: "refresh_token", client_id: id, refresh_token: "made-up" },
        ONE_ADDRESS,
      );
    for (let count = 0; count < 60; count += 1) await ask(`made-up-${String(count)}`);
    expect((await ask("made-up")).statusCode).toBe(429);
    for (let count = 0; count < 60; count += 1) await ask(clientId);
    expect((await ask(clientId)).statusCode).toBe(429);
  });
});

describe("revoking", () => {
  it("ends the connection by either token, but only for its own app", async () => {
    const other = await registerAssistantApp(family);
    for (const which of ["accessToken", "refreshToken"] as const) {
      const assistant = await connectAssistant(family, admin);
      const revoke = (clientId: string) =>
        postForm(family, "/oauth/revoke", { client_id: clientId, token: assistant[which] });
      expect((await revoke(other)).statusCode).toBe(200);
      expect(await opensMcp(assistant.accessToken)).toBe(true);
      expect((await revoke(assistant.clientId)).statusCode).toBe(200);
      expect(await opensMcp(assistant.accessToken)).toBe(false);
      expectRefused(await refreshAssistant(family, assistant), "invalid_grant");
    }
  });
});
