import { mkdir, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { problemMediaType, problemTypes, type ProblemType } from "@nothomealone/contracts";
import type { LightMyRequestResponse } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { auditEntries, auditRows } from "../test/support/audit.ts";
import {
  makeFamily,
  MEMBER_PASSWORD,
  setupSecondFactor,
  setupTokenOf,
  startSetupTotp,
  type Family,
  type SignedInTestMember,
} from "../test/support/members.ts";
import { NotAnAdmin } from "./modules/accounts/index.ts";
import { loadConfig } from "./platform/config.ts";
import type { EmailMessage, MailSender, MailSendingResult } from "./platform/email/index.ts";
import { dataPaths } from "./platform/paths.ts";
import { FilesFolderRefusedError } from "./platform/storage/files-folder.ts";
import { createServerCommands, type ServerCommands } from "./server-commands.ts";
import { FakePushSender } from "./test-support/fake-push-sender.ts";
import { apiHeaders, silentLogger } from "./test-support/test-app.ts";

const HOUR_MS = 60 * 60 * 1000;
const NEW_PASSWORD = "a brand new password for ola";

let family: Family;

beforeEach(async () => {
  family = await makeFamily();
});
afterEach(async () => {
  await family.close();
});

function post(url: string, payload: object, cookie?: string): Promise<LightMyRequestResponse> {
  return family.app.inject({
    method: "POST",
    url,
    headers: { ...apiHeaders, ...(cookie === undefined ? {} : { cookie }) },
    remoteAddress: family.nextAddress(),
    payload,
  });
}

function expectProblem(response: LightMyRequestResponse, status: number, type: ProblemType): void {
  expect(response.statusCode, response.body).toBe(status);
  expect(response.headers["content-type"]).toContain(problemMediaType);
  expect(response.json()).toMatchObject({ type, status });
}

const signIn = (username: string, password: string) =>
  post("/api/v1/session", { username, password });

function countOf(table: string, memberId: string): number {
  return (
    family.database.sqlite
      .prepare<[string], { n: number }>(`SELECT count(*) AS n FROM ${table} WHERE member_id = ?`)
      .get(memberId)?.n ?? 0
  );
}

const sessionCountOf = (memberId: string): number => countOf("sessions", memberId);

/** Sets up through an admin's link, enrolling the authenticator app it asks for. */
async function setUpAdmin(token: string, details: object): Promise<LightMyRequestResponse> {
  const enrolment = await startSetupTotp(family, token, family.nextAddress());
  return post("/api/v1/setup", {
    token,
    ...details,
    secondFactor: setupSecondFactor(enrolment, family.clock),
  });
}

async function makeAdmin(): Promise<SignedInTestMember> {
  return family.makeSignedInMember({ role: "parent", isAdmin: true, username: "ola" });
}

/** Leaves the admin signing in with a passkey alone, their authenticator app swapped for it. */
function passkeyOnly(memberId: string): void {
  const { sqlite } = family.database;
  sqlite.prepare("DELETE FROM second_factors WHERE member_id = ?").run(memberId);
  sqlite
    .prepare(
      `INSERT INTO second_factors (id, family_id, member_id, kind, name, created_at,
         credential_id, public_key, sign_count)
       VALUES (?, ?, ?, 'passkey', 'Phone', 0, 'credential', x'00', 0)`,
    )
    .run(crypto.randomUUID(), family.familyId, memberId);
  sqlite.prepare("UPDATE members SET password_hash = NULL WHERE id = ?").run(memberId);
}

/** Leaves the admin signing in with a linked SSO sign-in, their authenticator app kept. */
function ssoOnly(memberId: string): void {
  const { sqlite } = family.database;
  const providerId = crypto.randomUUID();
  const issuer = "https://id.example.org";
  sqlite
    .prepare(
      `INSERT INTO sso_providers (id, family_id, kind, name, issuer, client_id,
         client_secret_sealed, enabled, created_at, updated_at)
       VALUES (?, ?, 'oidc', 'Family ID', ?, 'client', x'00', 1, 0, 0)`,
    )
    .run(providerId, family.familyId, issuer);
  sqlite
    .prepare(
      `INSERT INTO sso_links (id, family_id, member_id, provider_id, issuer, subject, created_at)
       VALUES (?, ?, ?, ?, ?, 'subject', 0)`,
    )
    .run(crypto.randomUUID(), family.familyId, memberId, providerId, issuer);
  sqlite.prepare("UPDATE members SET password_hash = NULL WHERE id = ?").run(memberId);
}

describe("reset-admin", () => {
  it.each([
    ["an unknown username", "nobody"],
    ["a parent who isn't an admin", "dad"],
    ["a child", "kid"],
    ["a disabled admin", "gran"],
  ])("refuses %s with NotAnAdmin and changes nothing", async (_case, username) => {
    const admin = await makeAdmin();
    await family.makeSignedInMember({ role: "parent", username: "dad" });
    await family.makeSignedInMember({ role: "child", username: "kid" });
    const gran = await family.makeSignedInMember({
      role: "parent",
      isAdmin: true,
      username: "gran",
    });
    family.database.sqlite
      .prepare("UPDATE members SET disabled_at = 1 WHERE id = ?")
      .run(gran.member.id);
    const state = (): unknown[] =>
      [
        "SELECT id, password_hash FROM members",
        "SELECT * FROM setup_links",
        "SELECT id FROM sessions",
        "SELECT id FROM second_factors",
        "SELECT id FROM recovery_codes",
      ].map((query) => family.database.sqlite.prepare(query).all());
    const before = state();
    const entries = auditRows(family).length;

    await expect(family.resetAdmin(username)).rejects.toThrow(NotAnAdmin);

    expect(state()).toEqual(before);
    expect(auditRows(family)).toHaveLength(entries);
    expect(sessionCountOf(admin.member.id)).toBeGreaterThan(0);
  });

  it("tells a member who isn't an admin how they get back in from the app", async () => {
    await makeAdmin();
    await family.makeSignedInMember({ role: "parent", username: "dad" });
    await expect(family.resetAdmin("dad")).rejects.toThrow(
      "dad isn't an admin; give them a new set-up link or a one-time password on their page in the app's Members.",
    );
  });

  it("finds the admin by username in any case, spaces around it aside", async () => {
    const admin = await makeAdmin();
    await family.resetAdmin("  OLA ");
    expect(auditEntries(family, "admin.reset")).toMatchObject([
      { targetMemberId: admin.member.id },
    ]);
  });

  it("removes the admin's password, so it no longer signs them in", async () => {
    await makeAdmin();
    await family.resetAdmin("ola");
    expectProblem(await signIn("ola", MEMBER_PASSWORD), 401, problemTypes.signInFailed);
  });

  it("ends every session the admin had", async () => {
    const admin = await makeAdmin();
    const other = await family.signInWithTotp("ola", admin.secondFactor?.setupKey ?? "");
    expect(sessionCountOf(admin.member.id)).toBe(2);

    await family.resetAdmin("ola");

    expect(sessionCountOf(admin.member.id)).toBe(0);
    for (const cookie of [admin.cookie, other.cookie]) {
      const members = await family.app.inject({
        method: "GET",
        url: "/api/v1/members",
        headers: { cookie },
      });
      expectProblem(members, 401, problemTypes.signInRequired);
    }
  });

  it("leaves the other members' sessions alone", async () => {
    await makeAdmin();
    const dad = await family.makeSignedInMember({ role: "parent", username: "dad" });
    await family.resetAdmin("ola");
    expect(sessionCountOf(dad.member.id)).toBeGreaterThan(0);
  });

  it("voids the admin's older unused links", async () => {
    await makeAdmin();
    const older = setupTokenOf((await family.resetAdmin("ola")).url);
    const newer = setupTokenOf((await family.resetAdmin("ola")).url);
    expectProblem(
      await post("/api/v1/setup-links/inspect", { token: older }),
      400,
      problemTypes.setupLinkInvalid,
    );
    expect((await post("/api/v1/setup-links/inspect", { token: newer })).statusCode).toBe(200);
    expect(
      family.database.sqlite.prepare("SELECT purpose FROM setup_links WHERE used_at IS NULL").all(),
    ).toEqual([{ purpose: "admin-reset" }]);
  });

  it("removes the admin's second factors, recovery codes and sign-ins waiting for a code", async () => {
    const admin = await makeAdmin();
    await signIn("ola", MEMBER_PASSWORD);
    expect(countOf("sign_in_challenges", admin.member.id)).toBe(1);

    await family.resetAdmin("ola");

    for (const table of ["second_factors", "recovery_codes", "sign_in_challenges"]) {
      expect(countOf(table, admin.member.id), table).toBe(0);
    }
    expect(auditEntries(family, "admin.reset")[0]?.details).toMatchObject({
      reset: ["password", "second-factor"],
    });
  });

  it("names only the password when a second reset finds no second factor left", async () => {
    await makeAdmin();
    await family.resetAdmin("ola");
    await family.resetAdmin("ola");
    expect(auditEntries(family, "admin.reset")[1]?.details).toMatchObject({ reset: ["password"] });
  });

  it("records one admin.reset entry by the server command, naming the admin", async () => {
    const admin = await makeAdmin();
    await family.signInWithTotp("ola", admin.secondFactor?.setupKey ?? "");
    const sessions = sessionCountOf(admin.member.id);
    const before = auditEntries(family).length;

    await family.resetAdmin("ola");

    const after = auditEntries(family);
    expect(after).toHaveLength(before + 1);
    expect(after.at(-1)).toEqual({
      id: expect.any(String),
      type: "admin.reset",
      details: { reset: ["password", "second-factor"], sessionsEnded: sessions },
      at: family.clock.now().toISOString(),
      actor: { kind: "server-command", memberId: null },
      targetMemberId: admin.member.id,
      outcome: "succeeded",
      ip: null,
      userAgent: null,
    });
  });

  it("issues a link to the instance that expires an hour later", async () => {
    await makeAdmin();
    const link = await family.resetAdmin("ola");
    expect(link.url).toMatch(new RegExp(`^${family.origin}/setup#[A-Za-z0-9_-]{43}$`));
    expect(link.expiresAt.getTime() - family.clock.now().getTime()).toBe(HOUR_MS);
    const token = setupTokenOf(link.url);

    family.clock.advance({ ms: HOUR_MS - 1 });
    expect((await post("/api/v1/setup-links/inspect", { token })).statusCode).toBe(200);
    family.clock.advance({ ms: 1 });
    expectProblem(
      await post("/api/v1/setup-links/inspect", { token }),
      400,
      problemTypes.setupLinkInvalid,
    );
    expectProblem(
      await post("/api/v1/setup", { token, password: NEW_PASSWORD }),
      400,
      problemTypes.setupLinkInvalid,
    );
  });

  it("refuses to set the admin up again without a new authenticator app", async () => {
    await makeAdmin();
    const token = setupTokenOf((await family.resetAdmin("ola")).url);
    expectProblem(
      await post("/api/v1/setup", { token, password: NEW_PASSWORD }),
      400,
      problemTypes.validationFailed,
    );
    expect((await post("/api/v1/setup-links/inspect", { token })).statusCode).toBe(200);
  });

  it("issues a link where the admin sets a new password once, recorded as used for admin-reset", async () => {
    const admin = await makeAdmin();
    const token = setupTokenOf((await family.resetAdmin("ola")).url);

    const inspected = await post("/api/v1/setup-links/inspect", { token });
    expect(inspected.statusCode, inspected.body).toBe(200);
    expect(inspected.json()).toMatchObject({
      purpose: "admin-reset",
      username: "ola",
      role: "parent",
    });

    const setUp = await setUpAdmin(token, { password: NEW_PASSWORD });
    expect(setUp.statusCode, setUp.body).toBe(200);
    expect(setUp.json()).toMatchObject({
      signedIn: true,
      member: { id: admin.member.id, username: "ola", isAdmin: true },
      recoveryCodes: expect.any(Array),
    });
    expect(auditEntries(family, "setup-link.used").at(-1)).toMatchObject({
      details: { purpose: "admin-reset" },
      actor: { kind: "member", memberId: admin.member.id },
      targetMemberId: admin.member.id,
      outcome: "succeeded",
    });

    expect((await signIn("ola", NEW_PASSWORD)).json()).toMatchObject({
      secondFactorRequired: true,
    });
    expectProblem(await signIn("ola", MEMBER_PASSWORD), 401, problemTypes.signInFailed);
    expectProblem(
      await post("/api/v1/setup", { token, password: "yet another password here" }),
      400,
      problemTypes.setupLinkInvalid,
    );
  });

  describe("for an admin who has no password", () => {
    it.each([
      ["a passkey", passkeyOnly, 0],
      ["SSO", ssoOnly, 1],
    ])(
      "lets one who signs in with %s alone set a password that signs them in, with their new second factor",
      async (_case, signInMethodOf, ssoLinksKept) => {
        const admin = await makeAdmin();
        signInMethodOf(admin.member.id);
        expectProblem(await signIn("ola", MEMBER_PASSWORD), 401, problemTypes.signInFailed);

        const token = setupTokenOf((await family.resetAdmin("ola")).url);
        expect(auditEntries(family, "admin.reset")[0]?.details).toMatchObject({
          reset: ["password", "second-factor"],
        });
        expect(countOf("second_factors", admin.member.id)).toBe(0);
        expect((await post("/api/v1/setup-links/inspect", { token })).json()).toMatchObject({
          purpose: "admin-reset",
          username: "ola",
        });

        const enrolment = await startSetupTotp(family, token, family.nextAddress());
        const setUp = await post("/api/v1/setup", {
          token,
          password: MEMBER_PASSWORD,
          secondFactor: setupSecondFactor(enrolment, family.clock),
        });
        expect(setUp.statusCode, setUp.body).toBe(200);
        expect(setUp.json()).toMatchObject({
          signedIn: true,
          member: { id: admin.member.id, isAdmin: true },
          recoveryCodes: expect.any(Array),
        });

        const signedIn = await family.signInWithTotp("ola", enrolment.setupKey);
        const session = await family.app.inject({
          method: "GET",
          url: "/api/v1/session",
          headers: { cookie: signedIn.cookie },
        });
        expect(session.json()).toMatchObject({
          signedIn: true,
          member: { id: admin.member.id, isAdmin: true },
        });
        // A linked sign-in stays: the reset takes only the password and the second factors.
        expect(countOf("sso_links", admin.member.id)).toBe(ssoLinksKept);
      },
    );
  });
});

describe("setup-link", () => {
  it("records the link issued by the server command, for the first admin", () => {
    const link = family.issueFirstAdminSetupLink();
    expect(auditEntries(family)).toEqual([
      {
        id: expect.any(String),
        type: "setup-link.issued",
        details: {
          purpose: "first-admin",
          reason: "first-admin",
          expiresAt: link.expiresAt.toISOString(),
        },
        at: family.clock.now().toISOString(),
        actor: { kind: "server-command", memberId: null },
        targetMemberId: null,
        outcome: "succeeded",
        ip: null,
        userAgent: null,
      },
    ]);
  });

  it("sets up the first admin with the family's name and time zone, recorded as used for first-admin", async () => {
    const token = setupTokenOf(family.issueFirstAdminSetupLink().url);
    const setUp = await setUpAdmin(token, {
      username: "ola",
      displayName: "Ola",
      familyName: "  Kowalscy ",
      timeZone: "Europe/Warsaw",
      password: MEMBER_PASSWORD,
    });
    expect(setUp.statusCode, setUp.body).toBe(200);
    const { member } = setUp.json<{ member: { id: string } }>();
    expect(setUp.json()).toMatchObject({
      family: { name: "Kowalscy", timeZone: "Europe/Warsaw" },
    });
    expect(family.database.sqlite.prepare("SELECT name, time_zone FROM families").all()).toEqual([
      { name: "Kowalscy", time_zone: "Europe/Warsaw" },
    ]);
    expect(auditEntries(family, "setup-link.used")).toMatchObject([
      { details: { purpose: "first-admin" }, actor: { kind: "member", memberId: member.id } },
    ]);
  });

  it("sets up a family with no name when the first admin gives none", async () => {
    const token = setupTokenOf(family.issueFirstAdminSetupLink().url);
    const setUp = await setUpAdmin(token, {
      username: "ola",
      displayName: "Ola",
      familyName: "   ",
      timeZone: "UTC",
      password: MEMBER_PASSWORD,
    });
    expect(setUp.statusCode, setUp.body).toBe(200);
    expect(family.database.sqlite.prepare("SELECT name, time_zone FROM families").all()).toEqual([
      { name: null, time_zone: "UTC" },
    ]);
  });

  it.each([
    ["no time zone", {}],
    ["a time zone the server doesn't know", { timeZone: "Mars/Olympus_Mons" }],
    ["a name of 61 characters", { timeZone: "UTC", familyName: "x".repeat(61) }],
  ])("refuses a first admin giving %s, keeping the link usable", async (_case, extra) => {
    const token = setupTokenOf(family.issueFirstAdminSetupLink().url);
    const setUp = await setUpAdmin(token, {
      username: "ola",
      displayName: "Ola",
      password: MEMBER_PASSWORD,
      ...extra,
    });
    expect(setUp.statusCode, setUp.body).toBe(400);
    expect(family.database.sqlite.prepare("SELECT name, time_zone FROM families").all()).toEqual([
      { name: null, time_zone: null },
    ]);
    expect((await post("/api/v1/setup-links/inspect", { token })).statusCode).toBe(200);
  });
});

describe("the server commands' audit entries", () => {
  it("never hold a link's token, its URL or a password", async () => {
    const firstLink = family.issueFirstAdminSetupLink().url;
    const firstToken = setupTokenOf(firstLink);
    const setUp = await setUpAdmin(firstToken, {
      username: "ola",
      displayName: "Ola",
      timeZone: "Europe/Warsaw",
      password: MEMBER_PASSWORD,
    });
    expect(setUp.statusCode, setUp.body).toBe(200);
    const unusedResetLink = (await family.resetAdmin("ola")).url;
    const resetLink = (await family.resetAdmin("ola")).url;
    const resetToken = setupTokenOf(resetLink);
    const reset = await setUpAdmin(resetToken, { password: NEW_PASSWORD });
    expect(reset.statusCode, reset.body).toBe(200);

    const entries = auditEntries(family);
    expect(new Set(entries.map((entry) => entry.type))).toEqual(
      new Set([
        "setup-link.issued",
        "setup-link.used",
        "second-factor.added",
        "recovery-codes.generated",
        "admin.reset",
      ]),
    );
    const secrets = [
      firstLink,
      firstToken,
      unusedResetLink,
      setupTokenOf(unusedResetLink),
      resetLink,
      resetToken,
      MEMBER_PASSWORD,
      NEW_PASSWORD,
    ];
    const serialised = [JSON.stringify(entries), JSON.stringify(auditRows(family))];
    for (const text of serialised) {
      expect(text).not.toContain("/setup#");
      for (const secret of secrets) expect(text).not.toContain(secret);
    }
  });
});

interface StoredAlert {
  readonly member_id: string;
  readonly type: string;
  readonly params: string;
  readonly link: string | null;
  readonly read_at: number | null;
}

const storedAlerts = (): StoredAlert[] =>
  family.database.sqlite
    .prepare<[], StoredAlert>("SELECT member_id, type, params, link, read_at FROM notifications")
    .all();

/** Admins Ola (reset), Bea and Cyd, Dee a disabled admin, and Pat a parent. */
async function makeAdmins(): Promise<Record<"ola" | "bea" | "cyd" | "dee" | "pat", string>> {
  const ola = await family.makeSignedInMember({
    role: "parent",
    isAdmin: true,
    username: "ola",
    displayName: "Ola Nowak",
  });
  const bea = await family.makeSignedInMember({ role: "parent", isAdmin: true, username: "bea" });
  const cyd = await family.makeSignedInMember({ role: "parent", isAdmin: true, username: "cyd" });
  const dee = await family.makeSignedInMember({ role: "parent", isAdmin: true, username: "dee" });
  const pat = await family.makeSignedInMember({ role: "parent", username: "pat" });
  family.database.sqlite
    .prepare("UPDATE members SET disabled_at = 1 WHERE id = ?")
    .run(dee.member.id);
  return {
    ola: ola.member.id,
    bea: bea.member.id,
    cyd: cyd.member.id,
    dee: dee.member.id,
    pat: pat.member.id,
  };
}

describe("reset-admin's alert", () => {
  it("stores an unread alert for every other enabled admin, naming the reset admin", async () => {
    const ids = await makeAdmins();

    await family.resetAdmin("ola");

    const alerts = storedAlerts();
    expect(alerts.map((alert) => alert.member_id).toSorted()).toEqual(
      [ids.bea, ids.cyd].toSorted(),
    );
    for (const alert of alerts) {
      expect(alert).toMatchObject({
        type: "admin-reset",
        link: "/settings/audit-log",
        read_at: null,
      });
      expect(JSON.parse(alert.params)).toEqual({ adminName: "Ola Nowak" });
    }
  });

  it("skips an admin who switched the alert's in-app list off, while another still gets it", async () => {
    const ids = await makeAdmins();
    // As the running server's settings page stores it, in the database the command reads.
    family.database.sqlite
      .prepare(
        "INSERT INTO notification_type_settings (family_id, member_id, type, in_app, push, changed_at) VALUES (?, ?, 'admin-reset', 0, 1, 0)",
      )
      .run(family.familyId, ids.bea);

    await family.resetAdmin("ola");

    expect(storedAlerts().map((alert) => alert.member_id)).toEqual([ids.cyd]);
  });

  it("never stops the reset when the alert can't be delivered", async () => {
    await makeAdmins();
    family.database.sqlite.exec(
      "CREATE TRIGGER refuse_notifications BEFORE INSERT ON notifications BEGIN SELECT RAISE(ABORT, 'disk full'); END",
    );

    const link = await family.resetAdmin("ola");

    expect(link.url).toMatch(new RegExp(`^${family.origin}/setup#`));
    expect(auditEntries(family, "admin.reset")).toHaveLength(1);
    expect(storedAlerts()).toEqual([]);
  });
});

/** Holds every email until the test lets it go, recording those let go. */
class HeldMailSender implements MailSender {
  readonly sent: EmailMessage[] = [];
  readonly #held: (() => void)[] = [];
  #waiting: (() => void) | undefined;

  isSet(): boolean {
    return true;
  }

  send(message: EmailMessage): Promise<MailSendingResult> {
    const { promise, resolve } = Promise.withResolvers<MailSendingResult>();
    this.#held.push(() => {
      this.sent.push(message);
      resolve({ sent: true });
    });
    this.#waiting?.();
    return promise;
  }

  /** Settles once an email is held. */
  async held(): Promise<void> {
    if (this.#held.length > 0) return;
    const { promise, resolve } = Promise.withResolvers<undefined>();
    this.#waiting = () => {
      resolve(undefined);
    };
    await promise;
  }

  release(): void {
    for (const send of this.#held.splice(0)) send();
  }
}

function confirmEmail(memberId: string, email: string): void {
  family.database.sqlite.prepare("UPDATE members SET email = ? WHERE id = ?").run(email, memberId);
}

function switchEmailOn(memberId: string): void {
  // As the running server's settings page stores it, in the database the command reads.
  family.database.sqlite
    .prepare(
      "INSERT INTO notification_type_settings (family_id, member_id, type, in_app, push, email, changed_at) VALUES (?, ?, 'admin-reset', 1, 1, 1, 0)",
    )
    .run(family.familyId, memberId);
}

describe("reset-admin's alert by email", () => {
  let mailSender: HeldMailSender;

  beforeEach(async () => {
    await family.close();
    mailSender = new HeldMailSender();
    family = await makeFamily({ mailSender, config: loadConfig({ DEFAULT_LANGUAGE: "en" }) });
  });

  it("emails the alert to an admin who switched email on, settling only once it is sent", async () => {
    const ids = await makeAdmins();
    confirmEmail(ids.bea, "bea@example.com");
    confirmEmail(ids.cyd, "cyd@example.com");
    switchEmailOn(ids.bea);

    let settled = false;
    const reset = family.resetAdmin("ola").then((link) => {
      settled = true;
      return link;
    });
    await mailSender.held();
    await new Promise((resolve) => setImmediate(resolve));
    expect(settled).toBe(false);

    mailSender.release();
    const link = await reset;

    expect(link.url).toMatch(new RegExp(`^${family.origin}/setup#`));
    expect(mailSender.sent.map((email) => email.to)).toEqual(["bea@example.com"]);
    const [email] = mailSender.sent;
    expect(email?.subject).toBe("An admin was reset");
    expect(email?.text).toContain("Ola Nowak's password and second factor were reset");
    expect(email?.text).toContain(`${family.origin}/settings/audit-log`);
  });

  it("emails nobody when no admin switched email on", async () => {
    const ids = await makeAdmins();
    confirmEmail(ids.bea, "bea@example.com");

    await family.resetAdmin("ola");

    expect(mailSender.sent).toEqual([]);
  });
});

const filesFolderStateFile = (): string => dataPaths(family.dataDir).filesFolderState;

describe("the files folder commands", () => {
  let elsewhere: string;
  let commands: ServerCommands;

  beforeEach(async () => {
    elsewhere = await mkdtemp(join(tmpdir(), "nothomealone-files-folder-"));
    // Their own commands on the family's data, as the `files-folder` command opens them.
    commands = createServerCommands({
      database: family.database,
      familyId: family.familyId,
      clock: family.clock,
      origin: family.origin,
      files: family.files,
      dataFolder: family.dataDir,
      paths: dataPaths(family.dataDir),
      installMethod: "container",
      release: "0.0.0-test",
      freeSpace: { availableBytes: () => Promise.resolve(1024 ** 4) },
      secretKey: Buffer.alloc(32, 1),
      defaultLanguage: loadConfig({}).defaultLanguage,
      pushSender: new FakePushSender(),
      logger: silentLogger,
    });
  });
  afterEach(async () => {
    await rm(elsewhere, { recursive: true, force: true });
  });

  it("answers the data folder, with nothing pending, before any choice", async () => {
    await expect(commands.currentFilesFolder()).resolves.toMatchObject({
      inUse: family.dataDir,
      isDataFolder: true,
      wanted: null,
      installMethod: "container",
    });
  });

  it("keeps a chosen folder in the server's state file for its next start", async () => {
    const chosen = join(elsewhere, "files");
    await mkdir(chosen);

    await expect(commands.chooseFilesFolder(chosen)).resolves.toMatchObject({
      inUse: family.dataDir,
      wanted: chosen,
      accessNeeded: false,
    });
    const state: unknown = JSON.parse(await readFile(filesFolderStateFile(), "utf8"));
    expect(state).toEqual({
      inUse: null,
      wanted: { folder: chosen, device: (await stat(chosen)).dev },
      leftover: null,
    });
    await expect(commands.currentFilesFolder()).resolves.toMatchObject({ wanted: chosen });
  });

  it("cancels the pending move with the data folder", async () => {
    await commands.chooseFilesFolder(elsewhere);

    await expect(commands.useDataFolderForFiles()).resolves.toMatchObject({
      inUse: family.dataDir,
      wanted: null,
    });
  });

  it("refuses a folder inside the data folder, keeping nothing", async () => {
    const inside = join(family.dataDir, "elsewhere");
    await mkdir(inside);

    const refused = commands.chooseFilesFolder(inside);

    await expect(refused).rejects.toThrow(FilesFolderRefusedError);
    await expect(refused).rejects.toMatchObject({ reasons: ["inside-data-folder"] });
    await expect(commands.currentFilesFolder()).resolves.toMatchObject({ wanted: null });
  });

  it("refuses a folder inside the backup target, as the server reads it", async () => {
    const target = join(elsewhere, "backup");
    await mkdir(join(target, "files"), { recursive: true });
    family.database.sqlite
      .prepare("INSERT INTO backup_target (id, folder, device, changed_at) VALUES (1, ?, ?, 0)")
      .run(target, (await stat(target)).dev);

    await expect(commands.chooseFilesFolder(join(target, "files"))).rejects.toMatchObject({
      reasons: ["inside-backup-target"],
    });
  });
});
