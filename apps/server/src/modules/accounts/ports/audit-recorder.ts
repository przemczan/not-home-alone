import type { EmailSendingFailure } from "../domain/errors.ts";
import type { ConnectionKind, ConnectionPermission } from "../domain/connection.ts";
import type { SsoProviderKind } from "../domain/sso.ts";

/** Where a request came from, as the audit log records it. */
export interface AuditOrigin {
  readonly ip: string | null;
  readonly userAgent: string | null;
}

type NoDetails = Record<string, never>;

type SetupLinkPurpose = "first-admin" | "member" | "admin-reset";

/** What `reset-admin` resets. */
export type AdminResetPart = "password" | "second-factor";

type Role = "parent" | "child";

type SecondFactorMethod = "totp" | "passkey" | "recovery-code";

interface SecondFactorDetails {
  readonly secondFactorId: string;
  readonly kind: "totp" | "passkey";
}

/** How a member signed in, confirmed or joined: a password when left out. */
interface SignInMethodDetails {
  readonly method?: "password" | "sso" | "passkey";
  /** The SSO provider, for an SSO sign-in. */
  readonly providerId?: string;
}

/**
 * How a session started: as {@link SignInMethodDetails}, the native app swapping a one-time code,
 * or the native app with a phone Google account.
 */
interface SessionSignInMethodDetails extends Omit<SignInMethodDetails, "method"> {
  readonly method?: SignInMethodDetails["method"] | "app-code" | "google-account";
}

/** Why an SSO or phone Google account sign-in failed; the caller is never told. */
export type SsoSignInFailureReason =
  "unknown-identity" | "provider-disabled" | "member-disabled" | "flow-invalid" | "provider-error";

/** The SSO provider fields a `sso-provider.changed` entry names; never their values. */
export type SsoProviderField = "name" | "issuer" | "clientId" | "clientSecret" | "enabled";

/** A connection's name and what it may reach, as its audit entries hold them. */
export interface ConnectionReach {
  readonly name: string;
  readonly modules: { readonly module: string; readonly permission: ConnectionPermission }[];
  readonly sendNotifications: boolean;
  readonly createTasks: boolean;
  readonly knowWhoIsHome: boolean;
  /** Only for an assistant. */
  readonly outsideCalendars?: boolean;
}

/** The assistant settings, as a `settings.changed` entry holds them. */
interface AssistantSettingsValues {
  readonly allowed: boolean;
  readonly modules: string[];
}

/** The connection of an audit entry; never its token. */
interface ConnectionDetails {
  readonly connectionId: string;
  readonly kind: ConnectionKind;
  readonly name: string;
}

interface SsoProviderDetails {
  readonly providerId: string;
  readonly kind: SsoProviderKind;
  readonly name: string;
}

/** Who removed a member: they themselves, leaving, or a Parent or an admin who manages them. */
export type MemberRemovedBy = "self" | "manager";

/** The profile fields a `member.profile-changed` entry names; never the email, which has its own. */
export type ProfileField =
  "displayName" | "username" | "language" | "timeZone" | "colour" | "birthday";

/**
 * The events accounts records, each with its details, as the contracts' `auditEventSchemas`
 * declare them; never a secret.
 */
export type AccountsAuditEvent =
  | {
      readonly type: "sign-in.succeeded";
      readonly details: SessionSignInMethodDetails & {
        readonly sessionId: string;
        readonly sharedDevice: boolean;
        readonly secondFactor?: SecondFactorMethod;
      };
    }
  | {
      readonly type: "sign-in.failed";
      readonly details: SessionSignInMethodDetails & { readonly reason?: SsoSignInFailureReason };
    }
  | {
      readonly type: "sign-in.second-factor-failed";
      readonly details: { readonly method: SecondFactorMethod; readonly challengeVoided: boolean };
    }
  | { readonly type: "sign-in.confirmed"; readonly details: SignInMethodDetails }
  | {
      readonly type: "sign-in.rate-limited";
      readonly details: {
        readonly limit: "address" | "account-and-address";
        readonly retryAfterSeconds: number;
      };
    }
  | { readonly type: "sign-in.account-locked"; readonly details: { readonly lockedUntil: string } }
  | { readonly type: "sign-out"; readonly details: NoDetails }
  | {
      readonly type: "session.ended";
      readonly details:
        | {
            readonly reason: "ended-by-member";
            readonly sessionId: string;
            readonly sharedDevice: boolean;
          }
        | { readonly reason: "ended-all"; readonly count: number };
    }
  | { readonly type: "app-sign-in.code-issued"; readonly details: { readonly redirectUri: string } }
  | {
      readonly type: "app-sign-in.code-reused";
      readonly details: { readonly sessionId: string | null };
    }
  | {
      readonly type: "setup-link.issued";
      readonly details: {
        readonly purpose: SetupLinkPurpose;
        readonly reason: "first-admin" | "added" | "reset";
        readonly expiresAt: string;
      };
    }
  | { readonly type: "setup-link.used"; readonly details: { readonly purpose: SetupLinkPurpose } }
  | {
      readonly type: "invitation.created";
      readonly details: {
        readonly invitationId: string;
        readonly role: Role;
        readonly expiresAt: string;
      };
    }
  | { readonly type: "invitation.revoked"; readonly details: { readonly invitationId: string } }
  | {
      readonly type: "invitation.emailed";
      /** The reason only for a failed attempt; never the address or the link. */
      readonly details: {
        readonly invitationId: string;
        readonly reason?: EmailSendingFailure;
      };
    }
  | {
      readonly type: "invitation.accepted";
      readonly details: SignInMethodDetails & {
        readonly invitationId: string;
        readonly role: Role;
      };
    }
  | { readonly type: "member.added"; readonly details: { readonly role: Role } }
  | { readonly type: "member.admin-marked"; readonly details: NoDetails }
  | {
      readonly type: "member.admin-unmarked";
      readonly details: { readonly recoveryCodesDeleted?: boolean };
    }
  | { readonly type: "member.disabled"; readonly details: { readonly sessionsEnded: number } }
  | { readonly type: "member.enabled"; readonly details: NoDetails }
  | {
      readonly type: "member.removed";
      readonly details: {
        /** Whether the member deleted their own account or someone who manages them removed them. */
        readonly by: MemberRemovedBy;
        readonly sessionsEnded: number;
        readonly filesRemoved: number;
      };
    }
  | { readonly type: "member.sessions-ended"; readonly details: { readonly count: number } }
  | {
      readonly type: "member.profile-changed";
      readonly details: {
        readonly fields: ProfileField[];
        readonly username?: { readonly before: string; readonly after: string };
      };
    }
  | {
      readonly type: "member.email-changed";
      /** How a new confirmed email was confirmed; left out for a removal. Never the address. */
      readonly details: {
        readonly change: "added" | "changed" | "removed";
        readonly via?: "confirmation-link" | "linked-account";
      };
    }
  | {
      readonly type: "member.email-confirmation-requested";
      /** Whether a link was sent; never the address or the link. */
      readonly details: { readonly sent: boolean };
    }
  | {
      readonly type: "member.avatar-changed";
      readonly details: { readonly change: "set" | "removed" };
    }
  | { readonly type: "password.one-time-set"; readonly details: { readonly sessionsEnded: number } }
  | {
      readonly type: "password.changed";
      readonly details: {
        readonly reason: "one-time-password-replaced" | "changed";
        readonly sessionsEnded?: number;
      };
    }
  | { readonly type: "password.removed"; readonly details: NoDetails }
  | { readonly type: "second-factor.added"; readonly details: SecondFactorDetails }
  | { readonly type: "second-factor.removed"; readonly details: SecondFactorDetails }
  | { readonly type: "passkey.renamed"; readonly details: { readonly secondFactorId: string } }
  | { readonly type: "sso-provider.added"; readonly details: SsoProviderDetails }
  | {
      readonly type: "sso-provider.changed";
      readonly details: SsoProviderDetails & { readonly fields: SsoProviderField[] };
    }
  | { readonly type: "sso-provider.removed"; readonly details: SsoProviderDetails }
  | {
      readonly type: "sso-link.added";
      readonly details: { readonly linkId: string; readonly providerId: string };
    }
  | {
      readonly type: "sso-link.removed";
      readonly details: {
        readonly linkId: string;
        readonly providerId: string;
        readonly byManager: boolean;
      };
    }
  | {
      readonly type: "recovery-codes.generated";
      readonly details: { readonly reason: "first-second-factor" | "regenerated" };
    }
  | { readonly type: "recovery-code.used"; readonly details: { readonly remaining: number } }
  | {
      readonly type: "connection.made";
      readonly details: ConnectionDetails & { readonly reach: ConnectionReach };
    }
  | {
      readonly type: "connection.changed";
      readonly details: ConnectionDetails & {
        readonly before: ConnectionReach;
        readonly after: ConnectionReach;
      };
    }
  | {
      readonly type: "connection.token-replaced" | "connection.ended";
      readonly details: ConnectionDetails;
    }
  | {
      readonly type: "settings.changed";
      readonly details: {
        readonly setting: "assistants";
        readonly before: AssistantSettingsValues;
        readonly after: AssistantSettingsValues;
      };
    }
  | {
      readonly type: "admin.reset";
      readonly details: { readonly reset: AdminResetPart[]; readonly sessionsEnded: number };
    };

/** Who did it. */
export type AuditActor =
  | { readonly kind: "member"; readonly memberId: string }
  | { readonly kind: "server-command" }
  | { readonly kind: "anonymous" };

/** An event to record: what happened, by whom, to whom, how it ended, and from where. */
export type NewAuditEntry = AccountsAuditEvent & {
  readonly actor: AuditActor;
  /** The member it was done to; null for an unknown username, never the username typed. */
  readonly targetMemberId: string | null;
  readonly outcome: "succeeded" | "failed" | "refused";
  readonly origin: AuditOrigin;
};

/**
 * Records accounts' security events in the audit log
 * (docs/accounts-and-access/decisions/0015-audit-log.md); `main` binds it to the platform's log.
 * Inside a transaction, the entry is part of it.
 */
export interface AuditRecorder {
  record(entry: NewAuditEntry): void;
}
