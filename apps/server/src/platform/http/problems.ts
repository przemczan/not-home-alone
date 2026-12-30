import {
  problemMediaType,
  problemTypes,
  type Problem,
  type ProblemType,
} from "@nothomealone/contracts";
import type { FastifyReply } from "fastify";

const titles: Record<ProblemType, string> = {
  [problemTypes.badRequest]: "Bad request",
  [problemTypes.validationFailed]: "The request is not valid",
  [problemTypes.notFound]: "Not found",
  [problemTypes.methodNotAllowed]: "Method not allowed",
  [problemTypes.payloadTooLarge]: "The request body is too large",
  [problemTypes.unsupportedMediaType]: "Unsupported media type",
  [problemTypes.internalError]: "Internal server error",
  [problemTypes.serviceUnavailable]: "Service unavailable",
  [problemTypes.rateLimited]: "Too many requests",
  [problemTypes.busy]: "The server is busy",
  [problemTypes.signInFailed]: "The username or password is not right",
  [problemTypes.signInRequired]: "Sign in first",
  [problemTypes.forbidden]: "Not allowed",
  [problemTypes.recentSignInRequired]: "Confirm your password first",
  [problemTypes.setupLinkInvalid]: "The set-up link is not valid",
  [problemTypes.usernameTaken]: "The username is taken",
  [problemTypes.emailTaken]: "The email is taken",
  [problemTypes.avatarUnusable]: "The photo can't be an avatar",
  [problemTypes.invitationInvalid]: "The invitation is not valid",
  [problemTypes.lastAdmin]: "The family needs at least one admin",
  [problemTypes.passwordChangeRequired]: "Set a new password first",
  [problemTypes.passwordRejected]: "The password is not allowed",
  [problemTypes.moduleNotFound]: "No such module",
  [problemTypes.moduleSwitchedOff]: "The module is switched off",
  [problemTypes.moduleRequiresModule]: "The module needs another module on",
  [problemTypes.modulePermissionTooLow]: "Your permission on the module is too low",
  [problemTypes.uploadTooLarge]: "The file is too large",
  [problemTypes.storageNearlyFull]: "The storage is nearly full",
  [problemTypes.uploadOffsetMismatch]: "The upload is at another offset",
  [problemTypes.uploadExpired]: "The upload has expired",
  [problemTypes.tusVersionUnsupported]: "Unsupported tus version",
  [problemTypes.rangeNotSatisfiable]: "The range is not satisfiable",
  [problemTypes.apiVersionRetired]: "The API version is retired",
  [problemTypes.secondFactorFailed]: "The code is not right",
  [problemTypes.lastSecondFactor]: "An admin keeps at least one second factor",
  [problemTypes.lastSignInMethod]: "A member keeps at least one way of signing in",
  [problemTypes.passkeyFailed]: "The passkey was refused",
  [problemTypes.secondFactorEnrolmentRequired]: "Add a second factor first",
  [problemTypes.ssoProviderInUse]: "The provider has linked sign-ins",
  [problemTypes.ssoIssuerLocked]: "The provider's issuer can't change while sign-ins are linked",
  [problemTypes.ssoClientIdLocked]:
    "The provider's client ID can't change while sign-ins are linked",
  [problemTypes.ssoTeamIdLocked]: "The provider's Team ID can't change while sign-ins are linked",
  [problemTypes.ssoDiscoveryFailed]: "The provider's discovery failed",
  [problemTypes.listArchived]: "The list is archived",
  [problemTypes.pushNotOnSharedDevice]: "Push isn't offered on a shared device",
  [problemTypes.pushServiceNotAllowed]: "The push service is not allowed",
  [problemTypes.notificationTypeNotFound]: "No such notification type",
  [problemTypes.notificationEmailUnavailable]: "Notifications can't be emailed to you now",
  [problemTypes.assigneeNotAllowed]: "The task can't be given to this member",
  [problemTypes.taskStateChanged]: "The task changed",
  [problemTypes.pointsNeedRewards]: "Points need the rewards module",
  [problemTypes.notEnoughPoints]: "Not enough points",
  [problemTypes.rewardSwitchedOff]: "The reward is switched off",
  [problemTypes.purchaseAlreadyDecided]: "The purchase was already decided",
  [problemTypes.unknownMention]: "The comment mentions someone who isn't a member",
  [problemTypes.eventEndsBeforeStart]: "The event ends before it starts",
  [problemTypes.repeatNotOnStart]: "The repeat doesn't fall on the event's start",
  [problemTypes.birthYearNotAllowed]: "The year of birth isn't allowed on this event",
  [problemTypes.participantNotAllowed]: "The member can't take part in the event",
  [problemTypes.eventAlreadyShared]: "The event is shared already",
  [problemTypes.outsideCalendarLinkNotAllowed]: "The calendar's link can't be used",
  [problemTypes.tooManyOutsideCalendars]: "The family has the most outside calendars it can",
  [problemTypes.backupBusy]: "A backup is already running",
  [problemTypes.backupFailed]: "The backup failed",
  [problemTypes.updateInProgress]: "An update is already running",
  [problemTypes.updateNotNewer]: "The release is not newer than the one running",
  [problemTypes.updatesUnavailable]: "Updates can't be installed from Settings",
  [problemTypes.releaseCheckOff]: "The release check is off",
  [problemTypes.updateNotLatest]: "Only the latest release can be installed",
  [problemTypes.updateSameCommit]: "The branch's latest commit is the one running",
  [problemTypes.branchMigrationsMissing]: "The branch lacks migrations the database ran",
  [problemTypes.branchSwitchFailed]: "The branch couldn't be switched to",
  [problemTypes.noteSavedSince]: "The note was saved since you opened it",
  [problemTypes.documentChangedSince]: "The document changed since you opened it",
  [problemTypes.conversationClosed]: "The conversation takes no new messages",
  [problemTypes.pollClosed]: "The poll takes no more votes",
  [problemTypes.appSignInRedirectInvalid]: "The app link is not allowed",
  [problemTypes.appSignInCodeInvalid]: "The sign-in code is not valid",
  [problemTypes.secondFactorRequired]: "Sign in in the browser to confirm with a second factor",
  [problemTypes.emailNotSet]: "Email is off: no mail server is set",
  [problemTypes.invitationHasNoEmail]: "The invitation has no email",
  [problemTypes.emailSendingFailed]: "The mail server didn't take the email",
  [problemTypes.emailConfirmationInvalid]: "The email confirmation link is not valid",
  [problemTypes.noPendingEmail]: "No email is waiting to be confirmed",
  [problemTypes.linkedEmailUnusable]: "The linked account's email can't be used",
  [problemTypes.mobileAppOnly]: "Only the mobile app may do this",
  [problemTypes.locationMemberNotAllowed]: "The location can't be shared with this member",
  [problemTypes.childWithoutControl]: "A Parent decides about this Child's location",
  [problemTypes.sharedDevice]: "This can't be done from a shared device",
  [problemTypes.locationOff]: "The member's location is paused or off",
  [problemTypes.tooManyReminders]: "The member has the most reminders they can set",
  [problemTypes.notSharedWithYou]: "This member doesn't share their location with you",
  [problemTypes.noMapFile]: "The map isn't set up yet",
  [problemTypes.notEnoughSpace]: "There isn't enough free space for this map",
  [problemTypes.mapDownloadRunning]: "A map download is running already",
  [problemTypes.mapSourceUnavailable]: "The map can't be downloaded now",
  [problemTypes.addressSearchUnavailable]: "The map's address search can't be reached now",
  [problemTypes.noPhoneToReach]: "The member's phone can't be asked now",
  [problemTypes.notForConnections]: "This route isn't for connections",
  [problemTypes.connectionAbilityNeeded]: "The connection hasn't been given this ability",
  [problemTypes.createTasksNeedsTasks]: "Creating tasks needs view on Tasks",
  [problemTypes.webhookNotFound]: "There is no such webhook",
  [problemTypes.tooManyWebhooks]: "The family has as many webhooks as it may",
  [problemTypes.webhookAddressNotAllowed]: "The webhook can't have this address",
  [problemTypes.assistantSignInInvalid]: "The assistant's request can't be trusted",
  [problemTypes.assistantModuleNotOffered]: "The module isn't on offer to an assistant",
  [problemTypes.aiProviderOff]: "No AI provider is on",
  [problemTypes.aiProviderChanged]: "The AI provider has changed",
  [problemTypes.aiProviderNotTested]: "The AI provider hasn't passed a test yet",
  [problemTypes.aiProviderNotAnswering]: "The AI provider isn't answering",
  [problemTypes.aiProviderNeedsAdmin]: "The AI provider needs an admin's attention",
  [problemTypes.aiAnswerNotUsable]: "The AI provider's answer can't be used",
  [problemTypes.filesFolderRefused]: "The folder can't be the files folder",
};

export interface ProblemDetails {
  /** What went wrong this time, in English. */
  readonly detail?: string;
  /** Every reason the request was refused. */
  readonly reasons?: readonly string[];
}

export interface HttpProblemOptions extends ProblemDetails {
  /** Response headers sent with the problem, such as `Retry-After`. */
  readonly headers?: Readonly<Record<string, string>>;
}

/** Builds a problem body with its type's title. */
export function problem(status: number, type: ProblemType, details: ProblemDetails = {}): Problem {
  return {
    type,
    title: titles[type],
    status,
    ...(details.detail === undefined ? {} : { detail: details.detail }),
    ...(details.reasons === undefined ? {} : { reasons: [...details.reasons] }),
  };
}

/** An error that becomes exactly this problem+json answer; thrown from hooks and handlers. */
export class HttpProblem extends Error {
  override readonly name = "HttpProblem";
  readonly status: number;
  readonly type: ProblemType;
  readonly title: string;
  readonly detail: string | undefined;
  readonly reasons: readonly string[] | undefined;
  readonly headers: Readonly<Record<string, string>>;

  constructor(status: number, type: ProblemType, options: HttpProblemOptions = {}) {
    super(options.detail ?? titles[type]);
    this.status = status;
    this.type = type;
    this.title = titles[type];
    this.detail = options.detail;
    this.reasons = options.reasons;
    this.headers = options.headers ?? {};
  }

  toProblem(): Problem {
    return problem(this.status, this.type, {
      ...(this.detail === undefined ? {} : { detail: this.detail }),
      ...(this.reasons === undefined ? {} : { reasons: this.reasons }),
    });
  }
}

/** Sends a problem already serialized, so no route's response schema applies to it. */
export function sendProblem(reply: FastifyReply, body: Problem): FastifyReply {
  return reply.code(body.status).type(problemMediaType).send(JSON.stringify(body));
}
