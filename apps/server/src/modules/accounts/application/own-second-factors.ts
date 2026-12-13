import {
  LastSecondFactor,
  NotAllowed,
  SecondFactorFailed,
  SecondFactorNotFound,
} from "../domain/errors.ts";
import { isAdminsLastSecondFactor, type SecondFactor } from "../domain/sign-in-methods.ts";
import type { AuditOrigin } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type {
  RecoveryCodeRepository,
  SecondFactorRepository,
} from "../ports/second-factor-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import { assertRecentSignIn, ownMember, type Actor } from "./actor.ts";
import type { AddedTotp, SecondFactorKeeper } from "./second-factor-keeper.ts";
import type { StartedTotpEnrolment, TotpEnrolments } from "./totp-enrolment.ts";

/** The member's ways of signing in and their second factors, as Account › Sign-in methods shows. */
export interface SignInMethodsOverview {
  /** Only a password exists now; passkeys and SSO sign-ins join as further kinds. */
  readonly methods: readonly { readonly kind: "password" }[];
  /** Oldest first. */
  readonly secondFactors: readonly SecondFactor[];
  readonly recoveryCodesLeft: number;
  /** An admin keeps a second factor: their last one can't be removed. */
  readonly secondFactorRequired: boolean;
}

/** What every use case of the member's own second factors reads. */
interface OwnSecondFactorsDependencies {
  readonly members: MemberRepository;
  readonly factors: SecondFactorRepository;
  readonly codes: RecoveryCodeRepository;
  readonly keeper: SecondFactorKeeper;
  readonly enrolments: TotpEnrolments;
  readonly transactions: TransactionRunner;
  readonly clock: Clock;
}

/** docs/accounts-and-access/decisions/0001-sign-in-methods.md: what the member signs in with. */
export class ListSignInMethods {
  readonly #members: MemberRepository;
  readonly #factors: SecondFactorRepository;
  readonly #codes: RecoveryCodeRepository;

  constructor(dependencies: Pick<OwnSecondFactorsDependencies, "members" | "factors" | "codes">) {
    this.#members = dependencies.members;
    this.#factors = dependencies.factors;
    this.#codes = dependencies.codes;
  }

  execute(actor: Actor): SignInMethodsOverview {
    const member = ownMember(this.#members, actor);
    return {
      methods: member.passwordHash === null ? [] : [{ kind: "password" }],
      secondFactors: this.#factors.listForMember(member.familyId, member.id),
      recoveryCodesLeft: this.#codes.countUnused(member.familyId, member.id),
      secondFactorRequired: member.isAdmin,
    };
  }
}

/** The member starts adding an authenticator app: its secret, which `AddTotp` confirms. */
export class StartTotpEnrolment {
  readonly #members: MemberRepository;
  readonly #enrolments: TotpEnrolments;
  readonly #clock: Clock;

  constructor(
    dependencies: Pick<OwnSecondFactorsDependencies, "members" | "enrolments" | "clock">,
  ) {
    this.#members = dependencies.members;
    this.#enrolments = dependencies.enrolments;
    this.#clock = dependencies.clock;
  }

  async execute(actor: Actor): Promise<StartedTotpEnrolment> {
    assertRecentSignIn(actor, this.#clock.now());
    const member = ownMember(this.#members, actor);
    return this.#enrolments.start({ kind: "member", memberId: member.id }, member.username);
  }
}

/**
 * The member adds the authenticator app once its first code is right; their first second factor
 * brings their 10 recovery codes (docs/accounts-and-access/decisions/0003-second-factor-and-passkeys.md).
 */
export class AddTotp {
  readonly #members: MemberRepository;
  readonly #keeper: SecondFactorKeeper;
  readonly #enrolments: TotpEnrolments;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;

  constructor(
    dependencies: Pick<
      OwnSecondFactorsDependencies,
      "members" | "keeper" | "enrolments" | "transactions" | "clock"
    >,
  ) {
    this.#members = dependencies.members;
    this.#keeper = dependencies.keeper;
    this.#enrolments = dependencies.enrolments;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
  }

  /** Throws `SecondFactorFailed` for an expired or foreign enrolment, or a wrong code. */
  execute(
    actor: Actor,
    totp: { readonly enrolmentToken: string; readonly code: string; readonly name: string },
    origin: AuditOrigin,
  ): AddedTotp {
    assertRecentSignIn(actor, this.#clock.now());
    const member = ownMember(this.#members, actor);
    const enrolment = this.#enrolments.open(
      { kind: "member", memberId: member.id },
      totp.enrolmentToken,
    );
    if (enrolment === null) {
      throw new SecondFactorFailed("enrolment-expired", { duringSignIn: false });
    }
    const firstStep = this.#enrolments.matchingStep(enrolment, totp.code);
    if (firstStep === null) throw new SecondFactorFailed("wrong-code", { duringSignIn: false });
    return this.#transactions.run(() =>
      this.#keeper.addTotp(
        { familyId: member.familyId, memberId: member.id },
        {
          secret: enrolment.secret,
          name: totp.name.trim(),
          firstStep,
          now: this.#clock.now(),
          origin,
        },
      ),
    );
  }
}

/**
 * The member removes one of their second factors: never an admin's last one; anyone else's last
 * one takes their recovery codes with it.
 */
export class RemoveSecondFactor {
  readonly #members: MemberRepository;
  readonly #factors: SecondFactorRepository;
  readonly #keeper: SecondFactorKeeper;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;

  constructor(
    dependencies: Pick<
      OwnSecondFactorsDependencies,
      "members" | "factors" | "keeper" | "transactions" | "clock"
    >,
  ) {
    this.#members = dependencies.members;
    this.#factors = dependencies.factors;
    this.#keeper = dependencies.keeper;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
  }

  execute(actor: Actor, secondFactorId: string, origin: AuditOrigin): void {
    assertRecentSignIn(actor, this.#clock.now());
    this.#transactions.run(() => {
      const member = ownMember(this.#members, actor);
      const factor = this.#factors.findById(member.familyId, member.id, secondFactorId);
      if (factor === undefined) throw new SecondFactorNotFound();
      const count = this.#factors.listForMember(member.familyId, member.id).length;
      // The mark, not the admin powers: an admin can't drop below the second factor 0003 asks of them.
      if (isAdminsLastSecondFactor(member.isAdmin, count)) throw new LastSecondFactor();
      this.#keeper.remove({ familyId: member.familyId, memberId: member.id }, factor, origin);
    });
  }
}

/** The member replaces all their recovery codes; one without a second factor has none to replace. */
export class RegenerateRecoveryCodes {
  readonly #members: MemberRepository;
  readonly #factors: SecondFactorRepository;
  readonly #keeper: SecondFactorKeeper;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;

  constructor(
    dependencies: Pick<
      OwnSecondFactorsDependencies,
      "members" | "factors" | "keeper" | "transactions" | "clock"
    >,
  ) {
    this.#members = dependencies.members;
    this.#factors = dependencies.factors;
    this.#keeper = dependencies.keeper;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
  }

  execute(actor: Actor, origin: AuditOrigin): string[] {
    const now = this.#clock.now();
    assertRecentSignIn(actor, now);
    return this.#transactions.run(() => {
      const member = ownMember(this.#members, actor);
      if (!this.#factors.hasAny(member.familyId, member.id)) throw new NotAllowed();
      return this.#keeper.replaceRecoveryCodes(
        { familyId: member.familyId, memberId: member.id },
        "regenerated",
        now,
        origin,
      );
    });
  }
}
