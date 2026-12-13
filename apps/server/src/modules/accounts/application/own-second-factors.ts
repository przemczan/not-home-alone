import {
  LastSecondFactor,
  LastSignInMethod,
  NotAllowed,
  SecondFactorFailed,
  SecondFactorNotFound,
} from "../domain/errors.ts";
import {
  isAdminsLastSecondFactor,
  isLastSignInMethod,
  secondStepRequired,
  type SecondFactor,
} from "../domain/sign-in-methods.ts";
import type { SsoLinkView } from "../domain/sso.ts";
import type { AuditOrigin } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type {
  RecoveryCodeRepository,
  SecondFactorRepository,
} from "../ports/second-factor-repository.ts";
import type { SsoLinkRepository } from "../ports/sso-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import { assertRecentSignIn, ownMember, type Actor } from "./actor.ts";
import type { AddedTotp, SecondFactorKeeper } from "./second-factor-keeper.ts";
import type { SignInMethodCounter } from "./sign-in-method-count.ts";
import type { StartedTotpEnrolment, TotpEnrolments } from "./totp-enrolment.ts";

/** One way the member signs in. */
export type SignInMethodEntry =
  | { readonly kind: "password" }
  | { readonly kind: "passkey"; readonly passkey: SecondFactor }
  | { readonly kind: "sso"; readonly link: SsoLinkView };

/** The member's ways of signing in and their second factors, as Account › Sign-in methods shows. */
export interface SignInMethodsOverview {
  /** The password first, then the passkeys and the linked SSO sign-ins, each oldest first. */
  readonly methods: readonly SignInMethodEntry[];
  /** The authenticator apps, oldest first; the passkeys are among `methods`. */
  readonly secondFactors: readonly SecondFactor[];
  readonly recoveryCodesLeft: number;
  /** An admin keeps a second factor: their last one can't be removed. */
  readonly secondFactorRequired: boolean;
  /** Signing in with a password or SSO asks for a second step (`secondStepRequired`). */
  readonly secondStepRequired: boolean;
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
  readonly #links: SsoLinkRepository;

  constructor(
    dependencies: Pick<OwnSecondFactorsDependencies, "members" | "factors" | "codes"> & {
      readonly links: SsoLinkRepository;
    },
  ) {
    this.#members = dependencies.members;
    this.#factors = dependencies.factors;
    this.#codes = dependencies.codes;
    this.#links = dependencies.links;
  }

  execute(actor: Actor): SignInMethodsOverview {
    const member = ownMember(this.#members, actor);
    const links = this.#links.listForMember(member.familyId, member.id);
    const factors = this.#factors.listForMember(member.familyId, member.id);
    return {
      methods: [
        ...(member.passwordHash === null ? [] : [{ kind: "password" } as const]),
        ...factors
          .filter((factor) => factor.kind === "passkey")
          .map((passkey) => ({ kind: "passkey" as const, passkey })),
        ...links.map((link) => ({ kind: "sso" as const, link })),
      ],
      secondFactors: factors.filter((factor) => factor.kind === "totp"),
      recoveryCodesLeft: this.#codes.countUnused(member.familyId, member.id),
      secondFactorRequired: member.isAdmin,
      secondStepRequired: secondStepRequired(member, factors),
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
        { familyId: member.familyId, memberId: member.id, isAdmin: member.isAdmin },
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
 * The member removes one of their second factors: never an admin's last one, passkeys and
 * authenticator apps counted together, and never a passkey that is their last way of signing in.
 * When their second step turns off with it, their recovery codes go too.
 */
export class RemoveSecondFactor {
  readonly #members: MemberRepository;
  readonly #factors: SecondFactorRepository;
  readonly #keeper: SecondFactorKeeper;
  readonly #counter: SignInMethodCounter;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;

  constructor(
    dependencies: Pick<
      OwnSecondFactorsDependencies,
      "members" | "factors" | "keeper" | "transactions" | "clock"
    > & { readonly counter: SignInMethodCounter },
  ) {
    this.#members = dependencies.members;
    this.#factors = dependencies.factors;
    this.#keeper = dependencies.keeper;
    this.#counter = dependencies.counter;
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
      if (
        factor.kind === "passkey" &&
        isLastSignInMethod(this.#counter.countFor(member), "passkey")
      ) {
        throw new LastSignInMethod();
      }
      this.#keeper.remove(
        { familyId: member.familyId, memberId: member.id, isAdmin: member.isAdmin },
        factor,
        origin,
      );
    });
  }
}

/**
 * The member replaces all their recovery codes. Only a member whose sign-in asks for a second step
 * keeps codes; an admin whose only passkey came before their admin mark makes their first ones
 * here, which lets them act as an admin (0003).
 */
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
      const factors = this.#factors.listForMember(member.familyId, member.id);
      if (!secondStepRequired(member, factors)) throw new NotAllowed();
      return this.#keeper.replaceRecoveryCodes(
        { familyId: member.familyId, memberId: member.id, isAdmin: member.isAdmin },
        "regenerated",
        now,
        origin,
      );
    });
  }
}
