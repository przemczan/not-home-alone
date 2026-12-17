import { problemMediaType, problemTypes, type ProblemType } from "@nothomealone/contracts";
import type { LightMyRequestResponse as InjectResponse } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { auditEntries, auditRows, TEST_USER_AGENT } from "../../../test/support/audit.ts";
import { makeFamily, type Family } from "../../../test/support/members.ts";
import { apiHeaders } from "../../test-support/test-app.ts";
import { loadConfig, type Config } from "../config.ts";
import type { EmailMessage, MailSender, MailSendingResult } from "./mail-sender.ts";

const url = "/api/v1/settings/email";
const testUrl = `${url}/test`;

const PASSWORD = "s3cret smtp password";
const NEW_PASSWORD = "an0ther smtp password";

/** Records every email instead of sending it, and answers what the test sets. */
class FakeMailSender implements MailSender {
  readonly sent: EmailMessage[] = [];
  result: MailSendingResult = { sent: true };

  isSet(): boolean {
    return true;
  }

  send(message: EmailMessage): Promise<MailSendingResult> {
    this.sent.push(message);
    return Promise.resolve(this.result);
  }
}

interface Fixture {
  readonly family: Family;
  readonly mailSender: FakeMailSender;
}

const families: Family[] = [];

afterEach(async () => {
  await Promise.all(families.splice(0).map(async (family) => family.close()));
});

/** An instance whose default language is English, so a member's Polish shows apart from it. */
const englishInstance = loadConfig({ DEFAULT_LANGUAGE: "en" });

async function fixture(config?: Config): Promise<Fixture> {
  const mailSender = new FakeMailSender();
  const family = await makeFamily({ mailSender, ...(config === undefined ? {} : { config }) });
  families.push(family);
  return { family, mailSender };
}

function expectProblem(response: InjectResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json<{ type: string }>().type).toBe(type);
}

async function getSettings(family: Family, cookie: string): Promise<InjectResponse> {
  return family.app.inject({ method: "GET", url, headers: { ...apiHeaders, cookie } });
}

async function putSettings(
  family: Family,
  payload: Record<string, unknown>,
  cookie: string,
): Promise<InjectResponse> {
  return family.app.inject({
    method: "PUT",
    url,
    headers: { ...apiHeaders, cookie, "user-agent": TEST_USER_AGENT },
    remoteAddress: "203.0.113.60",
    payload,
  });
}

async function sendTest(family: Family, cookie: string, to = "admin@example.org") {
  return family.app.inject({
    method: "POST",
    url: testUrl,
    headers: { ...apiHeaders, cookie },
    payload: { to },
  });
}

const mailServer = {
  host: "smtp.example.com",
  port: 587,
  security: "starttls",
  username: "family@example.com",
  password: PASSWORD,
  senderAddress: "family@example.com",
  senderName: "The Smiths",
};

const { password: _password, ...savedValues } = mailServer;
const savedMailServer = { ...savedValues, passwordSet: true };

const noValues = {
  host: null,
  port: null,
  security: null,
  username: null,
  passwordSet: false,
  senderAddress: null,
  senderName: null,
};

describe("GET /api/v1/settings/email", () => {
  it("answers an admin no mail server, then the saved one without its password", async () => {
    const { family } = await fixture();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    const before = await getSettings(family, admin.cookie);
    expect(before.statusCode, before.body).toBe(200);
    expect(before.json()).toEqual({ mailServer: null });

    const saved = await putSettings(family, { mailServer }, admin.cookie);
    expect(saved.statusCode, saved.body).toBe(200);
    expect(saved.json()).toEqual({ mailServer: savedMailServer });

    const after = await getSettings(family, admin.cookie);
    expect(after.statusCode, after.body).toBe(200);
    expect(after.json()).toEqual({ mailServer: savedMailServer });
    for (const response of [saved, after]) {
      expect(response.body).not.toContain(PASSWORD);
      expect(response.body).not.toContain('"password"');
    }
  });
});

describe("who may read and change the email settings", () => {
  it.each([
    ["a parent who isn't an admin", "parent"],
    ["a child", "child"],
  ] as const)("refuses %s on every route", async (_case, role) => {
    const { family, mailSender } = await fixture();
    const member = await family.makeSignedInMember({ role });

    expectProblem(await getSettings(family, member.cookie), 403, problemTypes.forbidden);
    expectProblem(
      await putSettings(family, { mailServer }, member.cookie),
      403,
      problemTypes.forbidden,
    );
    expectProblem(await sendTest(family, member.cookie), 403, problemTypes.forbidden);
    expect(mailSender.sent).toEqual([]);
  });

  it("refuses a change from an admin without a recent sign-in", async () => {
    const { family } = await fixture();
    const admin = await family.makeSignedInMember({
      role: "parent",
      isAdmin: true,
      recent: false,
    });

    expectProblem(
      await putSettings(family, { mailServer }, admin.cookie),
      403,
      problemTypes.recentSignInRequired,
    );
  });
});

describe("PUT /api/v1/settings/email", () => {
  it("records a change in the audit log, saying a password is set, never the password", async () => {
    const { family } = await fixture();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    const response = await putSettings(family, { mailServer }, admin.cookie);

    expect(response.statusCode, response.body).toBe(200);
    expect(auditEntries(family, "settings.changed")).toEqual([
      {
        id: expect.any(String),
        type: "settings.changed",
        details: {
          setting: "email",
          before: noValues,
          after: { ...savedValues, passwordSet: true },
          passwordChanged: true,
        },
        at: family.clock.now().toISOString(),
        actor: { kind: "member", memberId: admin.member.id },
        targetMemberId: null,
        outcome: "succeeded",
        ip: "203.0.113.60",
        userAgent: TEST_USER_AGENT,
      },
    ]);
    expect(JSON.stringify(auditRows(family))).not.toContain(PASSWORD);
  });

  it("records nothing when the same values are saved again, or the password left out", async () => {
    const { family } = await fixture();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    await putSettings(family, { mailServer }, admin.cookie);
    await putSettings(family, { mailServer: savedValues }, admin.cookie);
    await putSettings(family, { mailServer: { ...savedValues, port: 0 } }, admin.cookie);

    expect(auditEntries(family, "settings.changed")).toHaveLength(1);
  });

  it("records a new password, even with every other value the same", async () => {
    const { family } = await fixture();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    await putSettings(family, { mailServer }, admin.cookie);
    const response = await putSettings(
      family,
      { mailServer: { ...mailServer, password: NEW_PASSWORD } },
      admin.cookie,
    );

    expect(response.statusCode, response.body).toBe(200);
    const entries = auditEntries(family, "settings.changed");
    expect(entries).toHaveLength(2);
    expect(entries[1]?.details).toEqual({
      setting: "email",
      before: savedMailServer,
      after: savedMailServer,
      passwordChanged: true,
    });
    const stored = JSON.stringify(auditRows(family));
    expect(stored).not.toContain(PASSWORD);
    expect(stored).not.toContain(NEW_PASSWORD);
  });

  it("records a cleared password as no longer set", async () => {
    const { family } = await fixture();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    await putSettings(family, { mailServer }, admin.cookie);
    const response = await putSettings(
      family,
      { mailServer: { ...mailServer, password: null } },
      admin.cookie,
    );

    expect(response.json()).toEqual({ mailServer: { ...savedMailServer, passwordSet: false } });
    expect(auditEntries(family, "settings.changed")[1]?.details).toEqual({
      setting: "email",
      before: savedMailServer,
      after: { ...savedMailServer, passwordSet: false },
      passwordChanged: false,
    });
  });

  it("turns email off with null, recording every value as gone", async () => {
    const { family } = await fixture();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    await putSettings(family, { mailServer }, admin.cookie);

    const response = await putSettings(family, { mailServer: null }, admin.cookie);

    expect(response.statusCode, response.body).toBe(200);
    expect(response.json()).toEqual({ mailServer: null });
    expect((await getSettings(family, admin.cookie)).json()).toEqual({ mailServer: null });
    expect(auditEntries(family, "settings.changed")[1]?.details).toEqual({
      setting: "email",
      before: savedMailServer,
      after: noValues,
      passwordChanged: false,
    });
  });
});

describe("POST /api/v1/settings/email/test", () => {
  it("sends a test email to the address, in the admin's language", async () => {
    const { family, mailSender } = await fixture(englishInstance);
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    const changed = await family.app.inject({
      method: "PATCH",
      url: "/api/v1/account/profile",
      headers: { ...apiHeaders, cookie: admin.cookie },
      payload: { language: "pl" },
    });
    expect(changed.statusCode, changed.body).toBe(200);

    const response = await sendTest(family, admin.cookie, "someone@example.org");

    expect(response.statusCode, response.body).toBe(204);
    expect(mailSender.sent).toHaveLength(1);
    expect(mailSender.sent[0]).toMatchObject({
      to: "someone@example.org",
      subject: "Testowy e-mail z NotHomeAlone",
    });
    expect(mailSender.sent[0]?.text).toContain("Administrator wysłał go z Ustawień › E-mail.");
  });

  it("sends it in the instance's language to an admin who chose none", async () => {
    const { family, mailSender } = await fixture(englishInstance);
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    expect((await sendTest(family, admin.cookie)).statusCode).toBe(204);
    expect(mailSender.sent[0]?.subject).toBe("Test email from NotHomeAlone");
  });

  it("answers email-not-set while no mail server is set", async () => {
    const { family, mailSender } = await fixture();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
    mailSender.result = { sent: false, reason: "not-set" };

    expectProblem(await sendTest(family, admin.cookie), 409, problemTypes.emailNotSet);
  });

  it.each(["connection-failed", "authentication-failed", "rejected"] as const)(
    "answers email-sending-failed with the reason %s",
    async (reason) => {
      const { family, mailSender } = await fixture();
      const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });
      mailSender.result = { sent: false, reason };

      const response = await sendTest(family, admin.cookie);

      expectProblem(response, 502, problemTypes.emailSendingFailed);
      expect(response.json()).toMatchObject({ reasons: [reason] });
    },
  );

  it("refuses an address that isn't an email address", async () => {
    const { family, mailSender } = await fixture();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    expectProblem(
      await sendTest(family, admin.cookie, "not an address"),
      400,
      problemTypes.validationFailed,
    );
    expect(mailSender.sent).toEqual([]);
  });

  it("sends at most 5 test emails a minute", async () => {
    const { family, mailSender } = await fixture();
    const admin = await family.makeSignedInMember({ role: "parent", isAdmin: true });

    for (let count = 0; count < 5; count += 1) {
      expect((await sendTest(family, admin.cookie)).statusCode).toBe(204);
    }
    expectProblem(await sendTest(family, admin.cookie), 429, problemTypes.rateLimited);
    expect(mailSender.sent).toHaveLength(5);

    family.clock.advance({ minutes: 1 });
    expect((await sendTest(family, admin.cookie)).statusCode).toBe(204);
  });
});
