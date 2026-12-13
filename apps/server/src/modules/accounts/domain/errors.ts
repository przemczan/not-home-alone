import type { PasswordRejection } from "./password-rules.ts";

/** An accounts rule refused the request; the HTTP adapter maps each kind to its problem. */
export abstract class AccountsError extends Error {}

/** Every failed sign-in, whatever the reason, so no answer tells which usernames exist. */
export class SignInFailed extends AccountsError {
  override readonly name = "SignInFailed";
}

/**
 * A sign-in limit refused the attempt before its password was checked
 * (docs/accounts-and-access/decisions/0019-sign-in-rate-limits.md). Every limit is answered the
 * same way, so no answer tells a locked account from a busy address.
 */
export class SignInThrottled extends AccountsError {
  override readonly name = "SignInThrottled";
  readonly retryAfterSeconds: number;

  constructor(retryAfterMs: number) {
    super("Too many sign-in attempts. Try again later.");
    this.retryAfterSeconds = Math.max(1, Math.ceil(retryAfterMs / 1000));
  }
}

export class SetupLinkInvalid extends AccountsError {
  override readonly name = "SetupLinkInvalid";
}

export class AdminAlreadyExists extends AccountsError {
  override readonly name = "AdminAlreadyExists";
  constructor() {
    super("An admin exists already; an admin adds every other member.");
  }
}

/**
 * `reset-admin` names no enabled admin: an unknown username, a member who isn't an admin, or a
 * disabled admin, which an enabled admin enables first.
 */
export class NotAnAdmin extends AccountsError {
  override readonly name = "NotAnAdmin";
}

export class InvitationInvalid extends AccountsError {
  override readonly name = "InvitationInvalid";
}

/** The change would leave the family without an admin (0010: there is always at least one). */
export class LastAdmin extends AccountsError {
  override readonly name = "LastAdmin";
}

/** No member of the family has this id. */
export class MemberNotFound extends AccountsError {
  override readonly name = "MemberNotFound";
}

/** No open invitation of the family has this id. */
export class InvitationNotFound extends AccountsError {
  override readonly name = "InvitationNotFound";
}

export class UsernameTaken extends AccountsError {
  override readonly name = "UsernameTaken";
}

export class PasswordRejected extends AccountsError {
  override readonly name = "PasswordRejected";
  readonly reasons: readonly PasswordRejection[];

  constructor(reasons: readonly PasswordRejection[]) {
    super(`The password is refused: ${reasons.join(", ")}`);
    this.reasons = reasons;
  }
}

export class InvalidMemberDetails extends AccountsError {
  override readonly name = "InvalidMemberDetails";
}

/** The member may not do this with their role. */
export class NotAllowed extends AccountsError {
  override readonly name = "NotAllowed";
}

export class RecentSignInRequired extends AccountsError {
  override readonly name = "RecentSignInRequired";
}

/** No session of the caller has this id: unknown, ended already, or another member's. */
export class SessionNotFound extends AccountsError {
  override readonly name = "SessionNotFound";
}

/** Another member of the instance uses the email already. */
export class EmailTaken extends AccountsError {
  override readonly name = "EmailTaken";
}

/**
 * Why a photo can't become an avatar
 * (docs/accounts-and-access/decisions/0013-profile-and-avatar.md), as the contracts'
 * `avatarRefusals` name them.
 */
export type AvatarRefusal = "not-own-upload" | "unsupported-type" | "too-many-pixels";

export class AvatarUnusable extends AccountsError {
  override readonly name = "AvatarUnusable";
  readonly reasons: readonly AvatarRefusal[];

  constructor(reasons: readonly AvatarRefusal[]) {
    super(`The photo can't become an avatar: ${reasons.join(", ")}`);
    this.reasons = reasons;
  }
}

/** A permission was given for a module the instance doesn't have. */
export class ModuleNotFound extends AccountsError {
  override readonly name = "ModuleNotFound";
  readonly moduleKeys: readonly string[];

  constructor(moduleKeys: readonly string[]) {
    super(`No module has the key ${moduleKeys.join(", ")}.`);
    this.moduleKeys = moduleKeys;
  }
}
