import { SignInFailed } from "../domain/errors.ts";
import { normalizeUsername, type Member } from "../domain/member.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import { PasswordHashingBusy, type PasswordHasher } from "../ports/password-hasher.ts";
import type { SessionStarter, SignedIn } from "./session-starter.ts";

// The per-account delay and lock (docs/accounts-and-access/decisions/0019-sign-in-rate-limits.md)
// and the audit log's sign-in entries are part 4's; the per-address limit is the HTTP adapter's.

/**
 * Signs a member in with their username and password. An unknown username, a wrong password and a
 * member without a password all fail the same way, after the same work: a password check.
 */
export class SignIn {
  readonly #members: MemberRepository;
  readonly #hasher: PasswordHasher;
  readonly #starter: SessionStarter;

  constructor(members: MemberRepository, hasher: PasswordHasher, starter: SessionStarter) {
    this.#members = members;
    this.#hasher = hasher;
    this.#starter = starter;
  }

  async execute(familyId: string, username: string, password: string): Promise<SignedIn> {
    const member = this.#find(familyId, username);
    if (member?.passwordHash == null) {
      await this.#hasher.verifyDummy(password);
      throw new SignInFailed();
    }
    if (!(await this.#hasher.verify(member.passwordHash, password))) throw new SignInFailed();
    await this.#rehashIfOutdated(member, member.passwordHash, password);
    return this.#starter.start(member);
  }

  #find(familyId: string, username: string): Member | undefined {
    try {
      return this.#members.findByUsername(familyId, normalizeUsername(username));
    } catch {
      // A username no member could have: as unknown as any other.
      return undefined;
    }
  }

  /** Brings a hash made with older parameters up to the current ones, while the password is known. */
  async #rehashIfOutdated(member: Member, passwordHash: string, password: string): Promise<void> {
    if (!this.#hasher.needsRehash(passwordHash)) return;
    try {
      this.#members.setPasswordHash(member.familyId, member.id, await this.#hasher.hash(password));
    } catch (error) {
      // The sign-in itself succeeded; the rehash waits for the next one.
      if (!(error instanceof PasswordHashingBusy)) throw error;
    }
  }
}
