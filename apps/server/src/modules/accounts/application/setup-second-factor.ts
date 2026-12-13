import { SecondFactorFailed, SetupLinkInvalid } from "../domain/errors.ts";
import type { FamilyProfile } from "../ports/family-profile.ts";
import type { InspectSetupLink, UsableSetupLink } from "./inspect-setup-link.ts";
import type { StartedTotpEnrolment, TotpEnrolments } from "./totp-enrolment.ts";

/** The account an authenticator app lists the first admin under, before they pick a username. */
const FIRST_ADMIN_ACCOUNT_NAME = "admin";

/**
 * The link of an admin who enrols an authenticator app at set-up
 * (docs/accounts-and-access/decisions/0005-first-admin.md): a first-admin or admin-reset link.
 */
function adminLink(inspect: InspectSetupLink, familyId: string, token: string): UsableSetupLink {
  const usable = inspect.execute(familyId, token);
  if (usable.link.purpose === "member") throw new SetupLinkInvalid();
  return usable;
}

/** Starts the authenticator app an admin's set-up link enrols, tied to the link. */
export class StartSetupSecondFactor {
  readonly #inspect: InspectSetupLink;
  readonly #enrolments: TotpEnrolments;
  readonly #family: FamilyProfile;

  constructor(dependencies: {
    readonly inspect: InspectSetupLink;
    readonly enrolments: TotpEnrolments;
    readonly family: FamilyProfile;
  }) {
    this.#inspect = dependencies.inspect;
    this.#enrolments = dependencies.enrolments;
    this.#family = dependencies.family;
  }

  /** Throws `SetupLinkInvalid` for a link that can't be used or isn't an admin's. */
  async execute(familyId: string, token: string): Promise<StartedTotpEnrolment> {
    const usable = adminLink(this.#inspect, familyId, token);
    const accountName =
      "member" in usable
        ? usable.member.username
        : (this.#family.current().name ?? FIRST_ADMIN_ACCOUNT_NAME);
    return this.#enrolments.start({ kind: "setup-link", linkId: usable.link.id }, accountName);
  }
}

/**
 * Checks the authenticator app's first code before set-up goes on, without using the link. The
 * answered token is confirmed: set-up takes the same code with it until the link expires, however
 * long the rest of set-up takes.
 */
export class CheckSetupSecondFactor {
  readonly #inspect: InspectSetupLink;
  readonly #enrolments: TotpEnrolments;

  constructor(dependencies: {
    readonly inspect: InspectSetupLink;
    readonly enrolments: TotpEnrolments;
  }) {
    this.#inspect = dependencies.inspect;
    this.#enrolments = dependencies.enrolments;
  }

  /** Throws `SecondFactorFailed` for an expired or foreign enrolment, or a wrong code. */
  execute(familyId: string, token: string, enrolmentToken: string, code: string): string {
    const usable = adminLink(this.#inspect, familyId, token);
    const owner = { kind: "setup-link", linkId: usable.link.id } as const;
    const enrolment = this.#enrolments.open(owner, enrolmentToken);
    if (enrolment === null) {
      throw new SecondFactorFailed("enrolment-expired", { duringSignIn: false });
    }
    const confirmedStep = this.#enrolments.matchingStep(enrolment, code);
    if (confirmedStep === null) {
      throw new SecondFactorFailed("wrong-code", { duringSignIn: false });
    }
    return this.#enrolments.seal(owner, {
      secret: enrolment.secret,
      expiresAt: usable.link.expiresAt,
      confirmedStep,
    });
  }
}
