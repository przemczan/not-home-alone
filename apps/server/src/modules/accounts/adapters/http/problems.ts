import { problemTypes } from "@nothomealone/contracts";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import { MediaProcessingBusy } from "../../../../platform/media/index.ts";
import {
  AccountsError,
  AppSignInCodeInvalid,
  AppSignInRedirectInvalid,
  AssistantModuleNotOffered,
  AssistantSignInInvalid,
  AvatarUnusable,
  ConnectionNotFound,
  CreateTasksNeedsTasks,
  EmailConfirmationInvalid,
  EmailNotSet,
  EmailSendingFailed,
  EmailTaken,
  GoogleAccountSignInNotOffered,
  InvalidMemberDetails,
  InvitationHasNoEmail,
  InvitationInvalid,
  InvitationNotFound,
  LastAdmin,
  LastSecondFactor,
  LastSignInMethod,
  LinkedEmailUnusable,
  MemberNotFound,
  ModuleNotFound,
  NoPendingEmail,
  NotAllowed,
  PasskeyFailed,
  PasswordRejected,
  RecentSignInRequired,
  SecondFactorEnrolmentRequired,
  SecondFactorFailed,
  SecondFactorNotFound,
  SecondFactorRequired,
  SessionNotFound,
  SetupLinkInvalid,
  SignInChallengeInvalid,
  SignInFailed,
  SignInThrottled,
  SsoClientIdLocked,
  SsoIssuerLocked,
  SsoLinkNotFound,
  SsoProviderInUse,
  SsoProviderInvalid,
  SsoProviderNotFound,
  SsoProviderUnreachable,
  SsoTeamIdLocked,
  UsernameTaken,
} from "../../domain/errors.ts";
import { PasswordHashingBusy } from "../../ports/password-hasher.ts";
import { SsoDiscoveryFailedError } from "../../ports/sso-protocol.ts";

/** The problem answered for an accounts error; any other error is left as it is. */
export function problemOf(error: unknown): unknown {
  if (error instanceof PasswordHashingBusy || error instanceof MediaProcessingBusy) {
    return new HttpProblem(503, problemTypes.busy, {
      detail: error.message,
      headers: { "retry-after": String(error.retryAfterSeconds) },
    });
  }
  if (error instanceof SsoDiscoveryFailedError) {
    return new HttpProblem(422, problemTypes.ssoDiscoveryFailed, {
      detail:
        "The issuer's discovery document couldn't be read, or names another issuer. Check the issuer.",
    });
  }
  if (!(error instanceof AccountsError)) return error;
  if (error instanceof SignInFailed) return new HttpProblem(401, problemTypes.signInFailed);
  if (error instanceof SignInThrottled) {
    return new HttpProblem(429, problemTypes.rateLimited, {
      detail: error.message,
      headers: { "retry-after": String(error.retryAfterSeconds) },
    });
  }
  if (error instanceof AppSignInRedirectInvalid) {
    return new HttpProblem(400, problemTypes.appSignInRedirectInvalid, {
      detail: "This app link isn't one the server sends sign-in codes to.",
    });
  }
  if (error instanceof AppSignInCodeInvalid) {
    return new HttpProblem(400, problemTypes.appSignInCodeInvalid, {
      detail: "The code is unknown, used already or expired, or doesn't match. Sign in again.",
    });
  }
  if (error instanceof SecondFactorRequired) {
    return new HttpProblem(403, problemTypes.secondFactorRequired, {
      detail:
        "This account confirms sign-ins with a second factor. Sign in in the browser instead.",
    });
  }
  if (error instanceof GoogleAccountSignInNotOffered) {
    return new HttpProblem(404, problemTypes.notFound);
  }
  if (error instanceof SetupLinkInvalid) {
    return new HttpProblem(400, problemTypes.setupLinkInvalid, {
      detail: "The set-up link is unknown, used already or expired. Ask for a new one.",
    });
  }
  if (error instanceof InvitationInvalid) {
    return new HttpProblem(400, problemTypes.invitationInvalid, {
      detail: "The invitation is unknown, used already, expired or revoked. Ask for a new one.",
    });
  }
  if (error instanceof LastAdmin) {
    return new HttpProblem(409, problemTypes.lastAdmin, {
      detail: "The family needs at least one enabled admin. Mark another Parent as admin first.",
    });
  }
  if (error instanceof CreateTasksNeedsTasks) {
    return new HttpProblem(400, problemTypes.createTasksNeedsTasks, {
      detail: "Creating tasks needs view on Tasks.",
    });
  }
  if (error instanceof AssistantSignInInvalid) {
    return new HttpProblem(400, problemTypes.assistantSignInInvalid, { reasons: [error.reason] });
  }
  if (error instanceof AssistantModuleNotOffered) {
    return new HttpProblem(409, problemTypes.assistantModuleNotOffered, {
      detail: "A module ticked isn't on offer to this member. Read what is, and tick again.",
    });
  }
  if (
    error instanceof MemberNotFound ||
    error instanceof InvitationNotFound ||
    error instanceof ConnectionNotFound
  ) {
    return new HttpProblem(404, problemTypes.notFound);
  }
  if (error instanceof ModuleNotFound) {
    return new HttpProblem(404, problemTypes.moduleNotFound, { detail: error.message });
  }
  if (error instanceof UsernameTaken) return new HttpProblem(409, problemTypes.usernameTaken);
  if (error instanceof EmailTaken) return new HttpProblem(409, problemTypes.emailTaken);
  if (error instanceof EmailNotSet) {
    return new HttpProblem(409, problemTypes.emailNotSet, {
      detail: "No mail server is set; an admin sets one in Settings › Email.",
    });
  }
  if (error instanceof EmailSendingFailed) {
    return new HttpProblem(502, problemTypes.emailSendingFailed, { reasons: [error.reason] });
  }
  if (error instanceof EmailConfirmationInvalid) {
    return new HttpProblem(400, problemTypes.emailConfirmationInvalid, {
      reasons: [error.reason],
    });
  }
  if (error instanceof NoPendingEmail) return new HttpProblem(409, problemTypes.noPendingEmail);
  if (error instanceof LinkedEmailUnusable) {
    return new HttpProblem(409, problemTypes.linkedEmailUnusable);
  }
  if (error instanceof InvitationHasNoEmail) {
    return new HttpProblem(409, problemTypes.invitationHasNoEmail, {
      detail: "The invitation has no email to send it to; copy its link instead.",
    });
  }
  if (error instanceof AvatarUnusable) {
    return new HttpProblem(422, problemTypes.avatarUnusable, { reasons: error.reasons });
  }
  if (error instanceof PasswordRejected) {
    return new HttpProblem(422, problemTypes.passwordRejected, { reasons: error.reasons });
  }
  if (error instanceof InvalidMemberDetails) {
    return new HttpProblem(400, problemTypes.validationFailed, { reasons: [error.message] });
  }
  if (error instanceof SessionNotFound || error instanceof SecondFactorNotFound) {
    return new HttpProblem(404, problemTypes.notFound);
  }
  if (error instanceof SecondFactorFailed) {
    return new HttpProblem(error.duringSignIn ? 401 : 422, problemTypes.secondFactorFailed, {
      reasons: [error.reason],
    });
  }
  if (error instanceof PasskeyFailed) {
    return new HttpProblem(422, problemTypes.passkeyFailed, { reasons: [error.reason] });
  }
  if (error instanceof SignInChallengeInvalid) {
    return new HttpProblem(401, problemTypes.signInRequired, {
      detail: "The sign-in waiting for a code has ended. Sign in with your password again.",
    });
  }
  if (error instanceof LastSecondFactor) {
    return new HttpProblem(409, problemTypes.lastSecondFactor, {
      detail: "An admin keeps at least one second factor. Add another before removing this one.",
    });
  }
  if (error instanceof LastSignInMethod) {
    return new HttpProblem(409, problemTypes.lastSignInMethod, {
      detail: "This is your only way of signing in. Add another before removing it.",
    });
  }
  if (error instanceof SecondFactorEnrolmentRequired) {
    return new HttpProblem(403, problemTypes.secondFactorEnrolmentRequired, {
      detail:
        "Add a second factor and save your recovery codes in Account › Sign-in methods to act as an admin.",
    });
  }
  if (error instanceof SsoProviderNotFound || error instanceof SsoLinkNotFound) {
    return new HttpProblem(404, problemTypes.notFound);
  }
  if (error instanceof SsoProviderInvalid) {
    return new HttpProblem(422, problemTypes.validationFailed, { reasons: [error.message] });
  }
  if (error instanceof SsoProviderInUse) {
    return new HttpProblem(409, problemTypes.ssoProviderInUse, {
      detail: "Sign-ins are linked to this provider. Disable it instead of removing it.",
    });
  }
  if (error instanceof SsoIssuerLocked) {
    return new HttpProblem(409, problemTypes.ssoIssuerLocked, {
      detail: "Sign-ins are linked to this provider, and they match on its issuer.",
    });
  }
  if (error instanceof SsoClientIdLocked) {
    return new HttpProblem(409, problemTypes.ssoClientIdLocked, {
      detail: "Sign-ins are linked to this provider, and their identities belong to its client ID.",
    });
  }
  if (error instanceof SsoTeamIdLocked) {
    return new HttpProblem(409, problemTypes.ssoTeamIdLocked, {
      detail: "Sign-ins are linked to this provider, and their identities belong to its team.",
    });
  }
  if (error instanceof SsoProviderUnreachable) {
    return new HttpProblem(502, problemTypes.ssoDiscoveryFailed, {
      detail: "The provider could not be reached. Try again later.",
    });
  }
  if (error instanceof NotAllowed) return new HttpProblem(403, problemTypes.forbidden);
  if (error instanceof RecentSignInRequired) {
    return new HttpProblem(403, problemTypes.recentSignInRequired);
  }
  return error;
}

/** Runs a handler's work, answering an accounts error with its problem. */
export async function answeringProblems<Result>(
  work: () => Result | Promise<Result>,
): Promise<Result> {
  try {
    return await work();
  } catch (error) {
    throw problemOf(error);
  }
}
