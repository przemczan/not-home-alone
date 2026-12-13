import { randomUUID } from "node:crypto";
import { newRecoveryCodes } from "../domain/recovery-code.ts";
import { secondStepRequired, type SecondFactor } from "../domain/sign-in-methods.ts";
import type { AccountsAuditEvent, AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { VerifiedPasskey } from "../ports/passkey-verifier.ts";
import type { RecoveryCodeHasher, SecretSealer } from "../ports/second-factor-crypto.ts";
import type {
  RecoveryCodeRepository,
  SecondFactorRepository,
  SignInChallengeRepository,
  WebauthnChallengeRepository,
} from "../ports/second-factor-repository.ts";
import type { SecondFactorResetter } from "../ports/second-factor-resetter.ts";

/**
 * The member whose second factors change; they act on their own. Whether they are marked admin
 * decides whether their factors ask for a second step, so whether they keep recovery codes.
 */
export interface SecondFactorOwner {
  readonly familyId: string;
  readonly memberId: string;
  readonly isAdmin: boolean;
}

export interface NewPasskey {
  readonly verified: VerifiedPasskey;
  readonly name: string;
  readonly now: Date;
  readonly origin: AuditOrigin;
}

export interface NewTotp {
  readonly secret: Uint8Array;
  readonly name: string;
  /** The step its first code was for, so that code can't sign in afterwards. */
  readonly firstStep: number;
  readonly now: Date;
  readonly origin: AuditOrigin;
}

/** A second factor added, an authenticator app or a passkey. */
export interface AddedSecondFactor {
  readonly secondFactor: SecondFactor;
  /** The member's 10 new recovery codes, when the factor turned their second step on; else null. */
  readonly recoveryCodes: string[] | null;
}

export type AddedTotp = AddedSecondFactor;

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
  readonly #webauthnChallenges: WebauthnChallengeRepository;
  readonly #totpSecrets: SecretSealer;
  readonly #codeHasher: RecoveryCodeHasher;
  readonly #audit: AuditRecorder;

  constructor(dependencies: {
    readonly factors: SecondFactorRepository;
    readonly codes: RecoveryCodeRepository;
    readonly challenges: SignInChallengeRepository;
    readonly webauthnChallenges: WebauthnChallengeRepository;
    /** The secret key's `totp-secret` sealer. */
    readonly totpSecrets: SecretSealer;
    readonly codeHasher: RecoveryCodeHasher;
    readonly audit: AuditRecorder;
  }) {
    this.#factors = dependencies.factors;
    this.#codes = dependencies.codes;
    this.#challenges = dependencies.challenges;
    this.#webauthnChallenges = dependencies.webauthnChallenges;
    this.#totpSecrets = dependencies.totpSecrets;
    this.#codeHasher = dependencies.codeHasher;
    this.#audit = dependencies.audit;
  }

  /**
   * Adds an authenticator app; when it turns the member's second step on and they have no recovery
   * codes yet, it brings them.
   */
  addTotp(owner: SecondFactorOwner, totp: NewTotp): AddedTotp {
    const id = randomUUID();
    return this.#add(owner, totp, {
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
      credentialId: null,
      publicKey: null,
      signCount: null,
      transports: null,
      aaguid: null,
      backedUp: null,
    });
  }

  /**
   * Adds a passkey. An admin's first second factor brings their recovery codes; anyone else's
   * passkey is a sign-in method only, and brings none (0003). Throws `PasskeyFailed` for a passkey
   * stored already.
   */
  addPasskey(owner: SecondFactorOwner, passkey: NewPasskey): AddedSecondFactor {
    const { verified } = passkey;
    return this.#add(owner, passkey, {
      id: randomUUID(),
      familyId: owner.familyId,
      memberId: owner.memberId,
      kind: "passkey",
      name: passkey.name,
      secretSealed: null,
      lastUsedStep: null,
      createdAt: passkey.now,
      lastUsedAt: null,
      credentialId: verified.credentialId,
      publicKey: verified.publicKey,
      signCount: verified.signCount,
      transports: verified.transports,
      aaguid: verified.aaguid,
      backedUp: verified.backedUp,
    });
  }

  #add(
    owner: SecondFactorOwner,
    added: { readonly now: Date; readonly origin: AuditOrigin },
    secondFactor: SecondFactor,
  ): AddedSecondFactor {
    this.#factors.add(secondFactor);
    this.#record(owner, added.origin, {
      type: "second-factor.added",
      details: { secondFactorId: secondFactor.id, kind: secondFactor.kind },
    });
    const factors = this.#factors.listForMember(owner.familyId, owner.memberId);
    const codesDue =
      secondStepRequired(owner, factors) && !this.#codes.hasAny(owner.familyId, owner.memberId);
    const recoveryCodes = codesDue
      ? this.replaceRecoveryCodes(owner, "first-second-factor", added.now, added.origin)
      : null;
    return { secondFactor, recoveryCodes };
  }

  /**
   * Removes one second factor. When the member's second step turns off with it, as with a
   * non-admin's last authenticator app even while passkeys remain, their recovery codes go too.
   */
  remove(owner: SecondFactorOwner, secondFactor: SecondFactor, origin: AuditOrigin): void {
    this.#factors.remove(owner.familyId, secondFactor.id);
    this.removeCodesUnlessSecondStep(owner);
    this.#record(owner, origin, {
      type: "second-factor.removed",
      details: { secondFactorId: secondFactor.id, kind: secondFactor.kind },
    });
  }

  /**
   * Removes the member's recovery codes when their sign-in asks for no second step, as after an
   * admin with only passkeys is unmarked; answers whether any were removed.
   */
  removeCodesUnlessSecondStep(owner: SecondFactorOwner): boolean {
    const factors = this.#factors.listForMember(owner.familyId, owner.memberId);
    if (secondStepRequired(owner, factors)) return false;
    return this.#codes.removeAllForMember(owner.familyId, owner.memberId) > 0;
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

  /**
   * Removes the member's second factors, recovery codes, sign-ins waiting for a code and passkey
   * ceremonies under way.
   */
  removeAll(owner: Pick<SecondFactorOwner, "familyId" | "memberId">): boolean {
    const factors = this.#factors.removeAllForMember(owner.familyId, owner.memberId);
    const codes = this.#codes.removeAllForMember(owner.familyId, owner.memberId);
    this.#challenges.removeAllForMember(owner.familyId, owner.memberId);
    this.#webauthnChallenges.removeAllForMember(owner.familyId, owner.memberId);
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
