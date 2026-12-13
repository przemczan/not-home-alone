import { randomUUID } from "node:crypto";
import { newRecoveryCodes } from "../domain/recovery-code.ts";
import type { SecondFactor } from "../domain/sign-in-methods.ts";
import type { AccountsAuditEvent, AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { RecoveryCodeHasher, SecretSealer } from "../ports/second-factor-crypto.ts";
import type {
  RecoveryCodeRepository,
  SecondFactorRepository,
  SignInChallengeRepository,
} from "../ports/second-factor-repository.ts";
import type { SecondFactorResetter } from "../ports/second-factor-resetter.ts";

/** The member whose second factors change; they act on their own. */
export interface SecondFactorOwner {
  readonly familyId: string;
  readonly memberId: string;
}

export interface NewTotp {
  readonly secret: Uint8Array;
  readonly name: string;
  /** The step its first code was for, so that code can't sign in afterwards. */
  readonly firstStep: number;
  readonly now: Date;
  readonly origin: AuditOrigin;
}

export interface AddedTotp {
  readonly secondFactor: SecondFactor;
  /** The member's 10 new recovery codes with their first second factor; null otherwise. */
  readonly recoveryCodes: string[] | null;
}

/**
 * The context a stored TOTP secret is sealed for: its own row and member, so a secret copied to
 * another row or member doesn't open.
 */
export function totpSecretContext(factor: Pick<SecondFactor, "id" | "memberId">): string {
  return `member:${factor.memberId}/second-factor:${factor.id}`;
}

/**
 * Writes a member's second factors and recovery codes, as enrolment, set-up and `reset-admin` do
 * (docs/accounts-and-access/decisions/0003-second-factor-and-passkeys.md). Codes are stored only as
 * their HMACs and answered once. Every method runs in its caller's transaction.
 */
export class SecondFactorKeeper implements SecondFactorResetter {
  readonly #factors: SecondFactorRepository;
  readonly #codes: RecoveryCodeRepository;
  readonly #challenges: SignInChallengeRepository;
  readonly #totpSecrets: SecretSealer;
  readonly #codeHasher: RecoveryCodeHasher;
  readonly #audit: AuditRecorder;

  constructor(dependencies: {
    readonly factors: SecondFactorRepository;
    readonly codes: RecoveryCodeRepository;
    readonly challenges: SignInChallengeRepository;
    /** The secret key's `totp-secret` sealer. */
    readonly totpSecrets: SecretSealer;
    readonly codeHasher: RecoveryCodeHasher;
    readonly audit: AuditRecorder;
  }) {
    this.#factors = dependencies.factors;
    this.#codes = dependencies.codes;
    this.#challenges = dependencies.challenges;
    this.#totpSecrets = dependencies.totpSecrets;
    this.#codeHasher = dependencies.codeHasher;
    this.#audit = dependencies.audit;
  }

  /** Adds an authenticator app; the member's first second factor brings their recovery codes. */
  addTotp(owner: SecondFactorOwner, totp: NewTotp): AddedTotp {
    const first = !this.#factors.hasAny(owner.familyId, owner.memberId);
    const id = randomUUID();
    const secondFactor: SecondFactor = {
      id,
      familyId: owner.familyId,
      memberId: owner.memberId,
      kind: "totp",
      name: totp.name,
      secretSealed: this.#totpSecrets.seal(
        totp.secret,
        totpSecretContext({ id, memberId: owner.memberId }),
      ),
      lastUsedStep: totp.firstStep,
      createdAt: totp.now,
      lastUsedAt: null,
    };
    this.#factors.add(secondFactor);
    this.#record(owner, totp.origin, {
      type: "second-factor.added",
      details: { secondFactorId: id, kind: "totp" },
    });
    const recoveryCodes = first
      ? this.replaceRecoveryCodes(owner, "first-second-factor", totp.now, totp.origin)
      : null;
    return { secondFactor, recoveryCodes };
  }

  /** Removes one second factor; the last one of a member takes their recovery codes with it. */
  remove(owner: SecondFactorOwner, secondFactor: SecondFactor, origin: AuditOrigin): void {
    this.#factors.remove(owner.familyId, secondFactor.id);
    if (!this.#factors.hasAny(owner.familyId, owner.memberId)) {
      this.#codes.removeAllForMember(owner.familyId, owner.memberId);
    }
    this.#record(owner, origin, {
      type: "second-factor.removed",
      details: { secondFactorId: secondFactor.id, kind: secondFactor.kind },
    });
  }

  /** 10 new recovery codes in place of the member's old ones, answered this once. */
  replaceRecoveryCodes(
    owner: SecondFactorOwner,
    reason: "first-second-factor" | "regenerated",
    now: Date,
    origin: AuditOrigin,
  ): string[] {
    const codes = newRecoveryCodes();
    this.#codes.replaceForMember(
      owner.familyId,
      owner.memberId,
      codes.map((code) => this.#codeHasher.hashOf(code)),
      now,
    );
    this.#record(owner, origin, { type: "recovery-codes.generated", details: { reason } });
    return codes;
  }

  /** Removes the member's second factors, recovery codes and sign-ins waiting for a code. */
  removeAll(owner: SecondFactorOwner): boolean {
    const factors = this.#factors.removeAllForMember(owner.familyId, owner.memberId);
    const codes = this.#codes.removeAllForMember(owner.familyId, owner.memberId);
    this.#challenges.removeAllForMember(owner.familyId, owner.memberId);
    return factors + codes > 0;
  }

  /** `reset-admin`'s part: whether the admin had any second factor or recovery code to reset. */
  resetFor(familyId: string, memberId: string): boolean {
    return this.removeAll({ familyId, memberId });
  }

  /** A stored TOTP secret, opened; null for a passkey or a secret that doesn't open. */
  totpSecretOf(secondFactor: SecondFactor): Buffer | null {
    if (secondFactor.kind !== "totp" || secondFactor.secretSealed === null) return null;
    return this.#totpSecrets.open(secondFactor.secretSealed, totpSecretContext(secondFactor));
  }

  #record(
    owner: SecondFactorOwner,
    origin: AuditOrigin,
    event: Extract<
      AccountsAuditEvent,
      {
        readonly type: "second-factor.added" | "second-factor.removed" | "recovery-codes.generated";
      }
    >,
  ): void {
    this.#audit.record({
      ...event,
      actor: { kind: "member", memberId: owner.memberId },
      targetMemberId: owner.memberId,
      outcome: "succeeded",
      origin,
    });
  }
}
