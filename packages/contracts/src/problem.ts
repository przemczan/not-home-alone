import { z } from "zod";

/** Stable problem types (RFC 9457 `type`), which clients map to their own wording. */
export const problemTypes = {
  badRequest: "/problems/bad-request",
  validationFailed: "/problems/validation-failed",
  notFound: "/problems/not-found",
  methodNotAllowed: "/problems/method-not-allowed",
  payloadTooLarge: "/problems/payload-too-large",
  unsupportedMediaType: "/problems/unsupported-media-type",
  internalError: "/problems/internal-error",
  serviceUnavailable: "/problems/service-unavailable",
  /** Too many requests from one address; the answer says when to try again in `Retry-After`. */
  rateLimited: "/problems/rate-limited",
  /** The server is too busy to check a password now; `Retry-After` says when to try again. */
  busy: "/problems/busy",
  /** A sign-in failed, whatever the reason, so no answer tells which usernames exist. */
  signInFailed: "/problems/sign-in-failed",
  signInRequired: "/problems/sign-in-required",
  /** The member is signed in but may not do this. */
  forbidden: "/problems/forbidden",
  /** The member must confirm their password first (`POST /api/v1/session/confirm`). */
  recentSignInRequired: "/problems/recent-sign-in-required",
  /** The set-up link is unknown, used or expired. */
  setupLinkInvalid: "/problems/setup-link-invalid",
  usernameTaken: "/problems/username-taken",
  /** Another member of the instance already uses the email. */
  emailTaken: "/problems/email-taken",
  /** The photo can't become an avatar; `reasons` holds why, from `avatarRefusals`. */
  avatarUnusable: "/problems/avatar-unusable",
  /** The invitation is unknown, used, expired or revoked. */
  invitationInvalid: "/problems/invitation-invalid",
  /** The change would leave the family without an admin; there is always at least one. */
  lastAdmin: "/problems/last-admin",
  /**
   * The member signed in with a one-time password and must replace it first
   * (`POST /api/v1/account/one-time-password/replace`).
   */
  passwordChangeRequired: "/problems/password-change-required",
  /** A new password breaks the password rules; `reasons` holds each, from `passwordRejections`. */
  passwordRejected: "/problems/password-rejected",
  /** No module has this key. */
  moduleNotFound: "/problems/module-not-found",
  /** The route's module is switched off for the instance; it answers again once switched on. */
  moduleSwitchedOff: "/problems/module-switched-off",
  /**
   * The module can't go on while a module it requires is off; `reasons` holds the keys of those
   * modules (docs/modules/decisions/0016-required-modules.md). Answered with 409.
   */
  moduleRequiresModule: "/problems/module-requires-module",
  /** The member's permission on the route's module is none, or view on a route that needs edit. */
  modulePermissionTooLow: "/problems/module-permission-too-low",
  /**
   * The upload is larger than the instance's file size limit, which `detail` names, or sent more
   * bytes than it declared; an upload refused mid-way is discarded.
   */
  uploadTooLarge: "/problems/upload-too-large",
  /**
   * The upload would take the data volume's free space under the reserve the admin keeps for the
   * database and backups (docs/chat/decisions/0003-file-size-and-free-space-reserve.md).
   */
  storageNearlyFull: "/problems/storage-nearly-full",
  /** An upload's chunk doesn't start where the upload stands; a tus HEAD says where it does. */
  uploadOffsetMismatch: "/problems/upload-offset-mismatch",
  /** The upload wasn't finished within 24 hours of its start and is gone; start a new one. */
  uploadExpired: "/problems/upload-expired",
  /** The request's `Tus-Resumable` isn't the one tus version served, which `Tus-Version` names. */
  tusVersionUnsupported: "/problems/tus-version-unsupported",
  /** The `Range` starts past the file's end; `Content-Range: bytes *\/<size>` gives its size. */
  rangeNotSatisfiable: "/problems/range-not-satisfiable",
  /**
   * The request's API version is retired: no route of it answers any more. `GET /api/meta` names
   * the versions the server speaks; an app tells the member to update it.
   */
  apiVersionRetired: "/problems/api-version-retired",
  /**
   * A second-factor code was refused; `reasons` holds why, from `secondFactorFailures`. At sign-in
   * it is 401, and the 5th wrong code voids the challenge, answering `sign-in-required` instead; at
   * enrolment it is 422.
   */
  secondFactorFailed: "/problems/second-factor-failed",
  /** An admin's last second factor can't be removed. */
  lastSecondFactor: "/problems/last-second-factor",
  /** A member's last way of signing in can't be removed. */
  lastSignInMethod: "/problems/last-sign-in-method",
  /**
   * A passkey was refused while adding it, at set-up or on joining, or no passkey can confirm the
   * sign-in; `reasons` holds why, from `passkeyFailures`. Signing in with one fails as
   * `sign-in-failed` instead, so no answer tells which passkeys exist.
   */
  passkeyFailed: "/problems/passkey-failed",
  /**
   * The member is marked admin but has no second factor, so may not act as an admin until they
   * add one in Account › Sign-in methods.
   */
  secondFactorEnrolmentRequired: "/problems/second-factor-enrolment-required",
  /** The SSO provider has linked sign-ins, so it can't be removed; disable it instead. */
  ssoProviderInUse: "/problems/sso-provider-in-use",
  /** The SSO provider has linked sign-ins, so its issuer can't change. */
  ssoIssuerLocked: "/problems/sso-issuer-locked",
  /**
   * The SSO provider has linked sign-ins and its subjects are scoped to its client ID (Facebook,
   * Microsoft), so its client ID can't change.
   */
  ssoClientIdLocked: "/problems/sso-client-id-locked",
  /**
   * Sign-ins are linked to the Apple provider, whose subjects are scoped to the developer team, so
   * its Team ID can't change.
   */
  ssoTeamIdLocked: "/problems/sso-team-id-locked",
  /** Discovery at the issuer failed, or its document names another issuer. */
  ssoDiscoveryFailed: "/problems/sso-discovery-failed",
  /** The app link isn't one the server sends app sign-in codes to (`appSignInRedirectUris`). */
  appSignInRedirectInvalid: "/problems/app-sign-in-redirect-invalid",
  /**
   * The app sign-in code can't be swapped: unknown, expired or used, or the verifier or link is
   * wrong, all alike.
   */
  appSignInCodeInvalid: "/problems/app-sign-in-code-invalid",
  /**
   * The phone Google account belongs to a member who must confirm with a second factor, so the app
   * signs in in the browser instead. Answered with 403.
   */
  secondFactorRequired: "/problems/second-factor-required",
  /**
   * The shopping list is archived, so its items and name can't change until it is restored; an
   * offline change refused with it is dropped.
   */
  listArchived: "/problems/list-archived",
  /**
   * Push isn't offered on a shared device, as its text would show on the lock screen of a device
   * other people use; push stays off there.
   */
  pushNotOnSharedDevice: "/problems/push-not-on-shared-device",
  /**
   * The subscription's address isn't one the server sends to: a browser's must be https on a known
   * push service, the mobile app's https on the default port at a public address
   * (docs/notifications/decisions/0008-mobile-app-push.md).
   */
  pushServiceNotAllowed: "/problems/push-service-not-allowed",
  /** No notification type has this name, or the caller may not receive it now. */
  notificationTypeNotFound: "/problems/notification-type-not-found",
  /**
   * Email can't be turned on for a notification type: no mail server is set, or the caller has no
   * confirmed email; `reasons` holds which, one of `NotificationEmailUnavailability`. Answered
   * with 409.
   */
  notificationEmailUnavailable: "/problems/notification-email-unavailable",
  /**
   * A task can't be given to this member: they have none on tasks, were removed or are unknown, or
   * the task is private, so stays given to its owner. Answered with 422.
   */
  assigneeNotAllowed: "/problems/assignee-not-allowed",
  /**
   * The task isn't in the state the action needs: approving or sending back a task that isn't
   * waiting for approval, undoing an open task, or changing a done task's points. Answered with 409.
   */
  taskStateChanged: "/problems/task-state-changed",
  /**
   * A task can't have points above 0 while the rewards module is off, as nothing would add them
   * (docs/rewards/spec.md). Answered with 409.
   */
  pointsNeedRewards: "/problems/points-need-rewards",
  /** The reward costs more than the buyer's points total. Answered with 409. */
  notEnoughPoints: "/problems/not-enough-points",
  /** The reward is switched off, so nobody may buy it. Answered with 409. */
  rewardSwitchedOff: "/problems/reward-switched-off",
  /** The purchase was already given or turned down, most often by another Parent. Answered with 409. */
  purchaseAlreadyDecided: "/problems/purchase-already-decided",
  /** A comment mentions a member id that isn't of the family. Answered with 422. */
  unknownMention: "/problems/unknown-mention",
  /** The event's end is before its start. Answered with 400. */
  eventEndsBeforeStart: "/problems/event-ends-before-start",
  /**
   * A repeat doesn't fall on the event's start: a weekly rule's weekdays leave out the start's, or
   * a monthly rule's day isn't the start's, which the iCal feed needs. Answered with 400.
   */
  repeatNotOnStart: "/problems/repeat-not-on-start",
  /**
   * A year of birth on an event that isn't a birthday, or one before 1900 or after the year the
   * event starts. Answered with 400.
   */
  birthYearNotAllowed: "/problems/birth-year-not-allowed",
  /**
   * A member can't take part in the event: they have none on the calendar, were removed or are
   * unknown, or the event is private, where only its owner takes part. Answered with 400.
   */
  participantNotAllowed: "/problems/participant-not-allowed",
  /** The event is shared already; a shared event stays shared. Answered with 400. */
  eventAlreadyShared: "/problems/event-already-shared",
  /**
   * An outside calendar's link isn't one the server fetches: not `https://` or `webcal://`, with a
   * user name, password or port in it, or `http://` to a host no admin listed. Answered with 400.
   */
  outsideCalendarLinkNotAllowed: "/problems/outside-calendar-link-not-allowed",
  /** The family has the most outside calendars it can. Answered with 409. */
  tooManyOutsideCalendars: "/problems/too-many-outside-calendars",
  /** Another backup is running, by the daily run or the `backup` command; one runs at a time. */
  backupBusy: "/problems/backup-busy",
  /** The snapshot couldn't be taken; the server's log says why, and Settings › Backups the reason. */
  backupFailed: "/problems/backup-failed",
  /** An update run is active; one runs at a time. */
  updateInProgress: "/problems/update-in-progress",
  /** The release asked for isn't newer than the one running; only a newer one is installed. */
  updateNotNewer: "/problems/update-not-newer",
  /**
   * Updates can't be installed from Settings: switched off on the server, `UPDATE_CHECK=false`, or
   * an install that doesn't support it, such as the container image.
   */
  updatesUnavailable: "/problems/updates-unavailable",
  /** The release check is off by `UPDATE_CHECK=false`; nothing asks GitHub. */
  releaseCheckOff: "/problems/release-check-off",
  /** Only the latest release the check found can be installed from Settings. */
  updateNotLatest: "/problems/update-not-latest",
  /** In git mode: the branch's latest commit is the one running, so there is nothing to build. */
  updateSameCommit: "/problems/update-same-commit",
  /**
   * In git mode: the branch asked for lacks a migration the database ran, so its build couldn't
   * open the database. Main is refused the same way while it lacks a branch's unreleased one.
   */
  branchMigrationsMissing: "/problems/branch-migrations-missing",
  /** In git mode: the branch couldn't be fetched, or isn't one the instance may switch to. */
  branchSwitchFailed: "/problems/branch-switch-failed",
  /**
   * The note's title and text were saved since the version the save started from; nothing was
   * saved. The client reads the note again to show the newer title and text.
   */
  noteSavedSince: "/problems/note-saved-since",
  /**
   * The document was edited or renewed since the version the caller started from; nothing was
   * saved. `reasons` holds the version it is now. Answered with 409.
   */
  documentChangedSince: "/problems/document-changed-since",
  /**
   * The conversation takes no new messages: a direct message whose other member was removed. It
   * stays readable, and its authors may still edit and delete their messages. Answered with 409.
   */
  conversationClosed: "/problems/conversation-closed",
  /** A chat poll is closed, so it takes no votes. Answered with 409. */
  pollClosed: "/problems/poll-closed",
  /** No mail server is set, so email is off; an admin sets one in Settings › Email. Answered with 409. */
  emailNotSet: "/problems/email-not-set",
  /** The invitation has no email to send it to; its link is copied instead. Answered with 409. */
  invitationHasNoEmail: "/problems/invitation-has-no-email",
  /**
   * The mail server didn't take the email; `reasons` holds why, one of `emailSendingFailures`.
   * Answered with 502.
   */
  emailSendingFailed: "/problems/email-sending-failed",
  /**
   * The email confirmation link can't confirm; `reasons` holds why, one of
   * `emailConfirmationRefusals`. Answered with 400.
   */
  emailConfirmationInvalid: "/problems/email-confirmation-invalid",
  /** The member has no email waiting to be confirmed. Answered with 409. */
  noPendingEmail: "/problems/no-pending-email",
  /**
   * The linked account's email can't become the account email: it has none, or its provider didn't
   * mark it verified. Answered with 409.
   */
  linkedEmailUnusable: "/problems/linked-email-unusable",
  /**
   * The route takes only a session the native app signed in with, never a browser's
   * (docs/location/api.md#who-may-call). Answered with 403.
   */
  mobileAppOnly: "/problems/mobile-app-only",
  /**
   * A member picked to share a location with or to send check-ins to can't be: they have none on
   * location, were removed or are unknown, or are the caller. Answered with 422.
   */
  locationMemberNotAllowed: "/problems/location-member-not-allowed",
  /**
   * A Child without "Decides about their own location" can't pause or stop sharing; a Parent
   * stops it by the Child's permission (docs/location/decisions/0002-child-control-and-consent.md).
   * They always share, so can't switch their location on for their own reminders either.
   * Answered with 403.
   */
  childWithoutControl: "/problems/child-without-control",
  /**
   * A session signed in as a shared device can't switch a location's sharing on, nor share it with
   * anyone new (docs/location/android.md#the-location-service), nor switch their location on for
   * their own reminders. Answered with 403.
   */
  sharedDevice: "/problems/shared-device",
  /**
   * The member's location is Paused or Off, and turning it on this way would show them to people
   * they weren't asked about (docs/location/decisions/0012-one-location-switch.md#the-api).
   * Answered with 409.
   */
  locationOff: "/problems/location-off",
  /** The member has the most reminders at a place set that they can. Answered with 409. */
  tooManyReminders: "/problems/too-many-reminders",
  /**
   * The member doesn't share their location with the caller now, so their history isn't the
   * caller's to see (docs/location/api.md#who-may-call). Answered with 403.
   */
  notSharedWithYou: "/problems/not-shared-with-you",
  /**
   * "Locate now" has no phone to ask: the member has no device signed in to the mobile app with
   * push on, so the position updates when their phone next sends
   * (docs/location/decisions/0007-live-position-and-locate-now.md). Answered with 409.
   */
  noPhoneToReach: "/problems/no-phone-to-reach",
  /**
   * The family has no map file yet, so there are no tiles to serve; an admin picks an area first
   * (docs/location/maps.md#the-map-file). Answered with 404.
   */
  noMapFile: "/problems/no-map-file",
  /**
   * The map area asked for would leave less free space on the data volume than the upload reserve
   * (docs/location/maps.md#the-map-file). Answered with 409.
   */
  notEnoughSpace: "/problems/not-enough-space",
  /** A map download is running already; one runs at a time. Answered with 409. */
  mapDownloadRunning: "/problems/map-download-running",
  /**
   * No map build fits this release's map style, or the place it is downloaded from can't be
   * reached (docs/location/maps.md#where-the-map-comes-from). Answered with 502.
   */
  mapSourceUnavailable: "/problems/map-source-unavailable",
  /**
   * The hosted map's own address search can't be reached, refuses the family's key, or there is no
   * key (docs/location/maps.md#address-search). Answered with 502.
   */
  addressSearchUnavailable: "/problems/address-search-unavailable",
  /**
   * The route doesn't take a connection's token, only a member's session
   * (docs/integrations/api.md#which-routes-a-connection-may-call). Answered with 403.
   */
  notForConnections: "/problems/not-for-connections",
  /**
   * The route needs an ability an admin hasn't given the connection, such as "Know which places members are at"
   * (docs/integrations/api.md#which-routes-a-connection-may-call). Answered with 403.
   */
  connectionAbilityNeeded: "/problems/connection-ability-needed",
  /** A connection may create tasks only with view on Tasks. Answered with 400. */
  createTasksNeedsTasks: "/problems/create-tasks-needs-tasks",
  /** No webhook has this id. Answered with 404. */
  webhookNotFound: "/problems/webhook-not-found",
  /** The family has as many webhooks as it may. Answered with 409. */
  tooManyWebhooks: "/problems/too-many-webhooks",
  /**
   * A webhook's address is `http://` outside the home network, or holds a user name or password
   * (docs/integrations/webhooks.md#addresses). Answered with 422.
   */
  webhookAddressNotAllowed: "/problems/webhook-address-not-allowed",
  /**
   * An app's request to connect as an assistant can't be trusted, so the member isn't sent back to
   * it; `reasons` holds why, from `assistantSignInInvalidReasons`. Answered with 400.
   */
  assistantSignInInvalid: "/problems/assistant-sign-in-invalid",
  /** A module ticked for an assistant isn't on offer to the member. Answered with 409. */
  assistantModuleNotOffered: "/problems/assistant-module-not-offered",
  /** No AI provider is on. Answered with 409. */
  aiProviderOff: "/problems/ai-provider-off",
  /**
   * A sentence would go to someone other than the member was told, so it wasn't sent. Answered with
   * 409.
   */
  aiProviderChanged: "/problems/ai-provider-changed",
  /** Turning the AI provider on needs a passed test of the same connection. Answered with 409. */
  aiProviderNotTested: "/problems/ai-provider-not-tested",
  /** The AI provider can't be reached, is busy or took too long. Answered with 502. */
  aiProviderNotAnswering: "/problems/ai-provider-not-answering",
  /** The AI provider refuses calls until an admin does something. Answered with 502. */
  aiProviderNeedsAdmin: "/problems/ai-provider-needs-admin",
  /** The AI provider's answer was cut, refused or makes no sense. Answered with 502. */
  aiAnswerNotUsable: "/problems/ai-answer-not-usable",
  /**
   * The folder can't be the files folder; `reasons` holds why, from `filesFolderRefusals`
   * (docs/architecture/decisions/0008-file-storage.md). Answered with 422.
   */
  filesFolderRefused: "/problems/files-folder-refused",
} as const;

/**
 * Why an app's request to connect as an assistant is refused, as an `assistant-sign-in-invalid`
 * problem's `reasons`: no app has this id, its metadata document couldn't be read or isn't
 * acceptable, the way back isn't one it registered, or it asks for another server.
 */
export const assistantSignInInvalidReasons = [
  "unknown-app",
  "app-details-unusable",
  "way-back-not-registered",
  "another-resource",
] as const;
export type AssistantSignInInvalidReason = (typeof assistantSignInInvalidReasons)[number];

/**
 * Why an email confirmation link can't confirm, as an `email-confirmation-invalid` problem's
 * `reasons`: no link has this token, it was used or a newer link voided it, or its 24 hours passed.
 */
export const emailConfirmationRefusals = ["unknown", "used", "expired"] as const;
export type EmailConfirmationRefusal = (typeof emailConfirmationRefusals)[number];

/** Why a new password is refused, as a `password-rejected` problem's `reasons`. */
export const passwordRejections = ["too-short", "too-long", "breached", "unchanged"] as const;
export type PasswordRejection = (typeof passwordRejections)[number];

/**
 * Why a photo can't become an avatar, as an `avatar-unusable` problem's `reasons`: it isn't a
 * finished upload of the caller's, isn't a JPEG, PNG or WebP image, or has more than 40 megapixels.
 */
export const avatarRefusals = ["not-own-upload", "unsupported-type", "too-many-pixels"] as const;
export type AvatarRefusal = (typeof avatarRefusals)[number];

export type ProblemType = (typeof problemTypes)[keyof typeof problemTypes];

export const problemMediaType = "application/problem+json";

/** An `application/problem+json` body. It never holds a stack trace or a file-system path. */
export const problemSchema = z
  .strictObject({
    type: z.string().describe("The problem's stable type, one of the `/problems/…` paths."),
    title: z.string().describe("A short summary of the problem type, in English."),
    status: z.number().int().min(400).max(599).describe("The HTTP status code."),
    detail: z.string().optional().describe("What went wrong this time, in English."),
    reasons: z
      .array(z.string())
      .optional()
      .describe("Every reason the request was refused, so a client can show them all at once."),
  })
  .describe("An error, as RFC 9457 problem details.");

export type Problem = z.infer<typeof problemSchema>;
