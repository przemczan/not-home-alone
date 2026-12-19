import {
  InvalidMemberDetails,
  PasskeyFailed,
  SecondFactorNotFound,
  SignInChallengeInvalid,
  SignInFailed,
} from "../domain/errors.ts";
import { normalizeDisplayName, normalizeUsername, type Member } from "../domain/member.ts";
import type { SessionLifetimes } from "../domain/session.ts";
import {
  isPasskey,
  MAX_PASSKEYS_PER_MEMBER,
  type SecondFactor,
  type WebauthnChallenge,
  type WebauthnChallengeKey,
} from "../domain/sign-in-methods.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type { PasskeyAssertion, PasskeyRegistration } from "../ports/passkey-verifier.ts";
import type { SecondFactorRepository } from "../ports/second-factor-repository.ts";
import type { SessionRepository } from "../ports/session-repository.ts";
import type { TokenGenerator } from "../ports/token-generator.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import { assertRecentSignIn, ownMember, type Actor } from "./actor.ts";
import type { InspectInvitation } from "./inspect-invitation.ts";
import type { InspectSetupLink } from "./inspect-setup-link.ts";
import {
  newUserHandle,
  type PasskeyCeremonies,
  type StartedPasskeyAssertion,
  type StartedPasskeyRegistration,
  type VerifiedPasskeyUse,
} from "./passkey-ceremonies.ts";
import type { SignInChallenges } from "./second-factor-sign-in.ts";
import type { AddedSecondFactor, SecondFactorKeeper } from "./second-factor-keeper.ts";
import {
  renewalToken,
  signedInWith,
  type SessionStart,
  type SessionStarter,
  type SignedIn,
} from "./session-starter.ts";
import type { SignInAttempt, SignInAttempts } from "./sign-in-attempts.ts";

/** The signed-in session a passkey ceremony of the caller's belongs to. */
interface CallerSession {
  readonly familyId: string;
  readonly memberId: string;
  readonly sessionId: string;
}

/** A passkey's answer, with the challenge it names: by a browser's WebAuthn cookie, or the app's. */
export interface PasskeyAnswer<Response> {
  readonly response: Response;
  readonly challenge: WebauthnChallengeKey | undefined;
}

function passkeyCount(factors: SecondFactorRepository, member: Member): number {
  return factors.listForMember(member.familyId, member.id).filter(isPasskey).length;
}

/**
 * The member starts adding a passkey: options that leave out their passkeys already added, for
 * their user handle, made now if this is their first passkey ceremony. A member has up to 20.
 */
export class StartPasskeyRegistration {
  readonly #members: MemberRepository;
  readonly #factors: SecondFactorRepository;
  readonly #ceremonies: PasskeyCeremonies;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly members: MemberRepository;
    readonly factors: SecondFactorRepository;
    readonly ceremonies: PasskeyCeremonies;
    readonly clock: Clock;
  }) {
    this.#members = dependencies.members;
    this.#factors = dependencies.factors;
    this.#ceremonies = dependencies.ceremonies;
    this.#clock = dependencies.clock;
  }

  async execute(actor: Actor): Promise<StartedPasskeyRegistration> {
    assertRecentSignIn(actor, this.#clock.now());
    const member = ownMember(this.#members, actor);
    if (passkeyCount(this.#factors, member) >= MAX_PASSKEYS_PER_MEMBER) {
      throw new PasskeyFailed("too-many-passkeys");
    }
    return this.#ceremonies.startRegistration(
      { familyId: member.familyId, purpose: "register", memberId: member.id },
      {
        handle: this.#ceremonies.userHandleOf(member),
        name: member.username,
        displayName: member.displayName,
      },
      this.#ceremonies.passkeysOf(member),
    );
  }
}

/**
 * The member adds the passkey the browser made. An admin's first second factor brings their 10
 * recovery codes; anyone else's passkey is a sign-in method only, and brings none
 * (docs/accounts-and-access/decisions/0003-second-factor-and-passkeys.md).
 */
export class AddPasskey {
  readonly #members: MemberRepository;
  readonly #factors: SecondFactorRepository;
  readonly #ceremonies: PasskeyCeremonies;
  readonly #keeper: SecondFactorKeeper;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly members: MemberRepository;
    readonly factors: SecondFactorRepository;
    readonly ceremonies: PasskeyCeremonies;
    readonly keeper: SecondFactorKeeper;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
  }) {
    this.#members = dependencies.members;
    this.#factors = dependencies.factors;
    this.#ceremonies = dependencies.ceremonies;
    this.#keeper = dependencies.keeper;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
  }

  /** Throws `PasskeyFailed` for a passkey refused. */
  async execute(
    actor: Actor,
    passkey: PasskeyAnswer<PasskeyRegistration> & { readonly name: string },
    origin: AuditOrigin,
  ): Promise<AddedSecondFactor> {
    assertRecentSignIn(actor, this.#clock.now());
    const member = ownMember(this.#members, actor);
    const challenge = this.#ceremonies.use(member.familyId, passkey.challenge, "register");
    if (challenge.memberId !== member.id) throw new PasskeyFailed("challenge-invalid");
    const verified = await this.#ceremonies.verifyRegistration(
      member.familyId,
      challenge,
      passkey.response,
    );
    return this.#transactions.run(() => {
      // Counted again: another request may have added one while this one was verified.
      if (passkeyCount(this.#factors, member) >= MAX_PASSKEYS_PER_MEMBER) {
        throw new PasskeyFailed("too-many-passkeys");
      }
      return this.#keeper.addPasskey(
        { familyId: member.familyId, memberId: member.id, isAdmin: member.isAdmin },
        { verified, name: passkey.name.trim(), now: this.#clock.now(), origin },
      );
    });
  }
}

/** The member renames one of their passkeys; any other id, an authenticator app's too, is unknown. */
export class RenamePasskey {
  readonly #members: MemberRepository;
  readonly #factors: SecondFactorRepository;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #audit: AuditRecorder;

  constructor(dependencies: {
    readonly members: MemberRepository;
    readonly factors: SecondFactorRepository;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
    readonly audit: AuditRecorder;
  }) {
    this.#members = dependencies.members;
    this.#factors = dependencies.factors;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#audit = dependencies.audit;
  }

  execute(actor: Actor, secondFactorId: string, name: string, origin: AuditOrigin): SecondFactor {
    assertRecentSignIn(actor, this.#clock.now());
    return this.#transactions.run(() => {
      const member = ownMember(this.#members, actor);
      const factor = this.#factors.findById(member.familyId, member.id, secondFactorId);
      if (factor?.kind !== "passkey") throw new SecondFactorNotFound();
      const newName = name.trim();
      this.#factors.rename(member.familyId, member.id, factor.id, newName);
      this.#audit.record({
        type: "passkey.renamed",
        details: { secondFactorId: factor.id },
        actor: { kind: "member", memberId: member.id },
        targetMemberId: member.id,
        outcome: "succeeded",
        origin,
      });
      return { ...factor, name: newName };
    });
  }
}

/**
 * Options any of the instance's passkeys may answer, for signing in with no username, within the
 * per-address limit on failed sign-ins.
 */
export class StartPasskeySignIn {
  readonly #ceremonies: PasskeyCeremonies;
  readonly #attempts: SignInAttempts;

  constructor(dependencies: {
    readonly ceremonies: PasskeyCeremonies;
    readonly attempts: SignInAttempts;
  }) {
    this.#ceremonies = dependencies.ceremonies;
    this.#attempts = dependencies.attempts;
  }

  /** Throws `SignInThrottled` while the address is over its limit. */
  execute(familyId: string, origin: AuditOrigin): Promise<StartedPasskeyAssertion> {
    this.#attempts.admitAddress(origin);
    return this.#ceremonies.startAssertion({ familyId, purpose: "sign-in" });
  }
}

/**
 * Signs a member in with a passkey alone, user verified: it never asks for a second step
 * (docs/accounts-and-access/decisions/0003-second-factor-and-passkeys.md). Every failure, a used
 * or expired challenge, an unknown passkey, a refused one or a disabled member, is `SignInFailed`,
 * counted against the address and, once the passkey is known, its member's account, as a wrong
 * password is. No audit entry holds the credential, its key or the challenge.
 */
export class SignInWithPasskey {
  readonly #members: MemberRepository;
  readonly #ceremonies: PasskeyCeremonies;
  readonly #starter: SessionStarter;
  readonly #attempts: SignInAttempts;
  readonly #transactions: TransactionRunner;
  readonly #audit: AuditRecorder;

  constructor(dependencies: {
    readonly members: MemberRepository;
    readonly ceremonies: PasskeyCeremonies;
    readonly starter: SessionStarter;
    readonly attempts: SignInAttempts;
    readonly transactions: TransactionRunner;
    readonly audit: AuditRecorder;
  }) {
    this.#members = dependencies.members;
    this.#ceremonies = dependencies.ceremonies;
    this.#starter = dependencies.starter;
    this.#attempts = dependencies.attempts;
    this.#transactions = dependencies.transactions;
    this.#audit = dependencies.audit;
  }

  async execute(
    familyId: string,
    answer: PasskeyAnswer<PasskeyAssertion>,
    start: SessionStart,
  ): Promise<SignedIn> {
    const { origin } = start;
    this.#attempts.admitAddress(origin);
    let challenge: WebauthnChallenge;
    try {
      challenge = this.#ceremonies.use(familyId, answer.challenge, "sign-in");
    } catch (error) {
      if (!(error instanceof PasskeyFailed)) throw error;
      throw this.#failedAtAddress(origin);
    }
    const passkey = this.#ceremonies.findPasskey(familyId, answer.response);
    const member =
      passkey === undefined ? undefined : this.#members.findById(familyId, passkey.memberId);
    if (passkey === undefined || member === undefined) throw this.#failedAtAddress(origin);
    const attempt: SignInAttempt = { account: member.username, memberId: member.id, origin };
    this.#attempts.admit(attempt);
    if (member.disabledAt !== null) throw this.#failed(attempt);
    let use: VerifiedPasskeyUse;
    try {
      use = {
        passkey,
        assertion: await this.#ceremonies.checkAssertion(challenge, answer.response, passkey),
      };
    } catch (error) {
      if (!(error instanceof PasskeyFailed)) throw error;
      throw this.#failed(attempt);
    }
    this.#attempts.succeeded(attempt);
    return this.#transactions.run(() => {
      this.#ceremonies.recordUse(use);
      const signedIn = this.#starter.start(member, start);
      this.#audit.record({
        type: "sign-in.succeeded",
        details: {
          method: "passkey",
          sessionId: signedIn.sessionId,
          sharedDevice: signedIn.sharedDevice,
        },
        actor: { kind: "member", memberId: member.id },
        targetMemberId: member.id,
        outcome: "succeeded",
        origin,
      });
      return signedIn;
    });
  }

  /** A failure with no account to count against: only the address's limit counts it. */
  #failedAtAddress(origin: AuditOrigin): SignInFailed {
    this.#attempts.failedAtAddress(origin);
    this.#recordFailure(origin, null);
    return new SignInFailed();
  }

  #failed(attempt: SignInAttempt): SignInFailed {
    this.#attempts.failed(attempt);
    this.#recordFailure(attempt.origin, attempt.memberId);
    return new SignInFailed();
  }

  #recordFailure(origin: AuditOrigin, memberId: string | null): void {
    this.#audit.record({
      type: "sign-in.failed",
      details: { method: "passkey" },
      actor: { kind: "anonymous" },
      targetMemberId: memberId,
      outcome: "failed",
      origin,
    });
  }
}

/**
 * For a sign-in waiting for its second step: options only the member's own passkeys may answer,
 * bound to the member. `VerifySecondFactor` with a passkey finishes it.
 */
export class StartPasskeySecondFactor {
  readonly #challenges: SignInChallenges;
  readonly #ceremonies: PasskeyCeremonies;

  constructor(dependencies: {
    readonly challenges: SignInChallenges;
    readonly ceremonies: PasskeyCeremonies;
  }) {
    this.#challenges = dependencies.challenges;
    this.#ceremonies = dependencies.ceremonies;
  }

  /** Throws `SignInChallengeInvalid` without a live sign-in challenge. */
  async execute(
    familyId: string,
    challengeToken: string | undefined,
  ): Promise<StartedPasskeyAssertion> {
    const pending =
      challengeToken === undefined ? undefined : this.#challenges.live(familyId, challengeToken);
    if (pending === undefined) throw new SignInChallengeInvalid();
    const member = { familyId, id: pending.memberId };
    const passkeys = this.#ceremonies.passkeysOf(member);
    // Options with no passkey named would let any passkey answer; this member has none to use.
    if (passkeys.length === 0) throw new PasskeyFailed("unknown-passkey");
    return this.#ceremonies.startAssertion(
      { familyId, purpose: "second-factor", memberId: pending.memberId },
      passkeys,
    );
  }
}

/** Starts confirming the signed-in member's sign-in with one of their passkeys. */
export class StartPasskeyConfirm {
  readonly #ceremonies: PasskeyCeremonies;

  constructor(ceremonies: PasskeyCeremonies) {
    this.#ceremonies = ceremonies;
  }

  /** Throws `PasskeyFailed` for a member with no passkey. */
  execute(session: CallerSession): Promise<StartedPasskeyAssertion> {
    const passkeys = this.#ceremonies.passkeysOf({
      familyId: session.familyId,
      id: session.memberId,
    });
    if (passkeys.length === 0) throw new PasskeyFailed("unknown-passkey");
    return this.#ceremonies.startAssertion(
      {
        familyId: session.familyId,
        purpose: "confirm",
        memberId: session.memberId,
        sessionId: session.sessionId,
      },
      passkeys,
    );
  }
}

/**
 * Confirms a signed-in member's sign-in with one of their passkeys, within the sign-in limits, as
 * `ConfirmSignIn` does with a password, so a member without one gets a recent sign-in too. Every
 * failure is `SignInFailed`; either outcome is a `sign-in.confirmed` audit entry.
 */
export class ConfirmSignInWithPasskey {
  readonly #members: MemberRepository;
  readonly #sessions: SessionRepository;
  readonly #ceremonies: PasskeyCeremonies;
  readonly #tokens: TokenGenerator;
  readonly #attempts: SignInAttempts;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #audit: AuditRecorder;
  readonly #lifetimes: () => SessionLifetimes;

  constructor(dependencies: {
    readonly members: MemberRepository;
    readonly sessions: SessionRepository;
    readonly ceremonies: PasskeyCeremonies;
    readonly tokens: TokenGenerator;
    readonly attempts: SignInAttempts;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
    readonly audit: AuditRecorder;
    readonly lifetimes: () => SessionLifetimes;
  }) {
    this.#members = dependencies.members;
    this.#sessions = dependencies.sessions;
    this.#ceremonies = dependencies.ceremonies;
    this.#tokens = dependencies.tokens;
    this.#attempts = dependencies.attempts;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#audit = dependencies.audit;
    this.#lifetimes = dependencies.lifetimes;
  }

  async execute(
    session: CallerSession,
    answer: PasskeyAnswer<PasskeyAssertion>,
    origin: AuditOrigin,
  ): Promise<SignedIn> {
    const member = this.#members.findById(session.familyId, session.memberId);
    const stored = this.#sessions.findById(session.familyId, session.sessionId);
    if (member === undefined || stored === undefined) throw new SignInFailed();
    const attempt: SignInAttempt = { account: member.username, memberId: member.id, origin };
    this.#attempts.admit(attempt);
    let use: VerifiedPasskeyUse;
    try {
      const challenge = this.#ceremonies.use(member.familyId, answer.challenge, "confirm");
      if (challenge.memberId !== member.id || challenge.sessionId !== stored.id) {
        throw new PasskeyFailed("challenge-invalid");
      }
      use = await this.#ceremonies.verifyAssertion(
        member.familyId,
        challenge,
        answer.response,
        member.id,
      );
    } catch (error) {
      if (!(error instanceof PasskeyFailed)) throw error;
      this.#attempts.failed(attempt);
      this.#record(member.id, "failed", origin);
      throw new SignInFailed();
    }
    this.#attempts.succeeded(attempt);
    return this.#transactions.run(() => {
      this.#ceremonies.recordUse(use);
      const { token, tokenHash } = renewalToken(stored, this.#tokens);
      const now = this.#clock.now();
      this.#sessions.renew(session.familyId, session.sessionId, tokenHash, now);
      this.#record(member.id, "succeeded", origin);
      const renewed = { ...stored, tokenHash, recentSignInAt: now, lastUsedAt: now };
      return signedInWith(renewed, member, token, this.#lifetimes(), now);
    });
  }

  #record(memberId: string, outcome: "succeeded" | "failed", origin: AuditOrigin): void {
    this.#audit.record({
      type: "sign-in.confirmed",
      details: { method: "passkey" },
      actor: { kind: "member", memberId },
      targetMemberId: memberId,
      outcome,
      origin,
    });
  }
}

/**
 * Starts the passkey a set-up link adds, without using the link: a member's instead of a password,
 * or a first or reset admin's second factor. The first admin doesn't exist yet, so their new user
 * handle waits in the challenge for `CompleteSetup`; so does a member's who has none yet.
 */
export class StartSetupPasskey {
  readonly #inspect: InspectSetupLink;
  readonly #ceremonies: PasskeyCeremonies;

  constructor(dependencies: {
    readonly inspect: InspectSetupLink;
    readonly ceremonies: PasskeyCeremonies;
  }) {
    this.#inspect = dependencies.inspect;
    this.#ceremonies = dependencies.ceremonies;
  }

  async execute(
    familyId: string,
    request: {
      readonly token: string;
      readonly username?: string | undefined;
      readonly displayName?: string | undefined;
    },
  ): Promise<StartedPasskeyRegistration> {
    const usable = this.#inspect.execute(familyId, request.token);
    const binding = { familyId, purpose: "setup", setupLinkId: usable.link.id } as const;
    if (!("member" in usable)) {
      if (request.username === undefined || request.displayName === undefined) {
        throw new InvalidMemberDetails("The first admin gives a username and a display name.");
      }
      const userHandle = newUserHandle();
      return this.#ceremonies.startRegistration(
        { ...binding, userHandle },
        {
          handle: userHandle,
          name: normalizeUsername(request.username),
          displayName: normalizeDisplayName(request.displayName),
        },
        [],
      );
    }
    const { member } = usable;
    const userHandle = this.#ceremonies.existingOrNewUserHandle(member);
    return this.#ceremonies.startRegistration(
      { ...binding, userHandle },
      { handle: userHandle, name: member.username, displayName: member.displayName },
      // A reset admin's passkeys are all replaced at set-up, so none is left out.
      usable.link.purpose === "member" ? this.#ceremonies.passkeysOf(member) : [],
    );
  }
}

/**
 * Starts the passkey an invitee joins with instead of a password, without using the invitation;
 * the new member's user handle waits in the challenge for `AcceptInvitation`.
 */
export class StartJoinPasskey {
  readonly #inspect: InspectInvitation;
  readonly #ceremonies: PasskeyCeremonies;

  constructor(dependencies: {
    readonly inspect: InspectInvitation;
    readonly ceremonies: PasskeyCeremonies;
  }) {
    this.#inspect = dependencies.inspect;
    this.#ceremonies = dependencies.ceremonies;
  }

  execute(
    familyId: string,
    request: { readonly token: string; readonly username: string; readonly displayName: string },
  ): Promise<StartedPasskeyRegistration> {
    const invitation = this.#inspect.execute(familyId, request.token);
    const userHandle = newUserHandle();
    return this.#ceremonies.startRegistration(
      { familyId, purpose: "join", invitationId: invitation.id, userHandle },
      {
        handle: userHandle,
        name: normalizeUsername(request.username),
        displayName: normalizeDisplayName(request.displayName),
      },
      [],
    );
  }
}
