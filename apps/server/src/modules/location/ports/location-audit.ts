/** Where a request came from, as the audit log records it. */
export interface RequestOrigin {
  readonly ip: string | null;
  readonly userAgent: string | null;
}

/** The events of location the family's security audit log records (docs/location/data.md). */
export interface LocationAudit {
  /** A Parent deleted the history of a Child without control; part of the caller's transaction. */
  childHistoryDeleted(deletion: {
    readonly parentId: string;
    readonly childId: string;
    readonly origin: RequestOrigin;
  }): void;
}
