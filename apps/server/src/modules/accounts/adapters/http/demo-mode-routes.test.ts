import { problemTypes } from "@nothomealone/contracts";
import type { LightMyRequestResponse } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import {
  makeFamily,
  MEMBER_PASSWORD,
  sessionCookieHeader,
  sessionTokenOf,
  setupSecondFactor,
  setupTokenOf,
  startSetupTotp,
  type Family,
} from "../../../../../test/support/members.ts";
import { loadConfig } from "../../../../platform/config.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";

// docs/accounts-and-access/decisions/0028-demo-mode.md

let family: Family | undefined;

afterEach(async () => {
  await family?.close();
  family = undefined;
});

async function familyWith(demoMode: boolean): Promise<Family> {
  family = await makeFamily({ config: loadConfig({ DEMO_MODE: String(demoMode) }) });
  return family;
}

function send(
  on: Family,
  method: "GET" | "POST" | "PUT",
  url: string,
  options: { readonly payload?: object; readonly cookie?: string } = {},
): Promise<LightMyRequestResponse> {
  return on.app.inject({
    method,
    url,
    headers: {
      ...apiHeaders,
      ...(options.cookie === undefined ? {} : { cookie: options.cookie }),
    },
    ...(options.payload === undefined ? {} : { payload: options.payload }),
    remoteAddress: on.nextAddress(),
  });
}

/** The first admin's set-up through the server command's link, with no second factor. */
function setUpFirstAdmin(on: Family, extra: object = {}): Promise<LightMyRequestResponse> {
  const token = setupTokenOf(on.issueFirstAdminSetupLink().url);
  return send(on, "POST", "/api/v1/setup", {
    payload: {
      token,
      username: "reviewer",
      displayName: "Reviewer",
      timeZone: "Europe/Warsaw",
      password: MEMBER_PASSWORD,
      ...extra,
    },
  });
}

describe("demo mode", () => {
  it("sets up the first admin with no second factor, acting as an admin at once", async () => {
    const demo = await familyWith(true);
    const setUp = await setUpFirstAdmin(demo);
    expect(setUp.statusCode, setUp.body).toBe(200);
    expect(setUp.json()).toMatchObject({
      member: { isAdmin: true, secondFactorEnrolmentRequired: false, recoveryCodesRequired: false },
      recoveryCodes: null,
    });
    const cookie = sessionCookieHeader(sessionTokenOf(setUp) ?? "");
    expect((await send(demo, "GET", "/api/v1/invitations", { cookie })).statusCode).toBe(200);
  });

  it("signs the admin in with their username and password alone", async () => {
    const demo = await familyWith(true);
    expect((await setUpFirstAdmin(demo)).statusCode).toBe(200);

    const signedIn = await send(demo, "POST", "/api/v1/session", {
      payload: { username: "reviewer", password: MEMBER_PASSWORD },
    });
    expect(signedIn.statusCode, signedIn.body).toBe(200);
    expect(signedIn.json()).toMatchObject({
      signedIn: true,
      member: { isAdmin: true, secondFactorEnrolmentRequired: false },
    });
  });

  it("still lets the first admin enrol a second factor, with recovery codes", async () => {
    const demo = await familyWith(true);
    const token = setupTokenOf(demo.issueFirstAdminSetupLink().url);
    const secondFactor = setupSecondFactor(
      await startSetupTotp(demo, token, demo.nextAddress()),
      demo.clock,
    );
    const setUp = await send(demo, "POST", "/api/v1/setup", {
      payload: {
        token,
        username: "owner",
        displayName: "Owner",
        timeZone: "Europe/Warsaw",
        password: MEMBER_PASSWORD,
        secondFactor,
      },
    });
    expect(setUp.statusCode, setUp.body).toBe(200);
    expect(setUp.json()).toMatchObject({ recoveryCodes: expect.any(Array) });
  });

  it("lets a Parent marked admin act as one with no second factor", async () => {
    const demo = await familyWith(true);
    const admin = await demo.makeSignedInMember({ role: "parent", isAdmin: true });
    const dad = await demo.makeSignedInMember({ role: "parent", username: "dad" });
    const marked = await send(demo, "PUT", `/api/v1/members/${dad.member.id}/admin`, {
      cookie: admin.cookie,
      payload: { isAdmin: true },
    });
    expect(marked.statusCode, marked.body).toBe(200);

    expect(
      (await send(demo, "GET", "/api/v1/session", { cookie: dad.cookie })).json(),
    ).toMatchObject({ member: { isAdmin: true, secondFactorEnrolmentRequired: false } });
    expect(
      (await send(demo, "GET", "/api/v1/invitations", { cookie: dad.cookie })).statusCode,
    ).toBe(200);
  });

  it("is off by default: the first admin's set-up needs a second factor", async () => {
    const real = await familyWith(false);
    const refused = await setUpFirstAdmin(real);
    expect(refused.statusCode, refused.body).toBe(400);
    expect(refused.json()).toMatchObject({ type: problemTypes.validationFailed });
  });
});
