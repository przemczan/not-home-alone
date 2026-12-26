import type { ConnectionAbilities } from "@nothomealone/contracts";

/**
 * The signed-in member a request comes from. The platform knows callers only through this shape and
 * {@link CallerResolver}; the accounts module makes them.
 */
export interface Caller {
  readonly memberId: string;
  readonly familyId: string;
  readonly role: "parent" | "child";
  /**
   * Only a Parent may be an admin, and only with a second factor and recovery codes: a member
   * marked admin without them is false here, with {@link Caller.secondFactorEnrolmentRequired}
   * (docs/accounts-and-access/decisions/0003-second-factor-and-passkeys.md).
   */
  readonly isAdmin: boolean;
  /**
   * The member is marked admin but has no second factor or no recovery codes yet, so acts as a
   * Parent until they add one and save their codes.
   */
  readonly secondFactorEnrolmentRequired: boolean;
  readonly sessionId: string;
  /** What the session signed in with: a browser, or the native app. */
  readonly sessionClient: SessionClient;
  /** Whether the session is on a shared device, with the shorter lifetimes. */
  readonly sharedDevice: boolean;
  /**
   * Until when the member counts as recently signed in, which `recentSignIn` routes need
   * (docs/accounts-and-access/decisions/0008-session-lifetimes.md).
   */
  readonly recentSignInUntil: Date;
  /**
   * The member signed in with a one-time password and must replace it before any signed-in route
   * but those marked `whilePasswordChangeRequired`.
   */
  readonly passwordChangeRequired: boolean;
}

/**
 * An integration session a request comes from, such as Home Assistant: never a member, so it is no
 * {@link Caller} and whatever needs one refuses it (docs/integrations/home-assistant.md).
 */
export interface ConnectionCaller {
  readonly connectionId: string;
  readonly familyId: string;
  /**
   * Its permission on the module now, read at every call, so a change reaches its open sockets at
   * once; `none` for a module it can't be given, and once it has ended.
   */
  permissionFor(moduleKey: string): "view" | "none";
  /** Whether it has the ability now, read at every call as its permissions are. */
  hasAbility(ability: keyof ConnectionAbilities): boolean;
}

/**
 * An assistant such as Claude at a call of the MCP server, acting as the member who connected it
 * (docs/integrations/assistants.md). It is no {@link Caller}: its token opens no route of the API.
 */
export interface AssistantCaller {
  readonly connectionId: string;
  readonly familyId: string;
  readonly memberId: string;
  readonly role: "parent" | "child";
  /** Whether it also reads outside calendars, which strangers can write in. */
  readonly outsideCalendars: boolean;
  /** Its permission on the module now: its member's own where they ticked it, `none` elsewhere. */
  permissionFor(moduleKey: string): "edit" | "view" | "none";
}

/** Finds the assistant of an access token; `main` binds it to the accounts module. */
export interface AssistantResolver {
  /** Null for an unknown or expired token, an ended assistant's, and any other kind of token. */
  resolve(familyId: string, accessToken: string): AssistantCaller | null;
}

/**
 * How a request carries its session: a browser's cookie, or the native app's
 * `Authorization: Bearer` header (docs/architecture/decisions/0007-mobile-app-authentication.md).
 */
export type SessionTransport = "cookie" | "bearer";

/** What a session signed in with; a browser's travels by cookie and the app's by bearer header. */
export type SessionClient = "browser" | "app";

/** A session token and how the request carried it. */
export interface SessionCredential {
  readonly token: string;
  readonly transport: SessionTransport;
}

/** Finds the caller of a session token; `main` binds it to the accounts module. */
export interface CallerResolver {
  /**
   * The credential's caller, or null when the token is unknown, its session has ended, or its
   * session isn't one carried that way.
   */
  resolve(familyId: string, credential: SessionCredential): Caller | null;
  /**
   * The integration session of a bearer token, or null for a cookie's, an unknown token, an
   * assistant's or one that has ended.
   */
  resolveConnection(familyId: string, credential: SessionCredential): ConnectionCaller | null;
}

/** Called with a session's id, or an integration session's connection id. */
export type SessionEndedListener = (sessionId: string) => void;

/**
 * Tells whoever holds something open for a session, such as a live-updates socket, that the session
 * ended, so they close it.
 */
export class SessionEndedHook {
  readonly #listeners = new Set<SessionEndedListener>();

  /** Calls `listener` for every session that ends from now on; the result stops it. */
  onSessionEnded(listener: SessionEndedListener): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  sessionEnded(sessionId: string): void {
    for (const listener of this.#listeners) listener(sessionId);
  }
}
