import { createHash } from "node:crypto";
import type { Role, SignedInMember } from "@nothomealone/contracts";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { SessionEndedHook } from "../../src/platform/http/caller.ts";
import { SESSION_COOKIE } from "../../src/platform/http/session-cookie.ts";
import { FakeClock } from "../../src/test-support/fake-clock.ts";
import { FakePasswordHasher } from "../../src/test-support/fake-password-hasher.ts";
import { apiHeaders, buildTestApp, type TestApp } from "../../src/test-support/test-app.ts";

/** A password no rule refuses, which every member the helpers make signs in with. */
export const MEMBER_PASSWORD = "correct horse battery staple";

/** Longer ago than a sign-in counts as recent (10 minutes). */
const STALE_BY_MS = 11 * 60 * 1000;

export interface SignedInTestMember {
  readonly member: SignedInMember;
  /** The `cookie` header that signs requests in as the member: `headers: { cookie }`. */
  readonly cookie: string;
  /** The session token, as the cookie holds it. */
  readonly token: string;
  readonly password: string;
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
  /** A new client address for `inject({ remoteAddress })`, so per-address limits don't add up. */
  nextAddress(): string;
}

/** What a family's app is built with besides its fakes; see {@link buildTestApp}. */
export type FamilyOptions = Pick<
  NonNullable<Parameters<typeof buildTestApp>[0]>,
  | "modules"
  | "events"
  | "database"
  | "liveUpdatesTiming"
  | "freeSpace"
  | "files"
  | "apiVersions"
  | "avatarProcessor"
  | "secondFactors"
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
  let admin: { readonly username: string } | undefined;
  const nextAddress = (): string => {
    count += 1;
    return `10.${String(Math.floor(count / 65_536) % 256)}.${String(Math.floor(count / 256) % 256)}.${String(count % 256)}`;
  };

  const firstAdmin = async (username: string, displayName: string): Promise<SignedInTestMember> => {
    const token = setupTokenOf(testApp.issueFirstAdminSetupLink().url);
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/setup",
      headers: apiHeaders,
      remoteAddress: nextAddress(),
      payload: { token, username, displayName, timeZone: "UTC", password: MEMBER_PASSWORD },
    });
    admin = { username };
    return signedIn(response);
  };

  const adminCookie = async (): Promise<string> => {
    if (admin === undefined) return (await firstAdmin("founder", "Founder")).cookie;
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/session",
      headers: apiHeaders,
      remoteAddress: nextAddress(),
      payload: { username: admin.username, password: MEMBER_PASSWORD },
    });
    return signedIn(response).cookie;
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
        made = { ...made, member: { ...made.member, isAdmin: true } };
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

  return { ...testApp, clock, hasher, sessionEnded, makeSignedInMember, nextAddress };
}

/** The member an answer signs in, with the cookie it sets; throws when it signs no one in. */
function signedIn(response: InjectResponse): SignedInTestMember {
  if (response.statusCode !== 200) {
    throw new Error(`Signing in failed: ${String(response.statusCode)} ${response.body}`);
  }
  const token = sessionTokenOf(response);
  if (token === undefined) throw new Error("Signing in set no session cookie");
  const { member } = response.json<{ member: SignedInMember }>();
  return { member, cookie: sessionCookieHeader(token), token, password: MEMBER_PASSWORD };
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
