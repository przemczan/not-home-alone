import { z } from "zod";
import { aiProviderKinds } from "./ai-provider.ts";
import { chatHistoryClearingSchema, chatHistoryClearingSizeSchema } from "./chat/routes.ts";
import { emailSendingFailures, mailServerSecurities } from "./email-settings.ts";
import { moduleKeySchema, permissionSchema } from "./modules.ts";
import { defineRoute } from "./route.ts";
import { secondFactorKinds, secondFactorMethods } from "./sign-in-methods.ts";
import { ssoProviderKinds } from "./sso-link.ts";
import { devOrReleaseVersionSchema, updateRunReasons } from "./updates.ts";
import { endedWebhookEventChoices, webhookEventChoices } from "./webhooks.ts";

/**
 * The security audit log (docs/accounts-and-access/decisions/0015-audit-log.md): security events
 * only, never what members do in modules.
 *
 * The rule for adding an event: add its `area.action` name to {@link auditEventTypes} and its details
 * schema to {@link auditEventSchemas}, as a strict object. A details schema never has a field for a
 * secret: no password, token, set-up link URL, or a username someone typed that no member has.
 */
export const auditEventTypes = [
  "sign-in.succeeded",
  "sign-in.failed",
  "sign-in.second-factor-failed",
  "sign-in.confirmed",
  "sign-in.rate-limited",
  "sign-in.account-locked",
  "sign-out",
  "session.ended",
  "app-sign-in.code-issued",
  "app-sign-in.code-reused",
  "setup-link.issued",
  "setup-link.used",
  "invitation.created",
  "invitation.revoked",
  "invitation.emailed",
  "invitation.accepted",
  "member.added",
  "member.admin-marked",
  "member.admin-unmarked",
  "member.disabled",
  "member.enabled",
  "member.removed",
  "member.sessions-ended",
  "member.profile-changed",
  "member.email-changed",
  "member.email-confirmation-requested",
  "member.avatar-changed",
  "member.permissions-changed",
  "password.one-time-set",
  "password.changed",
  "password.removed",
  "second-factor.added",
  "second-factor.removed",
  "passkey.renamed",
  "sso-provider.added",
  "sso-provider.changed",
  "sso-provider.removed",
  "sso-link.added",
  "sso-link.removed",
  "recovery-codes.generated",
  "recovery-code.used",
  "module.switched",
  "settings.changed",
  "admin.reset",
  "update.requested",
  "update.finished",
  "update.branch-switched",
  "location.history-deleted",
  "chat.history-cleared",
  "connection.made",
  "connection.changed",
  "connection.token-replaced",
  "connection.ended",
  "webhook.made",
  "webhook.changed",
  "webhook.secret-replaced",
  "webhook.ended",
] as const;
export type AuditEventType = (typeof auditEventTypes)[number];

/** An event type's part before the dot; an event with no dot is its own area. */
type AreaOf<Type extends string> = Type extends `${infer Area}.${string}` ? Area : Type;
export type AuditEventArea = AreaOf<AuditEventType>;

/** The areas of {@link auditEventTypes}; a type of a new area adds it here, which a test checks. */
export const auditEventAreas = [
  "sign-in",
  "sign-out",
  "session",
  "app-sign-in",
  "setup-link",
  "invitation",
  "member",
  "password",
  "second-factor",
  "passkey",
  "sso-provider",
  "sso-link",
  "recovery-codes",
  "recovery-code",
  "module",
  "settings",
  "admin",
  "update",
  "location",
  "chat",
  "connection",
  "webhook",
] as const satisfies readonly [AuditEventArea, ...AuditEventArea[]];

/** Whether an event type belongs to an area: its own name, or its part before the dot. */
export function isInAuditArea(type: AuditEventType, area: AuditEventArea): boolean {
  return type === area || type.startsWith(`${area}.`);
}

/**
 * Who did it: a signed-in `member`, a `server-command` run on the server's own machine (such as
 * `reset-admin`), or someone `anonymous`, such as a failed sign-in.
 */
export const auditActorKinds = ["member", "server-command", "anonymous"] as const;
export type AuditActorKind = (typeof auditActorKinds)[number];

/** `refused` is for a limit that stopped the attempt before it was tried. */
export const auditOutcomes = ["succeeded", "failed", "refused"] as const;
export type AuditOutcome = (typeof auditOutcomes)[number];

const noDetails = z.strictObject({}).describe("This event has no details.");

const setupLinkPurposeSchema = z
  .enum(["first-admin", "member", "admin-reset"])
  .describe(
    "What the set-up link sets up: the first admin, a member added beforehand, or an admin reset by the server's `reset-admin` command.",
  );

/** What `reset-admin` resets: the password, and the second factors once the admin has any. */
export const adminResetParts = ["password", "second-factor"] as const;
export type AdminResetPart = (typeof adminResetParts)[number];

const roleSchema = z.enum(["parent", "child"]).describe("A member's role: a Parent or a Child.");

const invitationIdSchema = z.string().describe("The invitation's id.");

const sessionsEndedSchema = z
  .number()
  .int()
  .nonnegative()
  .describe("How many sessions of the member ended with it.");

const fileSettingsValuesSchema = z
  .strictObject({
    sizeLimitBytes: z.number().int().describe("The largest file a member may upload, in bytes."),
    freeSpaceReserveBytes: z
      .number()
      .int()
      .describe("The free space uploads must leave on the data volume, in bytes."),
  })
  .describe("The file settings.");

const auditRetentionValuesSchema = z
  .strictObject({ days: z.number().int().describe("How many days entries are kept.") })
  .describe("The audit log's retention.");

const backupRetentionValuesSchema = z
  .strictObject({
    dailyAndManual: z.number().int().describe("How many daily and manual snapshots are kept."),
    preUpdate: z.number().int().describe("How many pre-update snapshots are kept."),
    preRestore: z.number().int().describe("How many pre-restore snapshots are kept."),
    archives: z.number().int().describe("How many copies off the server are kept."),
  })
  .describe("How many backups of each kind are kept.");

const familyValuesSchema = z
  .strictObject({
    name: z.string().nullable().describe("The family's name; null for none."),
    timeZone: z.string().describe("The family's time zone."),
  })
  .describe("The family's name and time zone.");

const emailValuesSchema = z
  .strictObject({
    host: z.string().nullable().describe("The mail server's host; null while email is off."),
    port: z.number().int().nullable().describe("The mail server's port; null while email is off."),
    security: z
      .enum(mailServerSecurities)
      .nullable()
      .describe("How the connection is secured; null while email is off."),
    username: z.string().nullable().describe("The username; null for none."),
    passwordSet: z.boolean().describe("Whether a password is saved; never the password itself."),
    senderAddress: z
      .string()
      .nullable()
      .describe("The address emails are sent from; null while email is off."),
    senderName: z.string().nullable().describe("The name emails are sent under; null for none."),
  })
  .describe("The email settings; every value null while email is off.");

const aiProviderValuesSchema = z
  .strictObject({
    kind: z.enum(aiProviderKinds).nullable().describe("The provider's kind; null for none."),
    on: z.boolean().describe("Whether it is on."),
    address: z.string().nullable().describe("Its base address; null for Claude or none."),
    homeNetwork: z.boolean().describe("Whether the address is in the home network."),
    keySet: z.boolean().describe("Whether a key is saved; never the key itself."),
    model: z.string().nullable().describe("The model; null for none."),
    calendar: z.boolean().describe("Whether it may suggest events."),
    shoppingList: z.boolean().describe("Whether it may suggest shopping items."),
    tasks: z.boolean().describe("Whether it may suggest tasks."),
    childrenMayUse: z.boolean().describe("Whether Children may use it."),
  })
  .describe("The AI provider's settings.");

const signInLimitsValuesSchema = z
  .strictObject({
    failuresPerMinute: z.number().int().describe("Failed sign-ins allowed per address a minute."),
    failuresPerHour: z.number().int().describe("Failed sign-ins allowed per address an hour."),
  })
  .describe("The per-address limits on failed sign-ins.");

const sessionLifetimesValuesSchema = z
  .strictObject({
    ownIdleMinutes: z.number().int().describe("On a member's own device, minutes unused."),
    ownMaxMinutes: z.number().int().describe("On a member's own device, minutes at most."),
    sharedIdleMinutes: z.number().int().describe("On a shared device, minutes unused."),
    sharedMaxMinutes: z.number().int().describe("On a shared device, minutes at most."),
  })
  .describe("How long sessions last.");

/** The profile fields a `member.profile-changed` entry names; the email has its own event. */
export const profileFields = [
  "displayName",
  "username",
  "language",
  "timeZone",
  "colour",
  "birthday",
] as const;
export type ProfileField = (typeof profileFields)[number];

const sessionIdSchema = z.string().describe("The session's id.");

const sharedDeviceSchema = z.boolean().describe("Whether the session is on a shared device.");

const secondFactorMethodSchema = z
  .enum(secondFactorMethods)
  .describe(
    "How the member answered the second-factor step: an authenticator app, a passkey or a recovery code.",
  );

const secondFactorDetails = z
  .strictObject({
    secondFactorId: z.string().describe("The second factor's id."),
    kind: z.enum(secondFactorKinds).describe("The kind of second factor."),
  })
  .describe("The second factor, never its secret, nor a passkey's credential id or public key.");

/** How a member signed in or joined: with a password, an SSO provider or a passkey. */
const signInMethodSchema = z
  .enum(["password", "sso", "passkey"])
  .describe("How the member signed in: a password, an SSO provider or a passkey.");

/**
 * How a session started: as {@link signInMethodSchema}, the native app swapping a one-time code, or
 * the native app with a phone Google account.
 */
const sessionSignInMethodSchema = z
  .enum(["password", "sso", "passkey", "app-code", "google-account"])
  .describe(
    "How the member signed in: a password, an SSO provider, a passkey, the native app's one-time code, or the native app with a phone Google account.",
  );

const ssoProviderIdSchema = z.string().describe("The SSO provider's id.");

/** The SSO provider fields a `sso-provider.changed` entry names; never their values. */
export const ssoProviderFields = ["name", "issuer", "clientId", "clientSecret", "enabled"] as const;
export type SsoProviderField = (typeof ssoProviderFields)[number];

/** Why an SSO sign-in failed, as a `sign-in.failed` entry's `reason`. */
export const ssoSignInFailureReasons = [
  "unknown-identity",
  "provider-disabled",
  "member-disabled",
  "flow-invalid",
  "provider-error",
] as const;

const ssoProviderDetails = z
  .strictObject({
    providerId: ssoProviderIdSchema,
    kind: z.enum(ssoProviderKinds).describe("The kind of provider."),
    name: z.string().describe("The provider's name."),
  })
  .describe("The SSO provider, never its client secret.");

const ssoLinkDetails = {
  linkId: z.string().describe("The linked sign-in's id."),
  providerId: ssoProviderIdSchema,
};

const assistantSettingsValuesSchema = z.strictObject({
  allowed: z.boolean().describe("Whether members may connect an assistant."),
  modules: z.array(moduleKeySchema).describe("The modules an assistant may be offered."),
});

const connectionDetails = {
  connectionId: z.string().describe("The connection's id."),
  kind: z
    .enum(["assistant", "integration-session"])
    .describe("An assistant or an integration session."),
  name: z.string().describe("The connection's name then."),
};

const connectionReachSchema = z
  .strictObject({
    name: z.string().describe("The connection's name."),
    modules: z
      .array(
        z
          .strictObject({ module: moduleKeySchema, permission: permissionSchema })
          .describe("One module and the permission on it."),
      )
      .describe("Its permission on each module it may be given."),
    sendNotifications: z.boolean().describe("Whether it may send notifications."),
    createTasks: z.boolean().describe("Whether it may create tasks."),
    knowWhoIsHome: z.boolean().describe("Whether it may know which ticked places members are at."),
    outsideCalendars: z
      .boolean()
      .optional()
      .describe("Whether an assistant also reads outside calendars; only for an assistant."),
  })
  .describe("The connection's name and what it may reach.");

const webhookDetails = {
  webhookId: z.string().describe("The webhook's id."),
  name: z.string().describe("The webhook's name then."),
};

const webhookSetupSchema = z
  .strictObject({
    name: z.string().describe("The webhook's name."),
    addressOrigin: z
      .string()
      .describe("Where its address leads, such as `https://example.com`, never the path."),
    inHomeNetwork: z.boolean().describe("Whether the address is in the home network."),
    events: z
      .array(z.enum([...webhookEventChoices, ...endedWebhookEventChoices]))
      .describe("The events it is sent."),
    on: z.boolean().describe("Whether it is sent events."),
  })
  .describe("How the webhook is set up.");

function settingChange<const Setting extends string, Values extends z.ZodObject>(
  setting: Setting,
  values: Values,
  description: string,
) {
  return z
    .strictObject({
      setting: z.literal(setting).describe("Which settings changed."),
      before: values.describe("The settings before the change."),
      after: values.describe("The settings after the change."),
    })
    .describe(description);
}

const settingsChangedDetails = z
  .discriminatedUnion("setting", [
    settingChange("files", fileSettingsValuesSchema, "The file settings changed."),
    settingChange("audit-retention", auditRetentionValuesSchema, "The retention changed."),
    settingChange("sign-in-limits", signInLimitsValuesSchema, "The sign-in limits changed."),
    settingChange(
      "session-lifetimes",
      sessionLifetimesValuesSchema,
      "The session lifetimes changed.",
    ),
    settingChange("family", familyValuesSchema, "The family's name or time zone changed."),
    settingChange("email", emailValuesSchema, "The email settings changed.").extend({
      passwordChanged: z
        .boolean()
        .describe("Whether a new password was saved, which the values alone can't show."),
    }),
    settingChange("ai-provider", aiProviderValuesSchema, "The AI provider changed.").extend({
      keyChanged: z
        .boolean()
        .describe("Whether a new key was saved, which the values alone can't show."),
    }),
    settingChange(
      "files-folder",
      z.strictObject({
        folder: z.string().describe("The folder the files are kept in from the next start."),
      }),
      "The files folder chosen for the next start changed.",
    ),
    settingChange(
      "backup-retention",
      backupRetentionValuesSchema,
      "How many backups are kept changed.",
    ),
    settingChange(
      "assistants",
      assistantSettingsValuesSchema,
      "Whether members may connect an assistant, or the modules offered, changed.",
    ),
  ])
  .describe("Which settings changed, and their values before and after.");

const updateVersions = {
  fromVersion: devOrReleaseVersionSchema.describe(
    "The version running when the update was asked for.",
  ),
  toVersion: devOrReleaseVersionSchema.describe("The version asked for."),
};

/** How an update run ended, as an `update.finished` entry's `result`. */
export const updateResults = ["succeeded", "rolled-back", "failed", "interrupted"] as const;
export type UpdateResult = (typeof updateResults)[number];

/** Each event type's details, as a strict object: a field not listed here is refused. */
export const auditEventSchemas = {
  "sign-in.succeeded": z
    .strictObject({
      sessionId: sessionIdSchema,
      sharedDevice: sharedDeviceSchema,
      secondFactor: secondFactorMethodSchema
        .optional()
        .describe("The second factor the sign-in was proved with, when the member has one."),
      method: sessionSignInMethodSchema
        .optional()
        .describe("How the member signed in; a password if left out."),
      providerId: ssoProviderIdSchema
        .optional()
        .describe("The SSO provider, for an SSO or phone Google account sign-in."),
    })
    .describe("The session the sign-in started."),
  "sign-in.failed": z
    .strictObject({
      method: sessionSignInMethodSchema
        .optional()
        .describe("How the sign-in was tried; a password if left out."),
      providerId: ssoProviderIdSchema
        .optional()
        .describe("The SSO provider, for an SSO or phone Google account sign-in."),
      reason: z
        .enum(ssoSignInFailureReasons)
        .optional()
        .describe(
          "Why an SSO or phone Google account sign-in failed, which the caller is never told: an identity linked to no member, a disabled provider or member, a flow or nonce that was unknown, used or expired, or the provider's refusal or error.",
        ),
    })
    .describe("The failed sign-in; never what was typed, nor the provider's code or token."),
  "sign-in.second-factor-failed": z
    .strictObject({
      method: secondFactorMethodSchema,
      challengeVoided: z
        .boolean()
        .describe("This was the 5th wrong code: the member starts again with their password."),
    })
    .describe("A wrong second-factor code at sign-in, never the code."),
  "sign-in.confirmed": z
    .strictObject({
      method: signInMethodSchema
        .optional()
        .describe("How the member confirmed; a password if left out."),
      providerId: ssoProviderIdSchema
        .optional()
        .describe("The SSO provider, for an SSO confirmation."),
    })
    .describe("How the member confirmed their sign-in."),
  "sign-in.rate-limited": z
    .strictObject({
      limit: z
        .enum(["address", "account-and-address"])
        .describe(
          "Which limit was hit: failed sign-ins from one address, or the delay after failures for one account from one address.",
        ),
      retryAfterSeconds: z
        .number()
        .int()
        .nonnegative()
        .describe("How long the caller was told to wait."),
    })
    .describe("The limit hit."),
  "sign-in.account-locked": z
    .strictObject({
      lockedUntil: z.iso.datetime().describe("When the account takes sign-ins again."),
    })
    .describe("How long the account is locked."),
  "sign-out": noDetails,
  "session.ended": z
    .discriminatedUnion("reason", [
      z
        .strictObject({
          reason: z.literal("ended-by-member").describe("The member ended one session."),
          sessionId: sessionIdSchema,
          sharedDevice: sharedDeviceSchema,
        })
        .describe("One session the member ended."),
      z
        .strictObject({
          reason: z.literal("ended-all").describe("The member ended every session of theirs."),
          count: z.number().int().nonnegative().describe("How many sessions ended."),
        })
        .describe("Every session of the member, ended at once."),
    ])
    .describe("Which session or sessions the member ended."),
  "app-sign-in.code-issued": z
    .strictObject({
      redirectUri: z.string().describe("The app link the code was sent to."),
    })
    .describe("A one-time code issued to the native app; never the code, nor its challenge."),
  "app-sign-in.code-reused": z
    .strictObject({
      sessionId: sessionIdSchema
        .nullable()
        .describe(
          "The app session the code had started, now ended; null when it had ended already.",
        ),
    })
    .describe(
      "A one-time code was swapped again, so it may have leaked: the session it started is ended. Never the code.",
    ),
  "setup-link.issued": z
    .strictObject({
      purpose: setupLinkPurposeSchema,
      reason: z
        .enum(["first-admin", "added", "reset"])
        .describe(
          "Why: the instance waits for its first admin, the member was just added, or their password is reset by a new link.",
        ),
      expiresAt: z.iso.datetime().describe("When the link stops working, if not used before."),
    })
    .describe("The set-up link issued, never its URL."),
  "setup-link.used": z.strictObject({ purpose: setupLinkPurposeSchema }).describe("The link used."),
  "invitation.created": z
    .strictObject({
      invitationId: invitationIdSchema,
      role: roleSchema,
      expiresAt: z.iso.datetime().describe("When the invitation stops working."),
    })
    .describe("The invitation made, never its link."),
  "invitation.revoked": z
    .strictObject({ invitationId: invitationIdSchema })
    .describe("The invitation revoked."),
  "invitation.emailed": z
    .strictObject({
      invitationId: invitationIdSchema,
      reason: z
        .enum(emailSendingFailures)
        .optional()
        .describe("Why the mail server didn't take the email, for a failed attempt."),
    })
    .describe(
      "The invitation sent by email, or an attempt that failed; never the address or the link.",
    ),
  "invitation.accepted": z
    .strictObject({
      invitationId: invitationIdSchema,
      role: roleSchema,
      method: signInMethodSchema
        .optional()
        .describe("How the new member joined; with a password if left out."),
      providerId: ssoProviderIdSchema.optional().describe("The SSO provider they joined with."),
    })
    .describe("The invitation used, and the role the new member joined with."),
  "member.added": z.strictObject({ role: roleSchema }).describe("The member added directly."),
  "member.admin-marked": noDetails,
  "member.admin-unmarked": z
    .strictObject({
      recoveryCodesDeleted: z
        .boolean()
        .optional()
        .describe(
          "The member's sign-in no longer asks for a second step, so their recovery codes were deleted, as for an admin whose only second factor was a passkey.",
        ),
    })
    .describe("The member is no longer an admin."),
  "member.disabled": z
    .strictObject({ sessionsEnded: sessionsEndedSchema })
    .describe("The member disabled, which ends every session of theirs."),
  "member.enabled": noDetails,
  "member.removed": z
    .strictObject({
      by: z
        .enum(["self", "manager"])
        .describe(
          "`self` when the member deleted their own account, `manager` when a Parent or an admin removed them.",
        ),
      sessionsEnded: sessionsEndedSchema,
      filesRemoved: z
        .number()
        .int()
        .nonnegative()
        .describe("How many of the member's private files were deleted, their avatar included."),
    })
    .describe(
      "The member left or was removed: their private items and files are deleted, and their sessions and sign-in methods ended.",
    ),
  "member.sessions-ended": z
    .strictObject({
      count: z.number().int().nonnegative().describe("How many sessions ended."),
    })
    .describe("Every session of the member, ended by a Parent or an admin."),
  "member.profile-changed": z
    .strictObject({
      fields: z
        .array(z.enum(profileFields))
        .min(1)
        .describe("The profile fields that changed; never their values, but for the username."),
      username: z
        .strictObject({
          before: z.string().describe("The username before the change."),
          after: z.string().describe("The username after the change."),
        })
        .optional()
        .describe("The username before and after, when it changed."),
    })
    .describe("The member's profile changed."),
  "member.email-changed": z
    .strictObject({
      change: z
        .enum(["added", "changed", "removed"])
        .describe(
          "Whether the member's confirmed email was added, changed or removed; never the address.",
        ),
      via: z
        .enum(["confirmation-link", "linked-account"])
        .optional()
        .describe(
          "How the new email was confirmed: by its link, or as a linked account's verified email; left out for a removal and for entries from before confirmation.",
        ),
    })
    .describe("The member's confirmed email changed."),
  "member.email-confirmation-requested": z
    .strictObject({
      sent: z
        .boolean()
        .describe(
          "Whether a confirmation link was sent; false while no mail server is set or when it didn't take the email.",
        ),
    })
    .describe(
      "The member typed an email to confirm, or asked for a new link; never the address or the link.",
    ),
  "member.avatar-changed": z
    .strictObject({
      change: z.enum(["set", "removed"]).describe("Whether a photo was set or removed."),
    })
    .describe("The member's avatar photo changed."),
  "member.permissions-changed": z
    .strictObject({
      changes: z
        .array(
          z
            .strictObject({
              module: moduleKeySchema,
              before: permissionSchema.describe("The member's permission before the change."),
              after: permissionSchema.describe("The member's permission after the change."),
            })
            .describe("One module's permission, before and after."),
        )
        .min(1)
        .describe("Each module whose permission changed."),
    })
    .describe("The member's permissions on modules changed."),
  "password.one-time-set": z
    .strictObject({ sessionsEnded: sessionsEndedSchema })
    .describe("A one-time password set for the member, never the password."),
  "password.changed": z
    .strictObject({
      reason: z
        .enum(["one-time-password-replaced", "changed"])
        .describe(
          "The member replaced the one-time password they signed in with, or changed their password in Account › Sign-in methods.",
        ),
      sessionsEnded: sessionsEndedSchema
        .optional()
        .describe("How many other sessions of the member ended with it."),
    })
    .describe("How the member changed their password, never the password."),
  "password.removed": noDetails,
  "second-factor.added": secondFactorDetails,
  "second-factor.removed": secondFactorDetails,
  "passkey.renamed": z
    .strictObject({
      secondFactorId: z.string().describe("The passkey's id, as a second factor's."),
    })
    .describe("The member renamed a passkey; never its names, credential id or public key."),
  "sso-provider.added": ssoProviderDetails,
  "sso-provider.changed": z
    .strictObject({
      providerId: ssoProviderIdSchema,
      kind: z.enum(ssoProviderKinds).describe("The kind of provider."),
      name: z.string().describe("The provider's name after the change."),
      fields: z
        .array(z.enum(ssoProviderFields))
        .min(1)
        .describe("The fields that changed; never their values."),
    })
    .describe("The SSO provider changed."),
  "sso-provider.removed": ssoProviderDetails,
  "sso-link.added": z
    .strictObject(ssoLinkDetails)
    .describe("An SSO sign-in linked to the member; never the provider's email."),
  "sso-link.removed": z
    .strictObject({
      ...ssoLinkDetails,
      byManager: z
        .boolean()
        .describe("A Parent or an admin unlinked it, rather than the member themselves."),
    })
    .describe("An SSO sign-in unlinked from the member."),
  "recovery-codes.generated": z
    .strictObject({
      reason: z
        .enum(["first-second-factor", "regenerated"])
        .describe("They came with the member's first second factor, or replaced the old ones."),
    })
    .describe("The member's 10 recovery codes were made, never the codes."),
  "recovery-code.used": z
    .strictObject({
      remaining: z
        .number()
        .int()
        .nonnegative()
        .describe("How many unused codes the member has left."),
    })
    .describe("A recovery code proved a sign-in, never the code."),
  "module.switched": z
    .strictObject({
      module: moduleKeySchema,
      on: z.boolean().describe("Whether the module was switched on or off."),
    })
    .describe("The module switched."),
  "settings.changed": settingsChangedDetails,
  "admin.reset": z
    .strictObject({
      reset: z
        .array(z.enum(adminResetParts))
        .min(1)
        .describe("What was reset: the password, and the second factor once the admin has one."),
      sessionsEnded: sessionsEndedSchema,
    })
    .describe(
      "A locked-out admin reset from the server: what was reset, and how many sessions ended. Never the link.",
    ),
  "update.requested": z
    .strictObject(updateVersions)
    .describe("An admin asked to install a newer release from Settings."),
  "update.finished": z
    .strictObject({
      ...updateVersions,
      result: z
        .enum(updateResults)
        .describe(
          "How the run ended: `succeeded`, `rolled-back` to the version before, `failed` before anything changed, or `interrupted` and never finished.",
        ),
      reason: z
        .enum(updateRunReasons)
        .nullable()
        .describe("Why it didn't succeed, as a reason code; null once it succeeded."),
    })
    .describe("An update from Settings ended."),
  "update.branch-switched": z
    .strictObject({
      fromBranch: z.string().describe("The branch the test instance was on."),
      toBranch: z.string().describe("The branch it switched to."),
    })
    .describe("An admin switched the branch a git-mode test instance builds."),
  "location.history-deleted": noDetails.describe(
    "A Parent deleted the location history of a Child who doesn't decide about their own location (docs/location/data.md#who-deletes-history).",
  ),
  "chat.history-cleared": chatHistoryClearingSizeSchema
    .extend({ clearing: chatHistoryClearingSchema })
    .describe(
      "An admin cleared chat history from every conversation: what, and how much it took (docs/chat/spec.md#clearing-chat-history).",
    ),
  "connection.made": z
    .strictObject({ ...connectionDetails, reach: connectionReachSchema })
    .describe("A connection made, never its token."),
  "connection.changed": z
    .strictObject({
      ...connectionDetails,
      before: connectionReachSchema,
      after: connectionReachSchema,
    })
    .describe("A connection's name, permissions or abilities changed."),
  "connection.token-replaced": z
    .strictObject(connectionDetails)
    .describe("An integration session got a new token, and the old one ended; never the token."),
  "connection.ended": z
    .strictObject(connectionDetails)
    .describe("A connection ended, its tokens and open sockets with it."),
  "webhook.made": z
    .strictObject({ ...webhookDetails, setup: webhookSetupSchema })
    .describe("A webhook made, never its secret."),
  "webhook.changed": z
    .strictObject({
      ...webhookDetails,
      before: webhookSetupSchema,
      after: webhookSetupSchema,
      addressChanged: z.boolean().describe("Whether the address changed, its path alone included."),
    })
    .describe("A webhook changed, or switched on or off by an admin."),
  "webhook.secret-replaced": z
    .strictObject(webhookDetails)
    .describe("A webhook got a new signing secret; never the secret."),
  "webhook.ended": z.strictObject(webhookDetails).describe("A webhook ended for good."),
} as const satisfies Record<AuditEventType, z.ZodType>;

/** An event's type and details, as {@link auditEventSchemas} has them. */
export type AuditEvent = {
  [Type in AuditEventType]: {
    readonly type: Type;
    readonly details: z.infer<(typeof auditEventSchemas)[Type]>;
  };
}[AuditEventType];

/** The details of one event type. */
export type AuditEventDetails<Type extends AuditEventType> = z.infer<
  (typeof auditEventSchemas)[Type]
>;

export const auditEventTypeSchema = z.enum(auditEventTypes).describe("The event's type.");
export const auditOutcomeSchema = z.enum(auditOutcomes).describe("How the attempt ended.");

const auditEntryBase = z.strictObject({
  id: z.string().describe("The entry's id."),
  at: z.iso.datetime().describe("When it happened."),
  actor: z
    .strictObject({
      kind: z
        .enum(auditActorKinds)
        .describe("Who did it: a member, a server command or anonymous."),
      memberId: z.string().nullable().describe("The member who did it, when a member did."),
    })
    .describe("Who did it."),
  targetMemberId: z
    .string()
    .nullable()
    .describe("The member it was done to, or null, such as for an unknown username."),
  outcome: auditOutcomeSchema,
  ip: z.string().nullable().describe("The client's address, when it came through the API."),
  userAgent: z
    .string()
    .nullable()
    .describe("The client's user agent, at most 512 characters, when it sent one."),
});

function entryOf<const Type extends AuditEventType>(type: Type) {
  return auditEntryBase
    .extend({
      type: z.literal(type).describe("The event's type."),
      details: auditEventSchemas[type],
    })
    .describe(`A ${type} entry.`);
}

type EntrySchemaOf<Type> = Type extends AuditEventType ? ReturnType<typeof entryOf<Type>> : never;

/** One entry schema per event type, in the list's order. */
type EntrySchemas<Types extends readonly AuditEventType[]> = {
  -readonly [Index in keyof Types]: EntrySchemaOf<Types[Index]>;
};

type AuditEntrySchemas = EntrySchemas<typeof auditEventTypes>;

export const auditEntrySchema = z
  .discriminatedUnion(
    "type",
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the map keeps the list's order, so each place holds its own type's schema.
    auditEventTypes.map((type) => entryOf(type)) as unknown as AuditEntrySchemas,
  )
  .describe("One security event.");

/** An entry as the API answers it. */
export type AuditEntry = z.infer<typeof auditEntrySchema>;

/** How many entries a page holds. */
export const AUDIT_LOG_PAGE_SIZE = 50;

const auditPageSchema = z
  .strictObject({
    entries: z.array(auditEntrySchema).describe("The entries, newest first."),
    nextCursor: z
      .string()
      .nullable()
      .describe("Pass as `cursor` for the next, older page; null when this is the last."),
  })
  .describe("A page of entries, newest first.");

export type AuditPage = z.infer<typeof auditPageSchema>;

const cursorSchema = z.string().max(200).describe("Where the page starts, from `nextCursor`.");

export const auditLogFilterSchema = z
  .strictObject({
    type: auditEventTypeSchema.optional(),
    area: z
      .enum(auditEventAreas)
      .optional()
      .describe("Only events of this area, such as `sign-in`."),
    memberId: z
      .string()
      .max(64)
      .optional()
      .describe("Only events this member did or was the target of."),
    outcome: auditOutcomeSchema.optional(),
    from: z.iso.datetime().optional().describe("Only events at or after this time."),
    to: z.iso.datetime().optional().describe("Only events before this time."),
    cursor: cursorSchema.optional(),
  })
  .describe("The filters, all optional, each narrowing the others.");

export type AuditLogFilter = z.infer<typeof auditLogFilterSchema>;

/** Reading the audit log: an admin all of it, each member their own sign-ins. */
export const auditLogRoutes = {
  listAuditLog: defineRoute({
    method: "get",
    path: "/api/v1/audit-log",
    operationId: "listAuditLog",
    description:
      "Lists the audit log's security events, newest first, a page at a time, with filters. Admins only.",
    access: "admin",
    request: { query: auditLogFilterSchema },
    responses: { 200: auditPageSchema },
  }),
  listOwnSignIns: defineRoute({
    method: "get",
    path: "/api/v1/account/sign-ins",
    operationId: "listOwnSignIns",
    description:
      "Lists the caller's own sign-ins, failed sign-ins and sign-outs, newest first, a page at a time.",
    access: "member",
    request: {
      query: z.strictObject({ cursor: cursorSchema.optional() }).describe("Which page."),
    },
    responses: { 200: auditPageSchema },
  }),
} as const;
