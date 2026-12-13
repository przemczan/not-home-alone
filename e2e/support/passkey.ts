import type { Page } from "@playwright/test";

/** A passkey the virtual authenticator holds, as Chromium's WebAuthn domain lists it. */
export interface VirtualCredential {
  readonly credentialId: string;
  readonly isResidentCredential: boolean;
  readonly rpId?: string;
  readonly userHandle?: string;
  readonly signCount: number;
}

export interface VirtualAuthenticator {
  /** The passkeys made on it so far. */
  credentials(): Promise<readonly VirtualCredential[]>;
  /** Takes it out of the browser, with its passkeys. */
  remove(): Promise<void>;
}

/**
 * A platform authenticator in the page's browser, through Chromium's DevTools protocol, as a
 * phone's or laptop's built-in one is: it keeps discoverable passkeys, always verifies the member
 * and answers each ceremony on its own, as if they touched it. Added before the page opens the app,
 * as it also turns the username field's passkey autofill off: Chromium may answer that waiting
 * ceremony with the virtual authenticator's passkey on its own, which would sign in before the test
 * asks for it. The buttons' ceremonies are what the tests use.
 */
export async function addVirtualAuthenticator(page: Page): Promise<VirtualAuthenticator> {
  await page.addInitScript(() => {
    Object.defineProperty(PublicKeyCredential, "isConditionalMediationAvailable", {
      configurable: true,
      value: () => Promise.resolve(false),
    });
  });
  const session = await page.context().newCDPSession(page);
  await session.send("WebAuthn.enable");
  const { authenticatorId } = await session.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  return {
    async credentials() {
      const { credentials } = await session.send("WebAuthn.getCredentials", { authenticatorId });
      return credentials;
    },
    async remove() {
      await session.send("WebAuthn.removeVirtualAuthenticator", { authenticatorId });
    },
  };
}
