import type { AuditEventDetails } from "@nothomealone/contracts";
import { auditOriginOf, type RequestContext } from "../http/request-context.ts";
import type { AuditLog } from "./audit-log.ts";

export type SettingsChange = AuditEventDetails<"settings.changed">;

/**
 * Records an admin's change of settings as one `settings.changed` entry, with the values before and
 * after; saving the same values again changes nothing, so it records nothing, unless it saved a new
 * password or key, which the values show only as set.
 */
export function recordSettingsChange(
  auditLog: Pick<AuditLog, "record">,
  context: RequestContext,
  change: SettingsChange,
): void {
  if (context.caller === null) throw new Error("A settings change ran without a caller");
  const secretChanged =
    (change.setting === "email" && change.passwordChanged) ||
    (change.setting === "ai-provider" && change.keyChanged);
  if (!secretChanged && sameValues(change.before, change.after)) return;
  auditLog.record({
    type: "settings.changed",
    details: change,
    actor: { kind: "member", memberId: context.caller.memberId },
    targetMemberId: null,
    outcome: "succeeded",
    origin: auditOriginOf(context),
  });
}

function sameValues(before: object, after: object): boolean {
  const afterValues = new Map(Object.entries(after));
  return Object.entries(before).every(([name, value]) => afterValues.get(name) === value);
}
