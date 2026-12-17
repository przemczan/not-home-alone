import { randomBytes } from "node:crypto";
import type { MailServerChange } from "@nothomealone/contracts";
import { describe, expect, it } from "vitest";
import { FakeClock } from "../../test-support/fake-clock.ts";
import { migratedDatabase } from "../../test-support/test-app.ts";
import type { Database } from "../database/open.ts";
import { ensureInstanceFamily } from "../family.ts";
import { SealedBox } from "../sealed-box.ts";
import { EmailSettings } from "./email-settings.ts";

const PASSWORD = "s3cret smtp password";

const change: MailServerChange = {
  host: "smtp.example.com",
  port: 587,
  security: "starttls",
  username: "family@example.com",
  password: PASSWORD,
  senderAddress: "family@example.com",
  senderName: "The Smiths",
};

interface Fixture {
  readonly database: Database;
  readonly familyId: string;
  readonly secretKey: Uint8Array;
  readonly settings: EmailSettings;
  /** Settings on the same database, under the given secret key. */
  readonly open: (secretKey?: Uint8Array) => EmailSettings;
}

function emailSettings(): Fixture {
  const database = migratedDatabase();
  const familyId = ensureInstanceFamily(database.db);
  const clock = new FakeClock();
  const secretKey = randomBytes(32);
  const open = (key: Uint8Array = secretKey): EmailSettings =>
    new EmailSettings({ db: database.db, familyId, clock, secretKey: key });
  return { database, familyId, secretKey, settings: open(), open };
}

function sealedPasswordOf(database: Database): Buffer | null | undefined {
  return database.sqlite
    .prepare<[], { sealed_password: Buffer | null }>("SELECT sealed_password FROM email_settings")
    .get()?.sealed_password;
}

describe("EmailSettings", () => {
  it("has no mail server until one is saved", () => {
    const { settings } = emailSettings();

    expect(settings.current()).toBeNull();
    expect(settings.isSet()).toBe(false);
    expect(settings.connection()).toBeNull();
  });

  it("saves a mail server, answering whether a password is set, never the password", () => {
    const { settings, open } = emailSettings();

    const saved = settings.change(change, "admin-1");

    const expected = {
      host: "smtp.example.com",
      port: 587,
      security: "starttls",
      username: "family@example.com",
      passwordSet: true,
      senderAddress: "family@example.com",
      senderName: "The Smiths",
    };
    expect(saved).toEqual(expected);
    expect(open().current()).toEqual(expected);
    expect(open().isSet()).toBe(true);
  });

  it("stores the password sealed to the family, and opens it for the connection", () => {
    const { settings, database, familyId, secretKey } = emailSettings();

    settings.change(change, "admin-1");

    const sealed = sealedPasswordOf(database);
    if (sealed === null || sealed === undefined) throw new Error("No password was stored");
    expect(sealed.includes(Buffer.from(PASSWORD))).toBe(false);
    expect(new SealedBox(secretKey, "smtp-password").open(sealed, familyId)?.toString()).toBe(
      PASSWORD,
    );
    expect(settings.connection()).toEqual({
      host: "smtp.example.com",
      port: 587,
      security: "starttls",
      username: "family@example.com",
      password: PASSWORD,
      senderAddress: "family@example.com",
      senderName: "The Smiths",
    });
  });

  it("keeps the saved password when a change leaves it out", () => {
    const { settings } = emailSettings();
    settings.change(change, "admin-1");

    const { password: _left, ...withoutPassword } = change;
    const saved = settings.change({ ...withoutPassword, port: 465, security: "tls" }, "admin-1");

    expect(saved).toMatchObject({ port: 465, security: "tls", passwordSet: true });
    expect(settings.connection()?.password).toBe(PASSWORD);
  });

  it("clears the password with null", () => {
    const { settings, database } = emailSettings();
    settings.change(change, "admin-1");

    const saved = settings.change({ ...change, password: null }, "admin-1");

    expect(saved?.passwordSet).toBe(false);
    expect(settings.connection()?.password).toBeNull();
    expect(sealedPasswordOf(database)).toBeNull();
  });

  it("turns email off with null, forgetting the mail server and its password", () => {
    const { settings, database } = emailSettings();
    settings.change(change, "admin-1");

    expect(settings.change(null, "admin-1")).toBeNull();

    expect(settings.current()).toBeNull();
    expect(settings.isSet()).toBe(false);
    expect(settings.connection()).toBeNull();
    expect(sealedPasswordOf(database)).toBeUndefined();
  });

  it("answers no password when the saved one was sealed under another secret key", () => {
    const { settings, open } = emailSettings();
    settings.change(change, "admin-1");

    const other = open(randomBytes(32));

    expect(other.current()?.passwordSet).toBe(true);
    expect(other.connection()).toMatchObject({ host: "smtp.example.com", password: null });
  });
});
