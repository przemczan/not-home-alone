import { describe, expect, it } from "vitest";
import {
  assistantTokenState,
  clientDetailsOf,
  isRegisteredRedirect,
  metadataDocumentUrl,
} from "./assistant-sign-in.ts";

const CLAUDE = "https://claude.ai/api/mcp/auth_callback";

describe("the way back", () => {
  const client = { redirectUris: [CLAUDE, "http://localhost/callback"] };

  it.each([CLAUDE, "http://localhost/callback", "http://localhost:53124/callback"])(
    "takes %s, any port on the member's computer",
    (redirectUri) => {
      expect(isRegisteredRedirect(client, redirectUri)).toBe(true);
    },
  );

  it.each([
    `${CLAUDE}/`,
    `${CLAUDE}?next=1`,
    "https://claude.ai:8443/api/mcp/auth_callback",
    "https://claude.ai.example.com/api/mcp/auth_callback",
    "http://localhost:53124/other",
    "http://127.0.0.1:53124/callback",
    "https://localhost:53124/callback",
    "http://localhost.example.com/callback",
    "http://localhost:1@example.com/callback",
    "http://localhost:53124/callback#part",
    "not an address",
  ])("refuses %s", (redirectUri) => {
    expect(isRegisteredRedirect(client, redirectUri)).toBe(false);
  });
});

describe("an app's details", () => {
  it("are its name as text that shows, or its host, and its ways back", () => {
    expect(clientDetailsOf({ client_name: " Cla\u202Eude\n", redirect_uris: [CLAUDE] })).toEqual({
      name: "Claude",
      redirectUris: [CLAUDE],
    });
    expect(clientDetailsOf({ redirect_uris: [CLAUDE] })).toMatchObject({ name: "claude.ai" });
  });

  it.each([
    [[], "invalid_redirect_uri"],
    [["http://example.com/callback"], "invalid_redirect_uri"],
    [[CLAUDE, "javascript:alert(1)"], "invalid_redirect_uri"],
  ])("are refused with the ways back %j", (redirectUris, refusal) => {
    expect(clientDetailsOf({ redirect_uris: redirectUris })).toBe(refusal);
  });

  it("are refused for an app that signs in with a secret", () => {
    expect(
      clientDetailsOf({
        redirect_uris: [CLAUDE],
        token_endpoint_auth_method: "client_secret_basic",
      }),
    ).toBe("invalid_client_metadata");
  });
});

describe("a client id that names a metadata document", () => {
  it("is an https address with a path, written as it is fetched", () => {
    expect(metadataDocumentUrl("https://claude.ai/oauth/client.json")?.host).toBe("claude.ai");
    for (const clientId of [
      "http://claude.ai/client.json",
      "https://claude.ai/",
      "https://claude.ai/a/../client.json",
      "https://user@claude.ai/client.json",
      "https://claude.ai/client.json#part",
      "3f0c5a52",
    ]) {
      expect(metadataDocumentUrl(clientId), clientId).toBeUndefined();
    }
  });
});

describe("a token", () => {
  const replacedAt = new Date("2026-12-26T12:00:00Z");
  const expiresAt = new Date("2027-01-01T00:00:00Z");
  const after = (seconds: number) => new Date(replacedAt.getTime() + seconds * 1000);

  it("works until its end, and a replaced one for 60 seconds more", () => {
    expect(assistantTokenState({ expiresAt, replacedAt: null }, after(3600))).toBe("usable");
    expect(assistantTokenState({ expiresAt, replacedAt: null }, expiresAt)).toBe("expired");
    expect(assistantTokenState({ expiresAt, replacedAt }, after(59))).toBe("usable");
    expect(assistantTokenState({ expiresAt, replacedAt }, after(60))).toBe("reused");
  });
});
