import type { ModulePlatform } from "../../../../platform/modules/index.ts";
import type { ClearingSize, HistoryClearing } from "../../domain/history-clearing.ts";
import type { ChatAudit, RequestOrigin } from "../../ports/chat-audit.ts";

/** Records chat's events in the platform's security audit log. */
export class PlatformChatAudit implements ChatAudit {
  readonly #audit: ModulePlatform["audit"];

  constructor(audit: ModulePlatform["audit"]) {
    this.#audit = audit;
  }

  historyCleared({
    adminId,
    clearing,
    size,
    origin,
  }: {
    readonly adminId: string;
    readonly clearing: HistoryClearing;
    readonly size: ClearingSize;
    readonly origin: RequestOrigin;
  }): void {
    this.#audit.record({
      type: "chat.history-cleared",
      details: { clearing, ...size },
      actor: { kind: "member", memberId: adminId },
      targetMemberId: null,
      outcome: "succeeded",
      origin,
    });
  }
}
