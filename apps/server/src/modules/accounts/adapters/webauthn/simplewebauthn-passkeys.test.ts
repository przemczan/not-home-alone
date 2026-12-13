import { describe, expect, it } from "vitest";
import { relyingPartyId, SimpleWebauthnPasskeys } from "./simplewebauthn-passkeys.ts";

describe("relyingPartyId", () => {
  it("is the instance's host name, without its scheme, port or path", () => {
    expect(relyingPartyId("https://home.example.org:8443")).toBe("home.example.org");
    expect(relyingPartyId("https://home.example.org/")).toBe("home.example.org");
    expect(relyingPartyId("http://localhost:3000")).toBe("localhost");
  });
});

describe("SimpleWebauthnPasskeys", () => {
  const passkeys = new SimpleWebauthnPasskeys("https://home.example.org:8443");

  it("asks for a discoverable, user-verified passkey for the member's handle, never their id", async () => {
    const handle = Buffer.alloc(32, 7);
    const options = await passkeys.registrationOptions(
      { handle, name: "ola", displayName: "Ola" },
      [{ credentialId: "AAAA", transports: ["internal"] }],
    );
    expect(options.rp.id).toBe("home.example.org");
    expect(options.user).toMatchObject({
      id: handle.toString("base64url"),
      name: "ola",
      displayName: "Ola",
    });
    expect(options).toMatchObject({
      authenticatorSelection: { residentKey: "required", userVerification: "required" },
      attestation: "none",
      excludeCredentials: [{ id: "AAAA", type: "public-key", transports: ["internal"] }],
    });
    expect(options.challenge).toMatch(/^[A-Za-z0-9_-]{20,}$/);
  });

  it("asks any passkey, or only those allowed, with user verification", async () => {
    const any = await passkeys.authenticationOptions();
    expect(any).toMatchObject({ rpId: "home.example.org", userVerification: "required" });
    expect(any.allowCredentials ?? []).toEqual([]);
    const allowed = await passkeys.authenticationOptions([
      { credentialId: "AAAA", transports: null },
    ]);
    expect(allowed.allowCredentials).toEqual([expect.objectContaining({ id: "AAAA" })]);
    expect(allowed.challenge).not.toBe(any.challenge);
  });
});
