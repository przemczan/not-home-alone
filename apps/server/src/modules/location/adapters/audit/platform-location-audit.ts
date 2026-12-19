import type { ModulePlatform } from "../../../../platform/modules/index.ts";
import type { LocationAudit, RequestOrigin } from "../../ports/location-audit.ts";

/** Records location's events in the platform's security audit log. */
export class PlatformLocationAudit implements LocationAudit {
  readonly #audit: ModulePlatform["audit"];

  constructor(audit: ModulePlatform["audit"]) {
    this.#audit = audit;
  }

  childHistoryDeleted(deletion: {
    readonly parentId: string;
    readonly childId: string;
    readonly origin: RequestOrigin;
  }): void {
    this.#audit.record({
      type: "location.history-deleted",
      details: {},
      actor: { kind: "member", memberId: deletion.parentId },
      targetMemberId: deletion.childId,
      outcome: "succeeded",
      origin: deletion.origin,
    });
  }
}
