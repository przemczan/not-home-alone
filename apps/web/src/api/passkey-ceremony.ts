import type {
  PasskeyAssertion,
  PasskeyCreationOptions,
  PasskeyRegistration,
  PasskeyRequestOptions,
} from "@nothomealone/contracts";
import {
  browserSupportsWebAuthn,
  browserSupportsWebAuthnAutofill,
  startAuthentication,
  startRegistration,
  WebAuthnAbortService,
  type AuthenticationResponseJSON,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/browser";

/**
 * The browser's side of a passkey (docs/accounts-and-access/decisions/0003-second-factor-and-passkeys.md):
 * each ceremony asks the server for its options, has the browser make or use a passkey, and sends
 * its answer back. A member who closes the browser's prompt has cancelled, which is no error: the
 * ceremony answers null.
 */

/** This browser can't make or use passkeys at all. */
export class PasskeysUnsupported extends Error {
  constructor() {
    super("This browser can't use passkeys.");
    this.name = "PasskeysUnsupported";
  }
}

/** Whether this browser can make and use passkeys. */
export function passkeysSupported(): boolean {
  return browserSupportsWebAuthn();
}

/** Whether the browser offers the member's passkeys in a username field's autofill. */
export async function passkeyAutofillSupported(): Promise<boolean> {
  return passkeysSupported() && (await browserSupportsWebAuthnAutofill());
}

/** Stops the ceremony waiting in the browser, such as the one in a username field's autofill. */
export function cancelPasskeyCeremony(): void {
  WebAuthnAbortService.cancelCeremony();
}

/** The member closed the browser's prompt, it timed out, or another ceremony took its place. */
function isCancel(error: unknown): boolean {
  return (
    error instanceof Error && (error.name === "NotAllowedError" || error.name === "AbortError")
  );
}

/**
 * Proves the member with one of their passkeys: `start` answers the server's options, the browser
 * asks the member for a passkey, and `finish` sends its answer. Answers null when the member
 * cancelled; `autofill` offers the passkeys in the username field instead of a prompt.
 */
export async function signWithPasskey<Result>(
  start: () => Promise<{ readonly options: PasskeyRequestOptions }>,
  finish: (response: PasskeyAssertion) => Promise<Result>,
  { autofill = false }: { readonly autofill?: boolean } = {},
): Promise<Result | null> {
  if (!passkeysSupported()) throw new PasskeysUnsupported();
  const { options } = await start();
  let response: AuthenticationResponseJSON;
  try {
    response = await startAuthentication({
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the server's options are this JSON form; the contract names only the fields it reads.
      optionsJSON: options as unknown as PublicKeyCredentialRequestOptionsJSON,
      useBrowserAutofill: autofill,
    });
  } catch (error) {
    if (isCancel(error)) return null;
    throw error;
  }
  return finish({ ...response, response: { ...response.response } });
}

/**
 * Makes a new passkey: `start` answers the server's options, the browser makes the passkey, and
 * `finish` sends it. Answers null when the member cancelled.
 */
export async function makePasskey<Result>(
  start: () => Promise<{ readonly options: PasskeyCreationOptions }>,
  finish: (response: PasskeyRegistration) => Promise<Result>,
): Promise<Result | null> {
  if (!passkeysSupported()) throw new PasskeysUnsupported();
  const { options } = await start();
  let response: RegistrationResponseJSON;
  try {
    response = await startRegistration({
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the server's options are this JSON form; the contract names only the fields it reads.
      optionsJSON: options as unknown as PublicKeyCredentialCreationOptionsJSON,
    });
  } catch (error) {
    if (isCancel(error)) return null;
    throw error;
  }
  return finish({ ...response, response: { ...response.response } });
}
