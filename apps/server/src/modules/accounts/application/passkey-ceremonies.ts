import { randomBytes, randomUUID } from "node:crypto";
import { PasskeyFailed } from "../domain/errors.ts";
import type { Member } from "../domain/member.ts";
import {
  isPasskey,
  WEBAUTHN_CHALLENGE_LIFETIME_MS,
  type Passkey,
  type WebauthnChallenge,
  type WebauthnChallengeKey,
  type WebauthnChallengePurpose,
} from "../domain/sign-in-methods.ts";
import type { Clock } from "../ports/clock.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import {
  PasskeySignCountWentBackError,
  PasskeyVerificationFailedError,
  type PasskeyAssertion,
  type PasskeyDescriptor,
  type PasskeyOptions,
  type PasskeyRegistration,
  type PasskeyUser,
  type PasskeyVerifier,
  type VerifiedAssertion,
  type VerifiedPasskey,
} from "../ports/passkey-verifier.ts";
import type {
  SecondFactorRepository,
  WebauthnChallengeRepository,
} from "../ports/second-factor-repository.ts";

/** A WebAuthn user handle is 32 random bytes, never the member's id. */
const USER_HANDLE_BYTES = 32;

/** A ceremony's options, and the id of its challenge, which a browser's WebAuthn cookie carries. */
export interface StartedPasskeyCeremony<Options> {
  readonly options: Options;
  readonly challengeId: string;
}

/** Options for `navigator.credentials.create()`, and their challenge's id. */
export type StartedPasskeyRegistration = StartedPasskeyCeremony<PasskeyOptions>;
/** Options for `navigator.credentials.get()`, and their challenge's id. */
export type StartedPasskeyAssertion = StartedPasskeyCeremony<PasskeyOptions>;

/** What a challenge is bound to besides its purpose: whatever its finish must match. */
export interface ChallengeBinding {
  readonly familyId: string;
  readonly purpose: WebauthnChallengePurpose;
  readonly memberId?: string;
  readonly sessionId?: string;
  readonly setupLinkId?: string;
  readonly invitationId?: string;
  readonly userHandle?: Buffer;
}

/** A passkey's sign-in assertion that checked out, to record once the sign-in goes ahead. */
export interface VerifiedPasskeyUse {
  readonly passkey: Passkey;
  readonly assertion: VerifiedAssertion;
}

/**
 * The parts every passkey ceremony shares
 * (docs/accounts-and-access/decisions/0003-second-factor-and-passkeys.md): a challenge stored for
 * 5 minutes and used once, the member's user handle, and the verifier's checks, whose failures
 * become `PasskeyFailed` with the contracts' reasons. The use cases decide what a failure answers.
 */
export class PasskeyCeremonies {
  readonly #challenges: WebauthnChallengeRepository;
  readonly #factors: SecondFactorRepository;
  readonly #members: MemberRepository;
  readonly #verifier: PasskeyVerifier;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly challenges: WebauthnChallengeRepository;
    readonly factors: SecondFactorRepository;
    readonly members: MemberRepository;
    readonly verifier: PasskeyVerifier;
    readonly clock: Clock;
  }) {
    this.#challenges = dependencies.challenges;
    this.#factors = dependencies.factors;
    this.#members = dependencies.members;
    this.#verifier = dependencies.verifier;
    this.#clock = dependencies.clock;
  }

  /** Options to make a new passkey for `user`, leaving out `exclude`, and their challenge. */
  async startRegistration(
    binding: ChallengeBinding,
    user: PasskeyUser,
    exclude: readonly PasskeyDescriptor[],
  ): Promise<StartedPasskeyRegistration> {
    const options = await this.#verifier.registrationOptions(user, exclude);
    return { options, challengeId: this.#open(binding, options.challenge) };
  }

  /** Options any passkey may answer, or only `allow` when given, and their challenge. */
  async startAssertion(
    binding: ChallengeBinding,
    allow?: readonly PasskeyDescriptor[],
  ): Promise<StartedPasskeyAssertion> {
    const options = await this.#verifier.authenticationOptions(allow);
    return { options, challengeId: this.#open(binding, options.challenge) };
  }

  /**
   * Uses the live challenge the key names, for this purpose, once. Throws `PasskeyFailed` with
   * `challenge-invalid` without one: none, expired, used, or for another ceremony.
   */
  use(
    familyId: string,
    key: WebauthnChallengeKey | undefined,
    purpose: WebauthnChallengePurpose,
  ): WebauthnChallenge {
    const challenge =
      key === undefined
        ? undefined
        : this.#challenges.use(familyId, key, purpose, this.#clock.now());
    if (challenge === undefined) throw new PasskeyFailed("challenge-invalid");
    return challenge;
  }

  /**
   * Checks a new passkey against its challenge. Throws `PasskeyFailed`: `verification-failed`, or
   * `already-added` for a passkey stored already, whoever's it is.
   */
  async verifyRegistration(
    familyId: string,
    challenge: WebauthnChallenge,
    response: PasskeyRegistration,
  ): Promise<VerifiedPasskey> {
    let verified: VerifiedPasskey;
    try {
      verified = await this.#verifier.verifyRegistration(response, challenge.challenge);
    } catch (error) {
      if (error instanceof PasskeyVerificationFailedError) {
        throw new PasskeyFailed("verification-failed");
      }
      throw error;
    }
    if (this.#factors.findPasskeyByCredentialId(familyId, verified.credentialId) !== undefined) {
      throw new PasskeyFailed("already-added");
    }
    return verified;
  }

  /**
   * Checks a passkey's assertion against its challenge. Throws `PasskeyFailed`: `unknown-passkey`
   * for one not stored or, with `memberId`, not theirs; `verification-failed`; or
   * `sign-count-went-back`.
   */
  async verifyAssertion(
    familyId: string,
    challenge: WebauthnChallenge,
    response: PasskeyAssertion,
    memberId?: string,
  ): Promise<VerifiedPasskeyUse> {
    const passkey = this.findPasskey(familyId, response);
    if (passkey === undefined || (memberId !== undefined && passkey.memberId !== memberId)) {
      throw new PasskeyFailed("unknown-passkey");
    }
    return { passkey, assertion: await this.checkAssertion(challenge, response, passkey) };
  }

  /** The stored passkey the assertion names, whoever's it is. */
  findPasskey(familyId: string, response: PasskeyAssertion): Passkey | undefined {
    return this.#factors.findPasskeyByCredentialId(familyId, response.id);
  }

  /** As {@link verifyAssertion}, for a passkey found already. */
  async checkAssertion(
    challenge: WebauthnChallenge,
    response: PasskeyAssertion,
    passkey: Passkey,
  ): Promise<VerifiedAssertion> {
    try {
      return await this.#verifier.verifyAuthentication(response, challenge.challenge, passkey);
    } catch (error) {
      if (error instanceof PasskeySignCountWentBackError) {
        throw new PasskeyFailed("sign-count-went-back");
      }
      if (error instanceof PasskeyVerificationFailedError) {
        throw new PasskeyFailed("verification-failed");
      }
      throw error;
    }
  }

  /** Records the sign-in a passkey proved: its counter, backup state and when it was used. */
  recordUse(use: VerifiedPasskeyUse): void {
    this.#factors.recordPasskeyUse(use.passkey.familyId, use.passkey.id, {
      signCount: use.assertion.signCount,
      backedUp: use.assertion.backedUp,
      usedAt: this.#clock.now(),
    });
  }

  /** The member's passkeys, as options name them. */
  passkeysOf(member: Pick<Member, "familyId" | "id">): PasskeyDescriptor[] {
    return this.#factors
      .listForMember(member.familyId, member.id)
      .filter(isPasskey)
      .map((passkey) => ({ credentialId: passkey.credentialId, transports: passkey.transports }));
  }

  /** The member's user handle, made on their first passkey ceremony and kept from then on. */
  userHandleOf(member: Pick<Member, "familyId" | "id">): Buffer {
    const stored = this.#members.findWebauthnUserId(member.familyId, member.id);
    if (stored !== null) return stored;
    const handle = newUserHandle();
    this.#members.setWebauthnUserId(member.familyId, member.id, handle);
    return handle;
  }

  /** The member's stored user handle, or else a new one to store when their passkey is added. */
  existingOrNewUserHandle(member: Pick<Member, "familyId" | "id">): Buffer {
    return this.#members.findWebauthnUserId(member.familyId, member.id) ?? newUserHandle();
  }

  /** Stores the handle a passkey was made with as the member's, unless they have one already. */
  keepUserHandle(member: Pick<Member, "familyId" | "id">, handle: Buffer | null): void {
    if (handle === null) return;
    if (this.#members.findWebauthnUserId(member.familyId, member.id) !== null) return;
    this.#members.setWebauthnUserId(member.familyId, member.id, handle);
  }

  /** Sweeps the challenges used or expired; the server runs it every hour. */
  removeExpired(familyId: string): number {
    return this.#challenges.removeExpired(familyId, this.#clock.now());
  }

  #open(binding: ChallengeBinding, challenge: string): string {
    const id = randomUUID();
    this.#challenges.add({
      id,
      familyId: binding.familyId,
      purpose: binding.purpose,
      challenge,
      memberId: binding.memberId ?? null,
      sessionId: binding.sessionId ?? null,
      setupLinkId: binding.setupLinkId ?? null,
      invitationId: binding.invitationId ?? null,
      userHandle: binding.userHandle ?? null,
      expiresAt: new Date(this.#clock.now().getTime() + WEBAUTHN_CHALLENGE_LIFETIME_MS),
      usedAt: null,
    });
    return id;
  }
}

/** A new WebAuthn user handle: 32 random bytes. */
export function newUserHandle(): Buffer {
  return randomBytes(USER_HANDLE_BYTES);
}
