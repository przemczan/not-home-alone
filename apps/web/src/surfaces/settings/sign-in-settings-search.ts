import { ssoProviderKinds, type SsoProviderKind } from "@nothomealone/contracts";

/** Settings › Sign-in's search: the kind of provider whose add dialog is open, if any. */
export interface SignInSettingsSearch {
  readonly add?: SsoProviderKind | undefined;
}

/**
 * Reads Settings › Sign-in's search. Only a known kind is kept, so a hand-typed or stale address
 * opens nothing rather than failing. An unknown one is answered as undefined, not left out, as the
 * router keeps the address's own value of a key the answer leaves out.
 */
export function validateSignInSettingsSearch(
  search: Record<string, unknown>,
): SignInSettingsSearch {
  return { add: ssoProviderKinds.find((kind) => kind === search["add"]) };
}
