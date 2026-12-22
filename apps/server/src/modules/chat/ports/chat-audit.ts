import type { ClearingSize, HistoryClearing } from "../domain/history-clearing.ts";

/** Where a request came from, as the audit log records it. */
export interface RequestOrigin {
  readonly ip: string | null;
  readonly userAgent: string | null;
}

/** The events of chat the family's security audit log records. */
export interface ChatAudit {
  /** An admin cleared chat history; part of the caller's transaction. */
  historyCleared(clearing: {
    readonly adminId: string;
    readonly clearing: HistoryClearing;
    readonly size: ClearingSize;
    readonly origin: RequestOrigin;
  }): void;
}
