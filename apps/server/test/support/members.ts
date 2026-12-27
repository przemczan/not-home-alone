import { createHash, createHmac } from "node:crypto";
import type { Role, SignedInMember } from "@nothomealone/contracts";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import type { Clock } from "../../src/platform/clock.ts";
import { SessionEndedHook } from "../../src/platform/http/caller.ts";
import { CHALLENGE_COOKIE, SESSION_COOKIE } from "../../src/platform/http/session-cookie.ts";
import { FakeClock } from "../../src/test-support/fake-clock.ts";
import { FakePasswordHasher } from "../../src/test-support/fake-password-hasher.ts";
import {
  apiHeaders,
  buildTestApp,
  TEST_APP_REDIRECT_URI,
  type TestApp,
} from "../../src/test-support/test-app.ts";

/** A password no rule refuses, which every member the helpers make signs in with. */
export const MEMBER_PASSWORD = "correct horse battery staple";

/** The PKCE pair the helpers' app sign-ins use (RFC 7636's example). */
const APP_CODE_VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const APP_CODE_CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

/** Longer ago than a sign-in counts as recent (10 minutes). */
const STALE_BY_MS = 11 * 60 * 1000;

export interface SignedInTestMember {
  readonly member: SignedInMember;
  /** The `cookie` header that signs requests in as the member: `headers: { cookie }`. */
  readonly cookie: string;
  /** The session token, as the cookie holds it. */
  readonly token: string;
  readonly password: string;
  /** The authenticator app the helpers enrolled for an admin; null for anyone else. */
  readonly secondFactor: TestSecondFactor | null;
}

/** An authenticator app enrolled through the API, as the member's phone would hold it. */
export interface TestSecondFactor {
  /** The base32 secret, as the app shows the setup key. */
  readonly setupKey: string;
  /** The 10 recovery codes it came with, when it was the member's first. */
  readonly recoveryCodes: readonly string[] | null;
}

export interface MemberOptions {
  readonly role: Role;
  /** Only a Parent may be an admin; false when left out. */
  readonly isAdmin?: boolean;
  /** False makes the sign-in older than 10 minutes, so `recentSignIn` routes refuse it. */
  readonly recent?: boolean;
  /** Made up when left out. */
  readonly username?: string;
  readonly displayName?: string;
}

export interface Family extends TestApp {
  readonly clock: FakeClock;
  readonly hasher: FakePasswordHasher;
  readonly sessionEnded: SessionEndedHook;
  /**
   * A member signed in through the API: the first admin through the first-admin set-up link, any
   * other added by an admin and set up through their own link. The first call that needs an admin
   * makes one (`founder`) when none exists yet; a second admin is marked in the database, quicker
   * than the route that marks one.
   */
  makeSignedInMember(options: MemberOptions): Promise<SignedInTestMember>;
  /**
   * Enrols an authenticator app for a signed-in member through Account › Sign-in methods, as an
   * admin must have one to act as an admin; their sign-in must still be recent.
   */
  enrolTotp(member: SignedInTestMember): Promise<TestSecondFactor>;
  /**
   * Signs a member with an authenticator app in through both steps: password, then the app's code.
   * The code's step is forgotten first, so a fake clock that stands still can sign in again.
   */
  signInWithTotp(username: string, setupKey: string): Promise<SignedInTestMember>;
  /**
   * Signs the member's native app in, as its sign-in does: a code the member confirms in the
   * browser, swapped for a bearer token, which this answers: `authorization: Bearer <token>`.
   */
  signInApp(member: SignedInTestMember): Promise<string>;
  /** A new client address for `inject({ remoteAddress })`, so per-address limits don't add up. */
  nextAddress(): string;
}

/** What a family's app is built with besides its fakes; see {@link buildTestApp}. */
export type FamilyOptions = Pick<
  NonNullable<Parameters<typeof buildTestApp>[0]>,
  | "modules"
  | "events"
  | "database"
  | "secretKey"
  | "liveUpdatesTiming"
  | "freeSpace"
  | "files"
  | "apiVersions"
  | "avatarProcessor"
  | "ssoProtocol"
  | "config"
  | "updates"
  | "gitCheckTiming"
  | "fetch"
  | "outgoingFetch"
  | "outgoingRequests"
  | "random"
  | "apiRateLimit"
  | "logger"
  | "allowedAppRedirectUris"
  | "googleIdTokenVerifier"
  | "googleServerClientId"
  | "mailSender"
  | "release"
>;

/**
 * A family on its own app and in-memory database, with a fake clock and a fast password hasher,
 * for `app.inject()` tests. Close it with `family.close()`.
 *
 * @example
 * const family = await makeFamily();
 * const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
 * await family.app.inject({ method: "GET", url: "/api/v1/members", headers: { cookie: admin.cookie } });
 */
export async function makeFamily(appOptions: FamilyOptions = {}): Promise<Family> {
  const clock = new FakeClock();
  const hasher = new FakePasswordHasher();
  const sessionEnded = new SessionEndedHook();
  const testApp = await buildTestApp({
    ...appOptions,
    clock,
    passwordHasher: hasher,
    sessionEnded,
  });
  const { app } = testApp;

  let count = 0;
  let admin: { readonly username: string; readonly setupKey: string } | undefined;
  const nextAddress = (): string => {
    count += 1;
    return `10.${String(Math.floor(count / 65_536) % 256)}.${String(Math.floor(count / 256) % 256)}.${String(count % 256)}`;
  };

  const firstAdmin = async (username: string, displayName: string): Promise<SignedInTestMember> => {
    const token = setupTokenOf(testApp.issueFirstAdminSetupLink().url);
    const enrolment = await startSetupTotp(testApp, token, nextAddress());
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/setup",
      headers: apiHeaders,
      remoteAddress: nextAddress(),
      payload: {
        token,
        username,
        displayName,
        timeZone: "UTC",
        password: MEMBER_PASSWORD,
        secondFactor: setupSecondFactor(enrolment, clock),
      },
    });
    const made = signedIn(response);
    const { recoveryCodes } = response.json<{ recoveryCodes: string[] }>();
    admin = { username, setupKey: enrolment.setupKey };
    return { ...made, secondFactor: { setupKey: enrolment.setupKey, recoveryCodes } };
  };

  const signInWithTotp = async (
    username: string,
    setupKey: string,
  ): Promise<SignedInTestMember> => {
    testApp.database.sqlite
      .prepare(
        "UPDATE second_factors SET last_used_step = NULL WHERE member_id = (SELECT id FROM members WHERE username = ?)",
      )
      .run(username);
    const remoteAddress = nextAddress();
    const challenged = await app.inject({
      method: "POST",
      url: "/api/v1/session",
      headers: apiHeaders,
      remoteAddress,
      payload: { username, password: MEMBER_PASSWORD },
    });
    const challengeToken = challengeTokenOf(challenged);
    if (challengeToken === undefined) {
      throw new Error(
        `Signing in asked for no code: ${String(challenged.statusCode)} ${challenged.body}`,
      );
    }
    const verified = await app.inject({
      method: "POST",
      url: "/api/v1/session/second-factor",
      headers: { ...apiHeaders, cookie: challengeCookieHeader(challengeToken) },
      remoteAddress,
      payload: { method: "totp", code: currentTotpCode(setupKey, clock) },
    });
    return { ...signedIn(verified), secondFactor: { setupKey, recoveryCodes: null } };
  };

  const adminCookie = async (): Promise<string> => {
    if (admin === undefined) return (await firstAdmin("founder", "Founder")).cookie;
    return (await signInWithTotp(admin.username, admin.setupKey)).cookie;
  };

  const enrolTotp = async (member: SignedInTestMember): Promise<TestSecondFactor> => {
    const headers = { ...apiHeaders, cookie: member.cookie };
    const started = await app.inject({
      method: "POST",
      url: "/api/v1/account/second-factors/totp/start",
      headers,
    });
    if (started.statusCode !== 200) {
      throw new Error(
        `Starting an enrolment failed: ${String(started.statusCode)} ${started.body}`,
      );
    }
    const enrolment = started.json<SetupTotp>();
    const added = await app.inject({
      method: "POST",
      url: "/api/v1/account/second-factors/totp",
      headers,
      payload: {
        enrolmentToken: enrolment.enrolmentToken,
        code: currentTotpCode(enrolment.setupKey, clock),
        name: "Test phone",
      },
    });
    if (added.statusCode !== 201) {
      throw new Error(`Adding an authenticator failed: ${String(added.statusCode)} ${added.body}`);
    }
    const { recoveryCodes } = added.json<{ recoveryCodes: string[] | null }>();
    return { setupKey: enrolment.setupKey, recoveryCodes };
  };

  const makeSignedInMember = async (options: MemberOptions): Promise<SignedInTestMember> => {
    const isAdmin = options.isAdmin ?? false;
    if (isAdmin && options.role !== "parent") throw new Error("Only a Parent may be an admin");
    count += 1;
    const username = options.username ?? `${options.role}${String(count)}`;
    const displayName =
      options.displayName ?? `${options.role === "parent" ? "Parent" : "Child"} ${String(count)}`;

    let made: SignedInTestMember;
    if (isAdmin && admin === undefined) {
      made = await firstAdmin(username, displayName);
    } else {
      const added = await app.inject({
        method: "POST",
        url: "/api/v1/members",
        headers: { ...apiHeaders, cookie: await adminCookie() },
        payload: { username, displayName, role: options.role },
      });
      if (added.statusCode !== 201) {
        throw new Error(`Adding a member failed: ${String(added.statusCode)} ${added.body}`);
      }
      const { setupLink } = added.json<{ setupLink: { url: string } }>();
      made = signedIn(
        await app.inject({
          method: "POST",
          url: "/api/v1/setup",
          headers: apiHeaders,
          remoteAddress: nextAddress(),
          payload: { token: setupTokenOf(setupLink.url), password: MEMBER_PASSWORD },
        }),
      );
      if (isAdmin) {
        testApp.database.sqlite
          .prepare("UPDATE members SET is_admin = 1 WHERE id = ?")
          .run(made.member.id);
        made = {
          ...made,
          member: { ...made.member, isAdmin: true },
          secondFactor: await enrolTotp(made),
        };
      }
    }

    if (options.recent === false) {
      testApp.database.sqlite
        .prepare(
          "UPDATE sessions SET recent_sign_in_at = recent_sign_in_at - ? WHERE token_hash = ?",
        )
        .run(STALE_BY_MS, sha256(made.token));
    }
    return made;
  };

  const signInApp = async (member: SignedInTestMember): Promise<string> => {
    const issued = await app.inject({
      method: "POST",
      url: "/api/v1/app-sign-in/codes",
      headers: { ...apiHeaders, cookie: member.cookie },
      remoteAddress: nextAddress(),
      payload: {
        redirectUri: TEST_APP_REDIRECT_URI,
        codeChallenge: APP_CODE_CHALLENGE,
        codeChallengeMethod: "S256",
        state: "state",
      },
    });
    if (issued.statusCode !== 200) throw new Error(`No app sign-in code: ${issued.body}`);
    const { redirectTo } = issued.json<{ redirectTo: string }>();
    const swapped = await app.inject({
      method: "POST",
      url: "/api/v1/app-sign-in/token",
      remoteAddress: nextAddress(),
      payload: {
        code: new URL(redirectTo).searchParams.get("code"),
        codeVerifier: APP_CODE_VERIFIER,
        redirectUri: TEST_APP_REDIRECT_URI,
      },
    });
    if (swapped.statusCode !== 200) throw new Error(`No app session: ${swapped.body}`);
    return swapped.json<{ token: string }>().token;
  };

  return {
    ...testApp,
    clock,
    hasher,
    sessionEnded,
    makeSignedInMember,
    enrolTotp,
    signInWithTotp,
    signInApp,
    nextAddress,
  };
}

/** An authenticator app's enrolment, as the start routes answer it. */
export interface SetupTotp {
  readonly enrolmentToken: string;
  readonly setupKey: string;
  readonly otpauthUri: string;
}

/** Starts the authenticator app an admin's set-up link enrols. */
export async function startSetupTotp(
  testApp: Pick<TestApp, "app">,
  token: string,
  remoteAddress: string,
): Promise<SetupTotp> {
  const response = await testApp.app.inject({
    method: "POST",
    url: "/api/v1/setup/second-factor/start",
    headers: apiHeaders,
    remoteAddress,
    payload: { token },
  });
  if (response.statusCode !== 200) {
    throw new Error(
      `Starting the set-up's app failed: ${String(response.statusCode)} ${response.body}`,
    );
  }
  return response.json<SetupTotp>();
}

/** The `secondFactor` an admin's set-up sends: the enrolment and the app's code of now. */
export function setupSecondFactor(
  enrolment: Pick<SetupTotp, "enrolmentToken" | "setupKey">,
  clock: Clock,
): { enrolmentToken: string; code: string } {
  return {
    enrolmentToken: enrolment.enrolmentToken,
    code: currentTotpCode(enrolment.setupKey, clock),
  };
}

/**
 * The code an authenticator app with this setup key shows at the clock's time: RFC 6238 with
 * SHA-1, 6 digits and 30-second steps, written apart from the server's, as a phone's app is.
 */
export function currentTotpCode(setupKey: string, clock: Clock): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(clock.now().getTime() / 30_000)));
  const mac = createHmac("sha1", base32Bytes(setupKey)).update(counter).digest();
  const offset = (mac.at(-1) ?? 0) & 0x0f;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

function base32Bytes(text: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = Array.from(text.toUpperCase(), (character) =>
    alphabet.indexOf(character).toString(2).padStart(5, "0"),
  ).join("");
  const bytes = bits.match(/.{8}/g) ?? [];
  return Buffer.from(bytes.map((byte) => Number.parseInt(byte, 2)));
}

/** The challenge token an answer's `Set-Cookie` sets, or undefined when it sets none. */
export function challengeTokenOf(response: InjectResponse): string | undefined {
  const cookie = response.cookies.find((each) => each.name === CHALLENGE_COOKIE);
  return cookie === undefined || cookie.value === "" ? undefined : cookie.value;
}

/** The `cookie` request header carrying a challenge token. */
export function challengeCookieHeader(token: string): string {
  return `${CHALLENGE_COOKIE}=${token}`;
}

/** The member an answer signs in, with the cookie it sets; throws when it signs no one in. */
function signedIn(response: InjectResponse): SignedInTestMember {
  if (response.statusCode !== 200) {
    throw new Error(`Signing in failed: ${String(response.statusCode)} ${response.body}`);
  }
  const token = sessionTokenOf(response);
  if (token === undefined) throw new Error("Signing in set no session cookie");
  const { member } = response.json<{ member: SignedInMember }>();
  return {
    member,
    cookie: sessionCookieHeader(token),
    token,
    password: MEMBER_PASSWORD,
    secondFactor: null,
  };
}

/** The session token an answer's `Set-Cookie` sets, or undefined when it sets none. */
export function sessionTokenOf(response: InjectResponse): string | undefined {
  const cookie = response.cookies.find((each) => each.name === SESSION_COOKIE);
  return cookie === undefined || cookie.value === "" ? undefined : cookie.value;
}

/** The `cookie` request header carrying a session token. */
export function sessionCookieHeader(token: string): string {
  return `${SESSION_COOKIE}=${token}`;
}

/** The token of a set-up link, from its fragment. */
export function setupTokenOf(url: string): string {
  const token = new URL(url).hash.slice(1);
  if (token === "") throw new Error(`The set-up link ${url} holds no token`);
  return token;
}

export function sha256(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}
