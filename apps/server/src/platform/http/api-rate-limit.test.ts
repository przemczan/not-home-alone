import { problemMediaType, problemTypes } from "@nothomealone/contracts";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  challengeCookieHeader,
  challengeTokenOf,
  MEMBER_PASSWORD,
  sessionCookieHeader,
  sessionTokenOf,
  setupSecondFactor,
  setupTokenOf,
  startSetupTotp,
} from "../../../test/support/members.ts";
import { FakeClock } from "../../test-support/fake-clock.ts";
import { FakePasswordHasher } from "../../test-support/fake-password-hasher.ts";
import { apiHeaders, buildTestApp, type TestApp } from "../../test-support/test-app.ts";
import { API_RATE_LIMIT } from "./api-rate-limit.ts";

const SHARED_ADDRESS = "203.0.113.80";

let server: TestApp;
let clock: FakeClock;

beforeEach(async () => {
  clock = new FakeClock();
  server = await buildTestApp({
    clock,
    passwordHasher: new FakePasswordHasher(),
    apiRateLimit: { limit: 3, windowMs: 60_000 },
  });
});
afterEach(async () => {
  await server.close();
});

async function getSession(remoteAddress: string, cookie?: string): Promise<InjectResponse> {
  return server.app.inject({
    method: "GET",
    url: "/api/v1/session",
    remoteAddress,
    headers: cookie === undefined ? {} : { cookie },
  });
}

function expectLimited(response: InjectResponse, retryAfter = "60"): void {
  expect(response.statusCode, response.body).toBe(429);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json()).toMatchObject({ type: problemTypes.rateLimited, status: 429 });
  expect(response.headers["retry-after"]).toBe(retryAfter);
}

/** Two sessions of the first admin, each signed in from an address of its own. */
async function twoSessions(): Promise<[string, string]> {
  const token = setupTokenOf(server.issueFirstAdminSetupLink().url);
  const enrolment = await startSetupTotp(server, token, "198.51.100.1");
  const setUp = await server.app.inject({
    method: "POST",
    url: "/api/v1/setup",
    headers: apiHeaders,
    remoteAddress: "198.51.100.1",
    payload: {
      token,
      username: "ola",
      displayName: "Ola",
      timeZone: "Europe/Warsaw",
      password: MEMBER_PASSWORD,
      secondFactor: setupSecondFactor(enrolment, clock),
    },
  });
  expect(setUp.statusCode, setUp.body).toBe(200);
  const [recoveryCode] = setUp.json<{ recoveryCodes: string[] }>().recoveryCodes;
  const challenged = await server.app.inject({
    method: "POST",
    url: "/api/v1/session",
    headers: apiHeaders,
    remoteAddress: "198.51.100.2",
    payload: { username: "ola", password: MEMBER_PASSWORD },
  });
  const signedIn = await server.app.inject({
    method: "POST",
    url: "/api/v1/session/second-factor",
    headers: { ...apiHeaders, cookie: challengeCookieHeader(challengeTokenOf(challenged) ?? "") },
    remoteAddress: "198.51.100.2",
    payload: { method: "recovery-code", code: recoveryCode },
  });
  expect(signedIn.statusCode, signedIn.body).toBe(200);
  return [
    sessionCookieHeader(sessionTokenOf(setUp) ?? ""),
    sessionCookieHeader(sessionTokenOf(signedIn) ?? ""),
  ];
}

describe("the API rate limit", () => {
  it("gives each signed-in session its own limit, from one address", async () => {
    const [first, second] = await twoSessions();
    for (let i = 0; i < 3; i += 1) {
      const response = await getSession(SHARED_ADDRESS, first);
      expect(response.statusCode, response.body).toBe(200);
      expect(response.json()).toMatchObject({ signedIn: true });
    }
    expectLimited(await getSession(SHARED_ADDRESS, first));

    for (let i = 0; i < 3; i += 1) {
      expect((await getSession(SHARED_ADDRESS, second)).statusCode).toBe(200);
    }
    expectLimited(await getSession(SHARED_ADDRESS, second));

    // Nor do the sessions use up the address's own limit, signed out.
    expect((await getSession(SHARED_ADDRESS)).statusCode).toBe(200);
  });

  it("keys a session by the session, wherever its requests come from", async () => {
    const [first] = await twoSessions();
    for (const address of ["192.0.2.1", "192.0.2.2", "192.0.2.3"]) {
      expect((await getSession(address, first)).statusCode).toBe(200);
    }
    expectLimited(await getSession("192.0.2.4", first));
  });

  it("makes signed-out requests from one address share a limit", async () => {
    for (let i = 0; i < 3; i += 1) {
      const response = await server.app.inject({
        method: "GET",
        url: "/api/v1/session",
        remoteAddress: SHARED_ADDRESS,
        // Another browser each time, behind the same address.
        headers: { "user-agent": `browser ${String(i)}` },
      });
      expect(response.statusCode).toBe(200);
    }
    const limited = await getSession(SHARED_ADDRESS);
    expectLimited(limited);
    // A made-up session token is signed out too, so it can't buy a limit of its own.
    expectLimited(await getSession(SHARED_ADDRESS, sessionCookieHeader("made-up")));

    // Another address has its own.
    expect((await getSession("203.0.113.81")).statusCode).toBe(200);
  });

  it("counts every API request, refused ones and data-changing ones too", async () => {
    const wrong = { username: "nobody", password: "wrong password!" };
    for (let i = 0; i < 3; i += 1) {
      const response = await server.app.inject({
        method: "POST",
        url: "/api/v1/session",
        headers: apiHeaders,
        remoteAddress: SHARED_ADDRESS,
        payload: wrong,
      });
      expect(response.statusCode).toBe(401);
    }
    expectLimited(
      await server.app.inject({
        method: "POST",
        url: "/api/v1/session",
        headers: apiHeaders,
        remoteAddress: SHARED_ADDRESS,
        payload: wrong,
      }),
    );
  });

  it("lets the address in again once the window has passed", async () => {
    for (let i = 0; i < 3; i += 1) await getSession(SHARED_ADDRESS);
    expectLimited(await getSession(SHARED_ADDRESS));
    clock.advance({ ms: 59_000 });
    expectLimited(await getSession(SHARED_ADDRESS), "1");
    clock.advance({ ms: 1000 });
    expect((await getSession(SHARED_ADDRESS)).statusCode).toBe(200);
  });

  it("leaves requests outside the API alone", async () => {
    for (let i = 0; i < 3; i += 1) await getSession(SHARED_ADDRESS);
    expectLimited(await getSession(SHARED_ADDRESS));
    const outside = await server.app.inject({
      method: "GET",
      url: "/not-the-api",
      remoteAddress: SHARED_ADDRESS,
    });
    expect(outside.statusCode).not.toBe(429);
  });

  it("is 600 requests a minute when not set", () => {
    expect(API_RATE_LIMIT).toEqual({ limit: 600, windowMs: 60_000 });
  });
});
