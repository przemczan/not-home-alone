import type {
  AuditEntry,
  AuditEvent,
  AuditEventType,
  AuditOutcome,
} from "@nothomealone/contracts";

/** Where a request came from, as the audit log records it. */
export interface AuditOrigin {
  readonly ip: string | null;
  readonly userAgent: string | null;
}

/** No origin: an event from the server's own machine, such as a server command. */
export const NO_AUDIT_ORIGIN: AuditOrigin = { ip: null, userAgent: null };

/** Who did it. */
export type AuditActor =
  | { readonly kind: "member"; readonly memberId: string }
  | { readonly kind: "server-command" }
  | { readonly kind: "anonymous" };

/** An event to record: what happened, by whom, to whom, how it ended, and from where. */
export type NewAuditEntry = AuditEvent & {
  readonly actor: AuditActor;
  /** The member it was done to; null for an unknown username, never the username typed. */
  readonly targetMemberId: string | null;
  readonly outcome: AuditOutcome;
  readonly origin: AuditOrigin;
};

/** Which entries a list answers; each filter narrows the others. */
export interface AuditLogFilter {
  readonly types?: readonly AuditEventType[];
  /** Only entries this member did or was the target of. */
  readonly memberId?: string;
  /** Only entries whose target is this member, whoever did them. */
  readonly targetMemberId?: string;
  readonly outcome?: AuditOutcome;
  /** Inclusive. */
  readonly from?: Date;
  /** Exclusive. */
  readonly to?: Date;
}

/** One page of entries, newest first. */
export interface AuditLogPage {
  /** As the API answers them. */
  readonly entries: AuditEntry[];
  /** Where the next, older page starts; null when this is the last. */
  readonly nextCursor: string | null;
}
