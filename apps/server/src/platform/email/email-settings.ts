import type { MailServer, MailServerChange, MailServerSecurity } from "@nothomealone/contracts";
import { eq } from "drizzle-orm";
import type { Clock } from "../clock.ts";
import type { Db } from "../database/open.ts";
import { emailSettings } from "../database/schema.ts";
import { SealedBox } from "../sealed-box.ts";

/** The mail server as the sender needs it: the password opened, never answered by a route. */
export interface MailServerConnection {
  readonly host: string;
  readonly port: number;
  readonly security: MailServerSecurity;
  readonly username: string | null;
  /** Null when none is saved, or the saved one no longer opens under this secret key. */
  readonly password: string | null;
  readonly senderAddress: string;
  readonly senderName: string | null;
}

export interface EmailSettingsDependencies {
  readonly db: Db;
  /** The instance's family, whose settings these are and whose id the password is sealed to. */
  readonly familyId: string;
  readonly clock: Clock;
  /** The instance's secret key, which seals the password (docs/installation/decisions/0008). */
  readonly secretKey: Uint8Array;
}

/**
 * The family's mail server (docs/installation/decisions/0024-smtp-settings.md), read from the
 * database on every call so a change applies to the next email with no restart. No saved row means
 * email is off. The password is stored only sealed, and only {@link connection} opens it.
 */
export class EmailSettings {
  readonly #db: Db;
  readonly #familyId: string;
  readonly #clock: Clock;
  readonly #passwords: SealedBox;

  constructor(dependencies: EmailSettingsDependencies) {
    this.#db = dependencies.db;
    this.#familyId = dependencies.familyId;
    this.#clock = dependencies.clock;
    this.#passwords = new SealedBox(dependencies.secretKey, "smtp-password");
  }

  /** The mail server as admins see it, or null while email is off. */
  current(): MailServer | null {
    const row = this.#row();
    if (row === undefined) return null;
    const { sealedPassword, ...values } = row;
    return { ...values, passwordSet: sealedPassword !== null };
  }

  /** Whether a mail server is set, so email can be sent. */
  isSet(): boolean {
    return this.#row() !== undefined;
  }

  /** The mail server with its password opened, for sending; null while email is off. */
  connection(): MailServerConnection | null {
    const row = this.#row();
    if (row === undefined) return null;
    const { sealedPassword, ...values } = row;
    const opened =
      sealedPassword === null ? null : this.#passwords.open(sealedPassword, this.#familyId);
    return { ...values, password: opened === null ? null : opened.toString("utf8") };
  }

  /**
   * Sets the mail server, or turns email off with null, forgetting the password. A password left
   * out keeps the saved one; null clears it. Answers the mail server as it is now.
   */
  change(change: MailServerChange | null, byMemberId: string): MailServer | null {
    if (change === null) {
      this.#db.delete(emailSettings).where(eq(emailSettings.familyId, this.#familyId)).run();
      return null;
    }
    const { password, ...values } = change;
    const sealedPassword =
      password === undefined
        ? (this.#row()?.sealedPassword ?? null)
        : password === null
          ? null
          : this.#passwords.seal(Buffer.from(password, "utf8"), this.#familyId);
    const saved = {
      ...values,
      sealedPassword,
      changedAt: this.#clock.now(),
      changedByMemberId: byMemberId,
    };
    this.#db
      .insert(emailSettings)
      .values({ familyId: this.#familyId, ...saved })
      .onConflictDoUpdate({ target: emailSettings.familyId, set: saved })
      .run();
    return this.current();
  }

  #row() {
    return this.#db
      .select({
        host: emailSettings.host,
        port: emailSettings.port,
        security: emailSettings.security,
        username: emailSettings.username,
        sealedPassword: emailSettings.sealedPassword,
        senderAddress: emailSettings.senderAddress,
        senderName: emailSettings.senderName,
      })
      .from(emailSettings)
      .where(eq(emailSettings.familyId, this.#familyId))
      .get();
  }
}
