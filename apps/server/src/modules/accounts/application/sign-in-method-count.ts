import type { Member } from "../domain/member.ts";
import type { SignInMethodCount } from "../domain/sign-in-methods.ts";

/** One kind of sign-in method besides a password, such as linked SSO sign-ins or passkeys. */
export interface SignInMethodSource {
  /** How many the member has; a linked sign-in of a disabled provider counts too. */
  countFor(familyId: string, memberId: string): number;
}

/**
 * docs/accounts-and-access/decisions/0001-sign-in-methods.md: counts a member's ways of signing in,
 * so the last one isn't removed. Each kind besides a password is a source of its own.
 */
export class SignInMethodCounter {
  readonly #sources: readonly SignInMethodSource[];

  constructor(sources: readonly SignInMethodSource[]) {
    this.#sources = sources;
  }

  countFor(member: Member): SignInMethodCount {
    return {
      password: member.passwordHash !== null,
      others: this.#sources.reduce(
        (total, source) => total + source.countFor(member.familyId, member.id),
        0,
      ),
    };
  }
}
