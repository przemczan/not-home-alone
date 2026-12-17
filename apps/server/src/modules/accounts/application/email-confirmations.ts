import { randomUUID } from "node:crypto";
import { RateLimiter } from "../../../platform/http/rate-limit.ts";
import {
  EMAIL_CONFIRMATION_LIFETIME_MS,
  emailConfirmationPath,
  type EmailConfirmation,
} from "../domain/email-confirmation.ts";
import { EmailSendingFailed } from "../domain/errors.ts";
import type { Member } from "../domain/member.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { ConfirmationMailer } from "../ports/confirmation-mailer.ts";
import type { EmailDelivery } from "../ports/email-delivery.ts";
import type { EmailConfirmationRepository } from "../ports/email-confirmation-repository.ts";
import type { TokenGenerator } from "../ports/token-generator.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";

const HOUR_MS = 60 * 60 * 1000;

/**
 * docs/accounts-and-access/decisions/0027-confirmed-email.md: at most 5 confirmation links an hour
 * per member, whether from typing an email or from "Send again".
 */
export const CONFIRMATION_LINKS_PER_MEMBER = { limit: 5, windowMs: HOUR_MS } as const;

/** The pending email as the member sees it, with when its open link stops working. */
export interface PendingEmailStatus {
  readonly address: string;
  /** Null when no link sent to it is open, as for an email typed while email was off. */
  readonly linkExpiresAt: Date | null;
}

/** A link issued in a transaction, to send once it commits. */
export interface IssuedConfirmation {
  readonly token: string;
  readonly confirmation: EmailConfirmation;
}

/**
 * The confirmation links of members' pending emails
 * (docs/accounts-and-access/decisions/0027-confirmed-email.md): one open link per member, the newest,
 * sent after the change that asked for it commits, at most {@link CONFIRMATION_LINKS_PER_MEMBER}.
 */
export class EmailConfirmations {
  readonly #confirmations: EmailConfirmationRepository;
  readonly #mailer: ConfirmationMailer;
  readonly #tokens: TokenGenerator;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #audit: AuditRecorder;
  readonly #linksPerMember: RateLimiter;

  constructor(dependencies: {
    readonly confirmations: EmailConfirmationRepository;
    readonly mailer: ConfirmationMailer;
    readonly tokens: TokenGenerator;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
    readonly audit: AuditRecorder;
  }) {
    this.#confirmations = dependencies.confirmations;
    this.#mailer = dependencies.mailer;
    this.#tokens = dependencies.tokens;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#audit = dependencies.audit;
    this.#linksPerMember = new RateLimiter([CONFIRMATION_LINKS_PER_MEMBER], dependencies.clock);
  }

  /** Whether a mail server is set, so a link can be sent at all. */
  isAvailable(): boolean {
    return this.#mailer.isSet();
  }

  /** The member's pending email with its open link's expiry; null when none waits. */
  pendingEmailOf(member: Member): PendingEmailStatus | null {
    if (member.pendingEmail === null) return null;
    const latest = this.#confirmations.findLatestUnused(member.familyId, member.id);
    const open =
      latest !== undefined &&
      latest.email === member.pendingEmail &&
      this.#clock.now().getTime() < latest.expiresAt.getTime();
    return { address: member.pendingEmail, linkExpiresAt: open ? latest.expiresAt : null };
  }

  /** Throws a 429 `rate-limited` when the member has had their links for the hour. */
  assertMaySend(memberId: string): void {
    this.#linksPerMember.assertAllowed(
      memberId,
      "Too many confirmation links for this account. Try again later.",
    );
  }

  /**
   * Voids the member's older links and issues one for `email`; run it in the transaction that set
   * the pending email, then {@link send} once it commits.
   */
  issue(member: Member, email: string): IssuedConfirmation {
    const token = this.#tokens.newToken();
    const now = this.#clock.now();
    const confirmation: EmailConfirmation = {
      id: randomUUID(),
      familyId: member.familyId,
      memberId: member.id,
      email,
      tokenHash: this.#tokens.hashOf(token),
      createdAt: now,
      expiresAt: new Date(now.getTime() + EMAIL_CONFIRMATION_LIFETIME_MS),
      usedAt: null,
    };
    this.#confirmations.removeForMember(member.familyId, member.id);
    this.#confirmations.add(confirmation);
    return { token, confirmation };
  }

  /**
   * Sends an issued link and audits the request, never with the address or the link. Throws
   * `EmailSendingFailed` when the mail server didn't take it; the pending email stays.
   */
  async send(
    member: Member,
    issued: IssuedConfirmation,
    actorId: string,
    origin: AuditOrigin,
  ): Promise<void> {
    this.#linksPerMember.record(member.id);
    const delivery = await this.#mailer.sendConfirmationLink({
      to: issued.confirmation.email,
      language: member.language,
      timeZone: member.timeZone,
      confirmPath: emailConfirmationPath(issued.token),
      expiresAt: issued.confirmation.expiresAt,
    });
    this.recordRequest(member, actorId, delivery.status, origin);
    if (delivery.status === "failed") throw new EmailSendingFailed(delivery.reason);
  }

  /**
   * Audits a typed email or a request for a link, and whether a link went out: a link the mail
   * server didn't take is a failed request, an email typed while email is off a request kept for
   * later.
   */
  recordRequest(
    member: Pick<Member, "id">,
    actorId: string,
    delivery: EmailDelivery["status"],
    origin: AuditOrigin,
  ): void {
    this.#transactions.run(() =>
      this.#audit.record({
        type: "member.email-confirmation-requested",
        details: { sent: delivery === "sent" },
        actor: { kind: "member", memberId: actorId },
        targetMemberId: member.id,
        outcome: delivery === "failed" ? "failed" : "succeeded",
        origin,
      }),
    );
  }

  /** Deletes every link of the member's, as when their email is confirmed or removed. */
  removeForMember(member: Pick<Member, "familyId" | "id">): void {
    this.#confirmations.removeForMember(member.familyId, member.id);
  }
}

/** Sweeps the confirmation links used or expired; the server runs it every hour. */
export class RemoveEndedEmailConfirmations {
  readonly #confirmations: EmailConfirmationRepository;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly confirmations: EmailConfirmationRepository;
    readonly clock: Clock;
  }) {
    this.#confirmations = dependencies.confirmations;
    this.#clock = dependencies.clock;
  }

  /** Answers how many links it removed. */
  execute(familyId: string): number {
    return this.#confirmations.removeEnded(familyId, this.#clock.now());
  }
}
