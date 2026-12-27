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

/** The invitation has no email to send it to. */
export class InvitationHasNoEmail extends AccountsError {
  override readonly name = "InvitationHasNoEmail";
}

/** No mail server is set, so nothing can be sent by email. */
export class EmailNotSet extends AccountsError {
  override readonly name = "EmailNotSet";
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

/** Another member of the instance confirmed the email already. */
export class EmailTaken extends AccountsError {
  override readonly name = "EmailTaken";
}

/**
 * Why an email confirmation link can't confirm, as the contracts' `emailConfirmationRefusals`
 * name them.
 */
export type EmailConfirmationRefusal = "unknown" | "used" | "expired";

/**
 * The email confirmation link can't confirm
 * (docs/accounts-and-access/decisions/0027-confirmed-email.md).
 */
export class EmailConfirmationInvalid extends AccountsError {
  override readonly name = "EmailConfirmationInvalid";
  readonly reason: EmailConfirmationRefusal;

  constructor(reason: EmailConfirmationRefusal) {
    super(`The email confirmation link can't confirm: ${reason}`);
    this.reason = reason;
  }
}

/** The member has no email waiting to be confirmed. */
export class NoPendingEmail extends AccountsError {
  override readonly name = "NoPendingEmail";
}

/** The linked sign-in has no email, or its provider didn't mark it verified. */
export class LinkedEmailUnusable extends AccountsError {
  override readonly name = "LinkedEmailUnusable";
}

/**
 * Why the mail server didn't take an email: it couldn't be reached, it refused the sign-in, or it
 * refused the email or its address.
 */
export type EmailSendingFailure = "connection-failed" | "authentication-failed" | "rejected";

/** The mail server didn't take the email; what it was for stays as it was before sending. */
export class EmailSendingFailed extends AccountsError {
  override readonly name = "EmailSendingFailed";
  readonly reason: EmailSendingFailure;

  constructor(reason: EmailSendingFailure) {
    super(`The mail server didn't take the email: ${reason}`);
    this.reason = reason;
  }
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

/**
 * Why a second-factor code was refused, as the contracts' `secondFactorFailures` name them: a code
 * wrong, used already or of another time, or an enrolment that expired or was never this member's.
 */
export type SecondFactorFailure = "wrong-code" | "enrolment-expired";

/** A sign-in's code, or an enrolment's first code, was refused. */
export class SecondFactorFailed extends AccountsError {
  override readonly name = "SecondFactorFailed";
  readonly reason: SecondFactorFailure;
  /** Whether it was a sign-in's code (401) rather than an enrolment's (422). */
  readonly duringSignIn: boolean;

  constructor(reason: SecondFactorFailure, options: { readonly duringSignIn: boolean }) {
    super(`The code is refused: ${reason}`);
    this.reason = reason;
    this.duringSignIn = options.duringSignIn;
  }
}

/**
 * Why a passkey was refused while adding it, at set-up, on joining or confirming, as the contracts'
 * `passkeyFailures` name them.
 */
export type PasskeyFailure =
  | "challenge-invalid"
  | "verification-failed"
  | "unknown-passkey"
  | "sign-count-went-back"
  | "already-added"
  | "too-many-passkeys";

/** A passkey was refused (0003); signing in with one fails as {@link SignInFailed} instead. */
export class PasskeyFailed extends AccountsError {
  override readonly name = "PasskeyFailed";
  readonly reason: PasskeyFailure;

  constructor(reason: PasskeyFailure) {
    super(`The passkey is refused: ${reason}`);
    this.reason = reason;
  }
}

/** No live sign-in challenge: none, expired, used, or void after 5 wrong codes. */
export class SignInChallengeInvalid extends AccountsError {
  override readonly name = "SignInChallengeInvalid";
}

/** An admin's last second factor can't be removed (0003). */
export class LastSecondFactor extends AccountsError {
  override readonly name = "LastSecondFactor";
}

/** A member's last sign-in method can't be removed (0001). */
export class LastSignInMethod extends AccountsError {
  override readonly name = "LastSignInMethod";
}

/** A member marked admin acts as an admin only once they have a second factor (0003). */
export class SecondFactorEnrolmentRequired extends AccountsError {
  override readonly name = "SecondFactorEnrolmentRequired";
}

/** No second factor of the caller has this id. */
export class SecondFactorNotFound extends AccountsError {
  override readonly name = "SecondFactorNotFound";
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

/** No SSO provider of the family has this id, or, where an enabled one is needed, it is disabled. */
export class SsoProviderNotFound extends AccountsError {
  override readonly name = "SsoProviderNotFound";
}

/** An SSO provider's settings are refused: the message says why, for the admin. */
export class SsoProviderInvalid extends AccountsError {
  override readonly name = "SsoProviderInvalid";
}

/** The SSO provider has linked sign-ins, so it can't be removed; it can be disabled. */
export class SsoProviderInUse extends AccountsError {
  override readonly name = "SsoProviderInUse";
}

/** The SSO provider has linked sign-ins, which match on its issuer, so the issuer can't change. */
export class SsoIssuerLocked extends AccountsError {
  override readonly name = "SsoIssuerLocked";
}

/**
 * The SSO provider has linked sign-ins, and its subjects are scoped to its client ID, so the client
 * ID can't change.
 */
export class SsoClientIdLocked extends AccountsError {
  override readonly name = "SsoClientIdLocked";
}

/** Sign-ins are linked to the Apple provider, whose subjects belong to its team (0030). */
export class SsoTeamIdLocked extends AccountsError {
  override readonly name = "SsoTeamIdLocked";
}

/** No SSO sign-in of the member has this id. */
export class SsoLinkNotFound extends AccountsError {
  override readonly name = "SsoLinkNotFound";
}

/** The SSO provider couldn't be reached to start a flow, as when its discovery fails. */
export class SsoProviderUnreachable extends AccountsError {
  override readonly name = "SsoProviderUnreachable";
}

/** The app link isn't one the server sends app sign-in codes to. */
export class AppSignInRedirectInvalid extends AccountsError {
  override readonly name = "AppSignInRedirectInvalid";
}

/**
 * An app sign-in code can't be swapped: unknown, expired or used, or its verifier or link is wrong,
 * all alike, so no answer tells which.
 */
export class AppSignInCodeInvalid extends AccountsError {
  override readonly name = "AppSignInCodeInvalid";
}

/**
 * Phone Google account sign-in isn't offered: the publisher's Google client isn't set, or the
 * family has no enabled Google provider.
 */
export class GoogleAccountSignInNotOffered extends AccountsError {
  override readonly name = "GoogleAccountSignInNotOffered";
}

/**
 * The phone Google account's member must confirm with a second factor, which the app's Google
 * account sign-in has no step for, so the app signs in in the browser instead.
 */
export class SecondFactorRequired extends AccountsError {
  override readonly name = "SecondFactorRequired";
}

/** No connection of the family has this id, it has ended, or the change isn't for its kind. */
export class ConnectionNotFound extends AccountsError {
  override readonly name = "ConnectionNotFound";
}

/** An integration session may create tasks only with view on Tasks. */
export class CreateTasksNeedsTasks extends AccountsError {
  override readonly name = "CreateTasksNeedsTasks";
}

/**
 * Why an app's request to connect as an assistant can't be trusted, as the contracts'
 * `assistantSignInInvalidReasons` name them.
 */
export type AssistantSignInInvalidReason =
  "unknown-app" | "app-details-unusable" | "way-back-not-registered" | "another-resource";

/** The app's request can't be trusted, so the member must not be sent back to it. */
export class AssistantSignInInvalid extends AccountsError {
  override readonly name = "AssistantSignInInvalid";
  readonly reason: AssistantSignInInvalidReason;

  constructor(reason: AssistantSignInInvalidReason) {
    super();
    this.reason = reason;
  }
}

/** A module ticked for an assistant isn't on offer to the member. */
export class AssistantModuleNotOffered extends AccountsError {
  override readonly name = "AssistantModuleNotOffered";
}

/** Why an app gets no tokens, in OAuth's words (RFC 6749 §5.2, RFC 8707). */
export type AssistantTokenRefusal = "invalid_client" | "invalid_grant" | "invalid_target";

/** An app's code or refresh token gets it no tokens. */
export class AssistantTokenRefused extends AccountsError {
  override readonly name = "AssistantTokenRefused";
  readonly reason: AssistantTokenRefusal;

  constructor(reason: AssistantTokenRefusal) {
    super();
    this.reason = reason;
  }
}
