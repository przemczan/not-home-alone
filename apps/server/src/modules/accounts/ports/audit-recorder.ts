/** Where a request came from, as the audit log records it. */
export interface AuditOrigin {
  readonly ip: string | null;
  readonly userAgent: string | null;
}

type NoDetails = Record<string, never>;

type SetupLinkPurpose = "first-admin" | "member";

/**
 * The events accounts records, each with its details, as the contracts' `auditEventSchemas`
 * declare them; never a secret.
 */
export type AccountsAuditEvent =
  | {
      readonly type: "sign-in.succeeded";
      readonly details: { readonly sessionId: string; readonly sharedDevice: boolean };
    }
  | { readonly type: "sign-in.failed"; readonly details: NoDetails }
  | { readonly type: "sign-in.confirmed"; readonly details: NoDetails }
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
  | {
      readonly type: "setup-link.issued";
      readonly details: { readonly purpose: SetupLinkPurpose; readonly expiresAt: string };
    }
  | { readonly type: "setup-link.used"; readonly details: { readonly purpose: SetupLinkPurpose } };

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
