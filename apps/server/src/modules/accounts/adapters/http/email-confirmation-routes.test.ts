import {
  problemMediaType,
  problemTypes,
  type ProblemType,
  type Profile,
} from "@nothomealone/contracts";
import type { LightMyRequestResponse } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  auditEntries,
  auditRows,
  lastAuditEntry,
  TEST_USER_AGENT,
} from "../../../../../test/support/audit.ts";
import {
  makeFamily,
  type Family,
  type SignedInTestMember,
} from "../../../../../test/support/members.ts";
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

const DAY_MS = 24 * 60 * 60 * 1000;

let family: Family;
let mailSender: FakeMailSender;
let admin: SignedInTestMember;

beforeEach(async () => {
  mailSender = new FakeMailSender();
  family = await makeFamily({ mailSender });
  admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
});
afterEach(async () => {
  await family.close();
});

function send(
  method: "GET" | "POST" | "PUT" | "DELETE",
  url: string,
  options: {
    readonly cookie?: string;
    readonly payload?: object;
    readonly remoteAddress?: string;
  } = {},
): Promise<LightMyRequestResponse> {
  return family.app.inject({
    method,
    url,
    headers: {
      ...apiHeaders,
      "user-agent": TEST_USER_AGENT,
      ...(options.cookie === undefined ? {} : { cookie: options.cookie }),
    },
    remoteAddress: options.remoteAddress ?? family.nextAddress(),
    ...(options.payload === undefined ? {} : { payload: options.payload }),
  });
}

function expectProblem(response: LightMyRequestResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json()).toMatchObject({ type, status });
}

function expectRefusedLink(response: LightMyRequestResponse, reason: string): void {
  expectProblem(response, 400, problemTypes.emailConfirmationInvalid);
  expect(response.json()).toMatchObject({ reasons: [reason] });
}

/** The profile a 200 answer holds. */
function profileOf(response: LightMyRequestResponse): Profile {
  expect(response.statusCode, response.body).toBe(200);
  return response.json<Profile>();
}

async function ownProfile(member: SignedInTestMember): Promise<Profile> {
  return profileOf(await send("GET", "/api/v1/account/profile", { cookie: member.cookie }));
}

function setEmail(member: SignedInTestMember, email: string | null) {
  return send("PUT", "/api/v1/account/email", { cookie: member.cookie, payload: { email } });
}

function useLinked(member: SignedInTestMember, ssoLinkId: string) {
  return send("PUT", "/api/v1/account/email/linked", {
    cookie: member.cookie,
    payload: { ssoLinkId },
  });
}

function sendAgain(member: SignedInTestMember) {
  return send("POST", "/api/v1/account/email/confirmation", { cookie: member.cookie });
}

function confirm(token: string, remoteAddress?: string) {
  return send("POST", "/api/v1/email-confirmations", {
    payload: { token },
    ...(remoteAddress === undefined ? {} : { remoteAddress }),
  });
}

/** The token of the confirmation link in an email, from its fragment. */
function tokenOf(email: EmailMessage | undefined): string {
  const match = /\/confirm-email#([A-Za-z0-9_-]+)/.exec(email?.text ?? "");
  if (match?.[1] === undefined) throw new Error("The email holds no confirmation link");
  return match[1];
}

/** The token of the last link sent. */
function lastToken(): string {
  return tokenOf(mailSender.sent.at(-1));
}

/** Types the email and opens the link sent to it, so it is the member's confirmed email. */
async function confirmEmail(member: SignedInTestMember, email: string): Promise<void> {
  profileOf(await setEmail(member, email));
  expect((await confirm(lastToken())).statusCode).toBe(204);
}

function inDays(days: number): string {
  return new Date(family.clock.now().getTime() + days * DAY_MS).toISOString();
}

function linkRows(memberId: string): number {
  return (
    family.database.sqlite
      .prepare<[string], { n: number }>(
        "SELECT count(*) AS n FROM email_confirmations WHERE member_id = ?",
      )
      .get(memberId)?.n ?? 0
  );
}

describe("typing an email", () => {
  it("keeps it pending and sends a link valid 24 hours, the confirmed one staying in use", async () => {
    const typed = profileOf(await setEmail(admin, "Mum@Example.com"));

    expect(typed).toMatchObject({
      email: null,
      pendingEmail: { address: "mum@example.com", linkExpiresAt: inDays(1) },
      emailConfirmationAvailable: true,
    });
    expect(await ownProfile(admin)).toEqual(typed);
    expect(mailSender.sent).toHaveLength(1);
    const email = mailSender.sent[0];
    expect(email?.to).toBe("mum@example.com");
    const token = tokenOf(email);
    expect(email?.text).toContain(`${family.origin}/confirm-email#${token}`);
    expect(email?.html).toContain(`href="${family.origin}/confirm-email#${token}"`);
    expect(lastAuditEntry(family, "member.email-confirmation-requested")).toMatchObject({
      actor: { kind: "member", memberId: admin.member.id },
      targetMemberId: admin.member.id,
      outcome: "succeeded",
      details: { sent: true },
    });

    expect((await confirm(token)).statusCode).toBe(204);
    expect(await ownProfile(admin)).toMatchObject({
      email: "mum@example.com",
      pendingEmail: null,
    });

    family.clock.advance({ minutes: 1 });
    expect(profileOf(await setEmail(admin, "mother@example.com"))).toMatchObject({
      email: "mum@example.com",
      pendingEmail: { address: "mother@example.com", linkExpiresAt: inDays(1) },
    });
    expect(mailSender.sent.at(-1)?.to).toBe("mother@example.com");
  });

  it("drops the waiting email and its link when the confirmed one is typed again", async () => {
    await confirmEmail(admin, "mum@example.com");
    profileOf(await setEmail(admin, "mother@example.com"));
    const waiting = lastToken();

    expect(profileOf(await setEmail(admin, "MUM@example.com"))).toMatchObject({
      email: "mum@example.com",
      pendingEmail: null,
    });

    expect(mailSender.sent).toHaveLength(2);
    expectRefusedLink(await confirm(waiting), "unknown");
    expect(await ownProfile(admin)).toMatchObject({ email: "mum@example.com" });
  });

  it("removes the confirmed and the waiting email alike with null, and their link", async () => {
    await confirmEmail(admin, "mum@example.com");
    profileOf(await setEmail(admin, "mother@example.com"));
    const waiting = lastToken();

    expect(profileOf(await setEmail(admin, null))).toMatchObject({
      email: null,
      pendingEmail: null,
    });

    expectRefusedLink(await confirm(waiting), "unknown");
    expect(lastAuditEntry(family, "member.email-changed").details).toEqual({ change: "removed" });
  });

  it("refuses an email another member confirmed, sending nothing", async () => {
    await confirmEmail(admin, "mum@example.com");
    const parent = await family.makeSignedInMember({ role: "parent" });

    expectProblem(await setEmail(parent, "MUM@example.COM"), 409, problemTypes.emailTaken);

    expect(mailSender.sent).toHaveLength(1);
    expect(await ownProfile(parent)).toMatchObject({ email: null, pendingEmail: null });
  });

  it("keeps the email waiting when the mail server doesn't take the link, and audits the failure", async () => {
    mailSender.result = { sent: false, reason: "rejected" };

    const response = await setEmail(admin, "mum@example.com");

    expectProblem(response, 502, problemTypes.emailSendingFailed);
    expect(response.json()).toMatchObject({ reasons: ["rejected"] });
    expect(await ownProfile(admin)).toMatchObject({
      email: null,
      pendingEmail: { address: "mum@example.com" },
    });
    expect(lastAuditEntry(family, "member.email-confirmation-requested")).toMatchObject({
      outcome: "failed",
      details: { sent: false },
    });
  });
});

describe("without a mail server", () => {
  it("keeps the typed email waiting with no link, and refuses to send one", async () => {
    mailSender.set = false;

    expect(profileOf(await setEmail(admin, "mum@example.com"))).toMatchObject({
      email: null,
      pendingEmail: { address: "mum@example.com", linkExpiresAt: null },
      emailConfirmationAvailable: false,
    });
    expectProblem(await sendAgain(admin), 409, problemTypes.emailNotSet);

    expect(mailSender.sent).toEqual([]);
    expect(linkRows(admin.member.id)).toBe(0);
    expect(auditEntries(family, "member.email-confirmation-requested")).toMatchObject([
      { outcome: "succeeded", details: { sent: false } },
    ]);
  });

  it("sends the waiting email a link once one is set", async () => {
    mailSender.set = false;
    profileOf(await setEmail(admin, "mum@example.com"));
    mailSender.set = true;

    expect(profileOf(await sendAgain(admin))).toMatchObject({
      pendingEmail: { address: "mum@example.com", linkExpiresAt: inDays(1) },
      emailConfirmationAvailable: true,
    });
    expect((await confirm(lastToken())).statusCode).toBe(204);
    expect(await ownProfile(admin)).toMatchObject({ email: "mum@example.com" });
  });
});

describe("POST /api/v1/account/email/confirmation", () => {
  it("sends a new link valid 24 hours from now, and the older one stops working", async () => {
    profileOf(await setEmail(admin, "mum@example.com"));
    const older = lastToken();
    family.clock.advance({ minutes: 120 });

    expect(profileOf(await sendAgain(admin))).toMatchObject({
      pendingEmail: { address: "mum@example.com", linkExpiresAt: inDays(1) },
    });

    const newer = lastToken();
    expect(newer).not.toBe(older);
    expect(mailSender.sent.at(-1)?.to).toBe("mum@example.com");
    expectRefusedLink(await confirm(older), "unknown");
    expect((await confirm(newer)).statusCode).toBe(204);
  });

  it("refuses a member with no email waiting, whether or not a mail server is set", async () => {
    await confirmEmail(admin, "mum@example.com");

    expectProblem(await sendAgain(admin), 409, problemTypes.noPendingEmail);
    mailSender.set = false;
    expectProblem(await sendAgain(admin), 409, problemTypes.noPendingEmail);
    expect(mailSender.sent).toHaveLength(1);
  });

  it("sends at most 5 links an hour per member, typing and sending again alike", async () => {
    profileOf(await setEmail(admin, "mum@example.com"));
    for (let again = 0; again < 3; again += 1) profileOf(await sendAgain(admin));
    profileOf(await setEmail(admin, "mother@example.com"));

    expectProblem(await sendAgain(admin), 429, problemTypes.rateLimited);
    expectProblem(await setEmail(admin, "mama@example.com"), 429, problemTypes.rateLimited);
    expect(mailSender.sent).toHaveLength(5);
    expect(await ownProfile(admin)).toMatchObject({
      pendingEmail: { address: "mother@example.com" },
    });
    // Another member has links of their own.
    const parent = await family.makeSignedInMember({ role: "parent" });
    profileOf(await setEmail(parent, "dad@example.com"));

    family.clock.advance({ minutes: 60 });
    profileOf(await sendAgain(admin));
    expect(mailSender.sent).toHaveLength(7);
  });
});

describe("POST /api/v1/email-confirmations", () => {
  it("confirms the waiting email signed out, once, and audits it without the address", async () => {
    profileOf(await setEmail(admin, "mum@example.com"));
    const token = lastToken();

    const response = await confirm(token);

    expect(response.statusCode, response.body).toBe(204);
    expect(response.body).toBe("");
    expect(await ownProfile(admin)).toMatchObject({
      email: "mum@example.com",
      pendingEmail: null,
    });
    expect(lastAuditEntry(family, "member.email-changed")).toMatchObject({
      actor: { kind: "member", memberId: admin.member.id },
      targetMemberId: admin.member.id,
      outcome: "succeeded",
      details: { change: "added", via: "confirmation-link" },
    });
    expectRefusedLink(await confirm(token), "used");
    expect(auditEntries(family, "member.email-changed")).toHaveLength(1);
  });

  it("audits a confirmed email replacing another as changed", async () => {
    await confirmEmail(admin, "mum@example.com");
    await confirmEmail(admin, "mother@example.com");

    expect(auditEntries(family, "member.email-changed").map((entry) => entry.details)).toEqual([
      { change: "added", via: "confirmation-link" },
      { change: "changed", via: "confirmation-link" },
    ]);
    expect(await ownProfile(admin)).toMatchObject({ email: "mother@example.com" });
  });

  it("refuses a link after its 24 hours, leaving the email waiting", async () => {
    profileOf(await setEmail(admin, "mum@example.com"));
    const token = lastToken();
    family.clock.advance({ ms: DAY_MS });

    expectRefusedLink(await confirm(token), "expired");

    expect(await ownProfile(admin)).toMatchObject({
      email: null,
      pendingEmail: { address: "mum@example.com", linkExpiresAt: null },
    });
  });

  it("works until the last moment of its 24 hours", async () => {
    profileOf(await setEmail(admin, "mum@example.com"));
    family.clock.advance({ ms: DAY_MS - 1 });

    expect((await confirm(lastToken())).statusCode).toBe(204);
  });

  it("refuses a link sent to an email no longer waiting", async () => {
    profileOf(await setEmail(admin, "mum@example.com"));
    const older = lastToken();
    profileOf(await setEmail(admin, "mother@example.com"));

    expectRefusedLink(await confirm(older), "unknown");

    expect(await ownProfile(admin)).toMatchObject({
      email: null,
      pendingEmail: { address: "mother@example.com" },
    });
  });

  it("refuses a link the email typed while email was off replaced", async () => {
    profileOf(await setEmail(admin, "mum@example.com"));
    const older = lastToken();
    mailSender.set = false;
    profileOf(await setEmail(admin, "mother@example.com"));

    expectRefusedLink(await confirm(older), "unknown");
    expect(await ownProfile(admin)).toMatchObject({
      email: null,
      pendingEmail: { address: "mother@example.com", linkExpiresAt: null },
    });
  });

  it("gives the email to whoever confirms it first; the other gets email-taken", async () => {
    const parent = await family.makeSignedInMember({ role: "parent" });
    profileOf(await setEmail(admin, "shared@example.com"));
    const adminToken = lastToken();
    profileOf(await setEmail(parent, "Shared@Example.com"));
    const parentToken = lastToken();

    expect((await confirm(parentToken)).statusCode).toBe(204);
    expectProblem(await confirm(adminToken), 409, problemTypes.emailTaken);

    expect(await ownProfile(parent)).toMatchObject({ email: "shared@example.com" });
    expect(await ownProfile(admin)).toMatchObject({
      email: null,
      pendingEmail: { address: "shared@example.com" },
    });
    expect(auditEntries(family, "member.email-changed")).toHaveLength(1);
  });

  it("refuses a disabled member's link, which works again once they're enabled", async () => {
    const child = await family.makeSignedInMember({ role: "child" });
    profileOf(await setEmail(child, "kid@example.com"));
    const token = lastToken();
    const disable = (disabled: boolean) =>
      send("PUT", `/api/v1/members/${child.member.id}/disabled`, {
        cookie: admin.cookie,
        payload: { disabled },
      });
    expect((await disable(true)).statusCode).toBe(200);

    expectRefusedLink(await confirm(token), "unknown");

    expect((await disable(false)).statusCode).toBe(200);
    expect((await confirm(token)).statusCode).toBe(204);
  });

  it("refuses a token no link has, and one that isn't a token", async () => {
    expectRefusedLink(await confirm("no-such-token"), "unknown");
    expectProblem(await confirm(""), 400, problemTypes.validationFailed);
  });

  it("opens at most 20 links a minute from one address", async () => {
    profileOf(await setEmail(admin, "mum@example.com"));
    const token = lastToken();
    const address = "203.0.113.7";
    for (let attempt = 0; attempt < 20; attempt += 1) {
      expectRefusedLink(await confirm(`guess-${String(attempt)}`, address), "unknown");
    }

    expectProblem(await confirm(token, address), 429, problemTypes.rateLimited);
    expect(await ownProfile(admin)).toMatchObject({ email: null });

    expect((await confirm(token, "203.0.113.8")).statusCode).toBe(204);
    family.clock.advance({ minutes: 1 });
    expectRefusedLink(await confirm(token, address), "used");
  });
});

describe("PUT /api/v1/account/email/linked", () => {
  let providerCount = 0;

  /** A link of the member's to a provider of `kind`, as a sign-in with it would leave it. */
  function linkOf(
    member: SignedInTestMember,
    link: { readonly email: string | null; readonly verified: boolean },
  ): string {
    providerCount += 1;
    const providerId = crypto.randomUUID();
    const linkId = crypto.randomUUID();
    const issuer = `https://id${String(providerCount)}.example.org`;
    family.database.sqlite
      .prepare(
        `INSERT INTO sso_providers (id, family_id, kind, name, issuer, client_id, client_secret_sealed,
           enabled, created_at, updated_at)
         VALUES (?, ?, 'oidc', 'Family ID', ?, 'client', x'00', 1, 0, 0)`,
      )
      .run(providerId, family.familyId, issuer);
    family.database.sqlite
      .prepare(
        `INSERT INTO sso_links (id, family_id, member_id, provider_id, issuer, subject, email,
           email_verified, created_at)
         VALUES (?, ?, ?, ?, ?, 'subject', ?, ?, 0)`,
      )
      .run(
        linkId,
        family.familyId,
        member.member.id,
        providerId,
        issuer,
        link.email,
        link.verified ? 1 : 0,
      );
    return linkId;
  }

  it("makes a verified linked email the confirmed one, dropping the waiting email and its link", async () => {
    profileOf(await setEmail(admin, "typed@example.com"));
    const waiting = lastToken();
    const linkId = linkOf(admin, { email: "mum@example.org", verified: true });

    expect(profileOf(await useLinked(admin, linkId))).toMatchObject({
      email: "mum@example.org",
      pendingEmail: null,
    });

    expect(await ownProfile(admin)).toMatchObject({ email: "mum@example.org", pendingEmail: null });
    expectRefusedLink(await confirm(waiting), "unknown");
    expect(lastAuditEntry(family, "member.email-changed")).toMatchObject({
      actor: { kind: "member", memberId: admin.member.id },
      targetMemberId: admin.member.id,
      details: { change: "added", via: "linked-account" },
    });
    // Using it again changes nothing, and records nothing.
    profileOf(await useLinked(admin, linkId));
    expect(auditEntries(family, "member.email-changed")).toHaveLength(1);
  });

  it("refuses a link whose email isn't verified, or that has none", async () => {
    for (const link of [
      { email: "mum@example.org", verified: false },
      { email: null, verified: false },
    ]) {
      expectProblem(
        await useLinked(admin, linkOf(admin, link)),
        409,
        problemTypes.linkedEmailUnusable,
      );
    }
    expect(await ownProfile(admin)).toMatchObject({ email: null });
  });

  it("answers not found for someone else's link and one that doesn't exist", async () => {
    const parent = await family.makeSignedInMember({ role: "parent" });
    const theirs = linkOf(parent, { email: "dad@example.org", verified: true });

    expectProblem(await useLinked(admin, theirs), 404, problemTypes.notFound);
    expectProblem(await useLinked(admin, crypto.randomUUID()), 404, problemTypes.notFound);
    expect(await ownProfile(admin)).toMatchObject({ email: null });
  });

  it("refuses an email another member confirmed", async () => {
    const parent = await family.makeSignedInMember({ role: "parent" });
    await confirmEmail(parent, "mum@example.org");

    expectProblem(
      await useLinked(admin, linkOf(admin, { email: "mum@example.org", verified: true })),
      409,
      problemTypes.emailTaken,
    );
  });

  it("needs a recent sign-in", async () => {
    const stale = await family.makeSignedInMember({ role: "parent", recent: false });

    expectProblem(
      await useLinked(stale, linkOf(stale, { email: "dad@example.org", verified: true })),
      403,
      problemTypes.recentSignInRequired,
    );
    expect(await ownProfile(stale)).toMatchObject({ email: null });
  });
});

describe("removing a member", () => {
  it("clears their waiting email and deletes their links", async () => {
    const parent = await family.makeSignedInMember({ role: "parent" });
    profileOf(await setEmail(parent, "dad@example.com"));
    const token = lastToken();
    expect(linkRows(parent.member.id)).toBe(1);

    const removed = await send("DELETE", `/api/v1/members/${parent.member.id}`, {
      cookie: admin.cookie,
    });

    expect(removed.statusCode, removed.body).toBeLessThan(300);
    expect(linkRows(parent.member.id)).toBe(0);
    expect(
      family.database.sqlite
        .prepare("SELECT email, pending_email FROM members WHERE id = ?")
        .get(parent.member.id),
    ).toEqual({ email: null, pending_email: null });
    expectRefusedLink(await confirm(token), "unknown");
  });
});

describe("the audit log of email confirmation", () => {
  it("never holds an address or a link's token", async () => {
    const parent = await family.makeSignedInMember({ role: "parent" });
    profileOf(await setEmail(admin, "secret-mum@example.com"));
    const tokens = [lastToken()];
    profileOf(await sendAgain(admin));
    tokens.push(lastToken());
    expect((await confirm(lastToken())).statusCode).toBe(204);
    profileOf(await setEmail(admin, "secret-mother@example.com"));
    tokens.push(lastToken());
    mailSender.result = { sent: false, reason: "rejected" };
    await sendAgain(admin);
    tokens.push(lastToken());
    expectProblem(await setEmail(parent, "secret-mum@example.com"), 409, problemTypes.emailTaken);
    profileOf(await setEmail(admin, null));
    mailSender.result = { sent: true };
    profileOf(await setEmail(parent, "secret-dad@example.com"));

    expect(auditEntries(family, "member.email-confirmation-requested")).toHaveLength(5);
    expect(auditEntries(family, "member.email-changed")).toHaveLength(2);
    const written = JSON.stringify(auditRows(family)).toLowerCase();
    expect(written).not.toContain("example.com");
    expect(written).not.toContain("secret");
    for (const token of tokens) expect(written).not.toContain(token.toLowerCase());
  });
});
