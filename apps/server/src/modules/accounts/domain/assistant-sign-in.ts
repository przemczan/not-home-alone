/**
 * An assistant's OAuth sign-in (docs/integrations/assistants.md#signing-in): which apps may ask,
 * where a code may be sent, and how long codes and tokens work.
 */

const SECOND_MS = 1000;
const HOUR_MS = 60 * 60 * SECOND_MS;
const DAY_MS = 24 * HOUR_MS;

export const ASSISTANT_CODE_LIFETIME_MS = 60 * SECOND_MS;
/** How long a code is kept after its end, so a second use still ends the connection it made. */
export const ASSISTANT_CODE_KEPT_MS = DAY_MS;
export const ACCESS_TOKEN_LIFETIME_MS = HOUR_MS;
/** Counted again at each use, so it is how long a connection may go unused. */
export const REFRESH_TOKEN_LIFETIME_MS = 90 * DAY_MS;
/** How long a replaced refresh token still works, as the answer with the new one can get lost. */
export const REPLACED_REFRESH_TOKEN_GRACE_MS = 60 * SECOND_MS;
export const UNUSED_CLIENT_KEPT_MS = DAY_MS;
export const LEFT_CLIENT_KEPT_MS = 90 * DAY_MS;

export const CLIENT_NAME_MAX_LENGTH = 60;
const CLIENT_ID_MAX_LENGTH = 2048;
const REDIRECT_URI_MAX_LENGTH = 2048;
const MAX_REDIRECT_URIS = 20;

const LOOPBACK_HOSTS: readonly string[] = ["localhost", "127.0.0.1", "[::1]"];

/** An app an assistant signs in from. Its name is its own word, checked by no one. */
export interface AssistantClient {
  /** Random for a registered app; its metadata document's address for one that has it. */
  readonly id: string;
  readonly familyId: string;
  readonly name: string;
  readonly redirectUris: readonly string[];
  readonly createdAt: Date;
  /** When it last got tokens; null until a member connects it. */
  readonly lastUsedAt: Date | null;
}

/** A one-time code, with what the member allowed. Only its SHA-256 is stored. */
export interface AssistantCode {
  readonly id: string;
  readonly familyId: string;
  readonly memberId: string;
  readonly clientId: string;
  readonly codeHash: Uint8Array;
  /** The base64url SHA-256 of the app's PKCE verifier (S256). */
  readonly codeChallenge: string;
  /** Where the code was sent; its use must name it again. */
  readonly redirectUri: string;
  /** The keys of the modules the member ticked. */
  readonly modules: readonly string[];
  readonly outsideCalendars: boolean;
  readonly createdAt: Date;
  readonly expiresAt: Date;
  readonly usedAt: Date | null;
  /** The connection its use made; null before it. */
  readonly connectionId: string | null;
}

export type AssistantTokenKind = "assistant-access" | "assistant-refresh";

/** An assistant's token, as stored: never the token itself. */
export interface AssistantToken {
  readonly familyId: string;
  readonly connectionId: string;
  readonly kind: AssistantTokenKind;
  readonly tokenHash: Uint8Array;
  readonly createdAt: Date;
  readonly expiresAt: Date;
  /** When a refresh token was used for a new one. */
  readonly replacedAt: Date | null;
}

/** `reused` is a replaced token used too late: it may have leaked, so its connection ends. */
export type AssistantTokenState = "usable" | "expired" | "reused";

export function assistantTokenState(
  { expiresAt, replacedAt }: Pick<AssistantToken, "expiresAt" | "replacedAt">,
  now: Date,
): AssistantTokenState {
  if (
    replacedAt !== null &&
    now.getTime() >= replacedAt.getTime() + REPLACED_REFRESH_TOKEN_GRACE_MS
  ) {
    return "reused";
  }
  return now.getTime() >= expiresAt.getTime() ? "expired" : "usable";
}

/** What an app says of itself, once checked. */
export type ClientDetails = Pick<AssistantClient, "name" | "redirectUris">;

/** The part of a registration or a metadata document that counts; the rest is ignored. */
export interface ClientMetadata {
  readonly client_name?: string | undefined;
  readonly redirect_uris: readonly string[];
  readonly token_endpoint_auth_method?: string | undefined;
}

/** Why an app's details are refused, in OAuth's words (RFC 7591). */
export type ClientRefusal = "invalid_redirect_uri" | "invalid_client_metadata";

/** The app's details, or why they are refused: only public apps, with safe ways back. */
export function clientDetailsOf(metadata: ClientMetadata): ClientDetails | ClientRefusal {
  const { redirect_uris: redirectUris, token_endpoint_auth_method: method = "none" } = metadata;
  if (method !== "none") return "invalid_client_metadata";
  const [first] = redirectUris;
  if (first === undefined || redirectUris.length > MAX_REDIRECT_URIS) return "invalid_redirect_uri";
  if (!redirectUris.every(isSafeRedirectUri)) return "invalid_redirect_uri";
  const name = shownName(metadata.client_name ?? "");
  return { name: name === "" ? new URL(first).hostname : name, redirectUris: [...redirectUris] };
}

/** The name without characters that show nothing or turn the text around, cut to fit. */
function shownName(name: string): string {
  const visible = name.replace(/\s+/gu, " ").replace(/\p{C}/gu, "").trim();
  return Array.from(visible).slice(0, CLIENT_NAME_MAX_LENGTH).join("").trim();
}

/** Whether a code may ever be sent there: `https`, or plain `http` to the member's own computer. */
function isSafeRedirectUri(redirectUri: string): boolean {
  const url = redirectUrlOf(redirectUri);
  return url !== undefined && (url.protocol === "https:" || isLoopbackUrl(url));
}

/** Whether the way back leads to an app on the member's own computer. */
export function isLoopbackRedirect(redirectUri: string): boolean {
  const url = redirectUrlOf(redirectUri);
  return url !== undefined && isLoopbackUrl(url);
}

/**
 * Whether the app registered this way back: exactly, except that an app on the member's computer
 * may use any port, as it picks a free one each time.
 */
export function isRegisteredRedirect(
  client: Pick<AssistantClient, "redirectUris">,
  redirectUri: string,
): boolean {
  const asked = redirectUrlOf(redirectUri);
  if (asked === undefined) return false;
  if (client.redirectUris.includes(redirectUri)) return true;
  if (!isLoopbackUrl(asked)) return false;
  return client.redirectUris.some((registered) => {
    const url = redirectUrlOf(registered);
    return url !== undefined && isLoopbackUrl(url) && withoutPort(url) === withoutPort(asked);
  });
}

/**
 * The address of the metadata document a client id names, or undefined when it names none: `https`,
 * with a path, and written exactly as it is fetched, so one document has one id.
 */
export function metadataDocumentUrl(clientId: string): URL | undefined {
  if (clientId.length > CLIENT_ID_MAX_LENGTH || !URL.canParse(clientId)) return undefined;
  const url = new URL(clientId);
  const isDocument =
    url.protocol === "https:" &&
    url.href === clientId &&
    url.pathname !== "/" &&
    url.username === "" &&
    url.password === "" &&
    !clientId.includes("#");
  return isDocument ? url : undefined;
}

function redirectUrlOf(redirectUri: string): URL | undefined {
  if (redirectUri.length > REDIRECT_URI_MAX_LENGTH || redirectUri.includes("#")) return undefined;
  if (!URL.canParse(redirectUri)) return undefined;
  const url = new URL(redirectUri);
  return url.username === "" && url.password === "" ? url : undefined;
}

function isLoopbackUrl(url: URL): boolean {
  return url.protocol === "http:" && LOOPBACK_HOSTS.includes(url.hostname);
}

function withoutPort(url: URL): string {
  return `${url.hostname}${url.pathname}${url.search}`;
}
