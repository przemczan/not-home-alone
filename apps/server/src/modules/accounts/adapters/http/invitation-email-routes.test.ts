import {
  problemMediaType,
  problemTypes,
  type CreatedInvitation,
  type Invitation,
  type ProblemType,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  auditEntries,
  lastAuditEntry,
  TEST_USER_AGENT,
} from "../../../../../test/support/audit.ts";
import {
  makeFamily,
  setupTokenOf,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
import { loadConfig } from "../../../../platform/config.ts";
import type {
  EmailMessage,
  MailSender,
  MailSendingResult,
} from "../../../../platform/email/index.ts";
import { apiHeaders } from "../../../../test-support/test-app.ts";

/** Records every email instead of sending it, and answers what the test sets. */
class FakeMailSender implements MailSender {
  readonly sent: EmailMessage[] = [];
  set = true;
  result: MailSendingResult = { sent: true };

  isSet(): boolean {
    return this.set;
  }

  send(message: EmailMessage): Promise<MailSendingResult> {
    if (!this.set) return Promise.resolve({ sent: false, reason: "not-set" });
    this.sent.push(message);
    return Promise.resolve(this.result);
  }
}

let family: Family;
let mailSender: FakeMailSender;
let admin: SignedInTestMember;

beforeEach(async () => {
  mailSender = new FakeMailSender();
  // An English instance, so an invitation's own Polish shows apart from it.
  family = await makeFamily({ mailSender, config: loadConfig({ DEFAULT_LANGUAGE: "en" }) });
  admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
});
afterEach(async () => {
  await family.close();
});

function send(
  method: "GET" | "POST",
  url: string,
  options: { readonly cookie?: string; readonly payload?: object } = {},
): Promise<LightMyRequestResponse> {
  return family.app.inject({
    method,
    url,
    headers: {
      ...apiHeaders,
      "user-agent": TEST_USER_AGENT,
      ...(options.cookie === undefined ? {} : { cookie: options.cookie }),
    },
    remoteAddress: family.nextAddress(),
    ...(options.payload === undefined ? {} : { payload: options.payload }),
  });
}

function expectProblem(response: LightMyRequestResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json()).toMatchObject({ type, status });
}

async function invite(details: {
  role?: "parent" | "child";
  email?: string;
  language?: "en" | "pl";
}): Promise<CreatedInvitation & { token: string }> {
  const response = await send("POST", "/api/v1/invitations", {
    cookie: admin.cookie,
    payload: { role: "child", ...details },
  });
  expect(response.statusCode, response.body).toBe(201);
  const created = response.json<CreatedInvitation>();
  return { ...created, token: setupTokenOf(created.url) };
}

function sendAgain(invitationId: string, cookie = admin.cookie): Promise<LightMyRequestResponse> {
  return send("POST", `/api/v1/invitations/${invitationId}/send-email`, { cookie });
}

function inspect(token: string): Promise<LightMyRequestResponse> {
  return send("POST", "/api/v1/invitations/inspect", { payload: { token } });
}

async function openInvitations(): Promise<Invitation[]> {
  const response = await send("GET", "/api/v1/invitations", { cookie: admin.cookie });
  expect(response.statusCode, response.body).toBe(200);
  return response.json<{ invitations: Invitation[] }>().invitations;
}

describe("creating an invitation with an email", () => {
  it("sends its link there in the shared layout, and lists when it was emailed", async () => {
    const created = await invite({ role: "parent", email: "  Ola@Example.COM " });

    expect(created.email).toEqual({ status: "sent" });
    expect(created.invitation).toMatchObject({
      email: "ola@example.com",
      language: null,
      emailedAt: family.clock.now().toISOString(),
    });
    expect(mailSender.sent).toHaveLength(1);
    const email = mailSender.sent[0];
    expect(email?.to).toBe("ola@example.com");
    expect(email?.subject).toContain(admin.member.displayName);
    expect(email?.text).toContain(created.url);
    expect(email?.html).toContain(`href="${created.url}"`);
    expect(email?.text).toContain("Sent by NotHomeAlone");
    expect(await openInvitations()).toEqual([created.invitation]);
    expect(lastAuditEntry(family, "invitation.emailed")).toEqual({
      id: expect.any(String),
      type: "invitation.emailed",
      details: { invitationId: created.invitation.id },
      at: family.clock.now().toISOString(),
      actor: { kind: "member", memberId: admin.member.id },
      targetMemberId: null,
      outcome: "succeeded",
      ip: expect.any(String),
      userAgent: TEST_USER_AGENT,
    });
  });

  it("writes the email in the invitation's language, or else the instance's", async () => {
    await invite({ email: "ola@example.com", language: "pl" });
    await invite({ email: "jan@example.com" });

    expect(mailSender.sent[0]?.html).toContain('<html lang="pl">');
    expect(mailSender.sent[1]?.html).toContain('<html lang="en">');
  });

  it("keeps the email but sends nothing while no mail server is set", async () => {
    mailSender.set = false;

    const created = await invite({ email: "ola@example.com" });

    expect(created.email).toEqual({ status: "not-set" });
    expect(created.invitation).toMatchObject({ email: "ola@example.com", emailedAt: null });
    expect(mailSender.sent).toEqual([]);
    expect(auditEntries(family, "invitation.emailed")).toEqual([]);
  });

  it("still makes the invitation when sending fails, and audits the failed attempt", async () => {
    mailSender.result = { sent: false, reason: "rejected" };

    const created = await invite({ email: "ola@example.com" });

    expect(created.email).toEqual({ status: "failed", reason: "rejected" });
    expect(created.invitation.emailedAt).toBeNull();
    expect((await inspect(created.token)).statusCode).toBe(200);
    const entry = lastAuditEntry(family, "invitation.emailed");
    expect(entry).toMatchObject({
      details: { invitationId: created.invitation.id, reason: "rejected" },
      outcome: "failed",
    });
    expect(JSON.stringify(entry)).not.toContain("ola@example.com");
    expect(JSON.stringify(entry)).not.toContain(created.token);
  });

  it("sends nothing for an invitation without an email", async () => {
    const created = await invite({});

    expect(created.email).toEqual({ status: "none" });
    expect(created.invitation).toMatchObject({ email: null, language: null, emailedAt: null });
    expect(mailSender.sent).toEqual([]);
  });

  it("refuses an address that isn't one", async () => {
    expectProblem(
      await send("POST", "/api/v1/invitations", {
        cookie: admin.cookie,
        payload: { role: "child", email: "not an address" },
      }),
      400,
      problemTypes.validationFailed,
    );
  });
});

describe("POST /api/v1/invitations/:invitationId/send-email", () => {
  it("sends a new link, and the old one stops working", async () => {
    const created = await invite({ email: "ola@example.com" });
    family.clock.advance({ minutes: 1 });

    const response = await sendAgain(created.invitation.id);

    expect(response.statusCode, response.body).toBe(200);
    const resent = response.json<CreatedInvitation>();
    expect(resent.email).toEqual({ status: "sent" });
    expect(resent.url).not.toBe(created.url);
    expect(resent.invitation).toEqual({
      ...created.invitation,
      emailedAt: family.clock.now().toISOString(),
    });
    expect(mailSender.sent[1]?.text).toContain(resent.url);
    expectProblem(await inspect(created.token), 400, problemTypes.invitationInvalid);
    expect((await inspect(setupTokenOf(resent.url))).statusCode).toBe(200);
    expect(auditEntries(family, "invitation.emailed")).toHaveLength(2);
  });

  it("answers the new link when sending fails", async () => {
    const created = await invite({ email: "ola@example.com" });
    mailSender.result = { sent: false, reason: "connection-failed" };

    const response = await sendAgain(created.invitation.id);

    expect(response.statusCode, response.body).toBe(200);
    const resent = response.json<CreatedInvitation>();
    expect(resent.email).toEqual({ status: "failed", reason: "connection-failed" });
    expect((await inspect(setupTokenOf(resent.url))).statusCode).toBe(200);
    expectProblem(await inspect(created.token), 400, problemTypes.invitationInvalid);
  });

  it("refuses an invitation without an email, whose link keeps working", async () => {
    const created = await invite({});

    expectProblem(await sendAgain(created.invitation.id), 409, problemTypes.invitationHasNoEmail);
    expect((await inspect(created.token)).statusCode).toBe(200);
  });

  it("refuses while no mail server is set, and the old link keeps working", async () => {
    mailSender.set = false;
    const created = await invite({ email: "ola@example.com" });

    expectProblem(await sendAgain(created.invitation.id), 409, problemTypes.emailNotSet);
    expect((await inspect(created.token)).statusCode).toBe(200);
  });

  it("answers 404 for one that isn't open: revoked or used", async () => {
    const revoked = await invite({ email: "ola@example.com" });
    const used = await invite({ email: "jan@example.com" });
    await send("POST", "/api/v1/invitations/accept", {
      payload: {
        token: used.token,
        username: "joiner",
        displayName: "Joiner",
        password: "the joiner's own pass phrase",
      },
    });
    await family.app.inject({
      method: "DELETE",
      url: `/api/v1/invitations/${revoked.invitation.id}`,
      headers: { ...apiHeaders, cookie: admin.cookie },
      remoteAddress: family.nextAddress(),
    });

    for (const id of [revoked.invitation.id, used.invitation.id, crypto.randomUUID()]) {
      expectProblem(await sendAgain(id), 404, problemTypes.notFound);
    }
    expect(mailSender.sent).toHaveLength(2);
  });

  it("refuses a Parent who isn't an admin, leaving the link working", async () => {
    const created = await invite({ email: "ola@example.com" });
    const parent = await family.makeSignedInMember({ role: "parent" });

    expectProblem(
      await sendAgain(created.invitation.id, parent.cookie),
      403,
      problemTypes.forbidden,
    );
    expect((await inspect(created.token)).statusCode).toBe(200);
  });

  it("needs a recent sign-in", async () => {
    const created = await invite({ email: "ola@example.com" });
    family.clock.advance({ minutes: 10 });

    expectProblem(await sendAgain(created.invitation.id), 403, problemTypes.recentSignInRequired);
    expect((await inspect(created.token)).statusCode).toBe(200);
  });
});
