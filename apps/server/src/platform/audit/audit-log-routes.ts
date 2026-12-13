import {
  auditEventTypes,
  auditLogRoutes,
  isInAuditArea,
  problemTypes,
  type AuditEventType,
} from "@nothomealone/contracts";
import { HttpProblem } from "../http/problems.ts";
import { handle, type RouteHandlers } from "../http/routes.ts";
import type { AuditLogFilter, AuditLogPage } from "./audit-entry.ts";
import { InvalidAuditCursorError, type AuditLog } from "./audit-log.ts";

/** A member's own sign-ins on their account: every `sign-in.*` entry, and `sign-out`. */
const ownSignInTypes: readonly AuditEventType[] = auditEventTypes.filter(
  (type) => isInAuditArea(type, "sign-in") || type === "sign-out",
);

/** The handlers of the audit log's routes: an admin reads it all, each member their own sign-ins. */
export function createAuditLogHandlers(auditLog: AuditLog): RouteHandlers {
  return {
    ...handle(auditLogRoutes.listAuditLog, ({ query }) => {
      const { area } = query;
      const types =
        query.type === undefined
          ? area === undefined
            ? undefined
            : auditEventTypes.filter((type) => isInAuditArea(type, area))
          : [query.type];
      const filter: AuditLogFilter = {
        ...(types === undefined ? {} : { types }),
        ...(query.memberId === undefined ? {} : { memberId: query.memberId }),
        ...(query.outcome === undefined ? {} : { outcome: query.outcome }),
        ...(query.from === undefined ? {} : { from: new Date(query.from) }),
        ...(query.to === undefined ? {} : { to: new Date(query.to) }),
      };
      return { status: 200, body: pageOf(auditLog, filter, query.cursor) };
    }),
    ...handle(auditLogRoutes.listOwnSignIns, ({ query }, context) => {
      if (context.caller === null) throw new Error("A member route ran without a caller");
      const filter: AuditLogFilter = {
        types: ownSignInTypes,
        targetMemberId: context.caller.memberId,
      };
      return { status: 200, body: pageOf(auditLog, filter, query.cursor) };
    }),
  };
}

function pageOf(auditLog: AuditLog, filter: AuditLogFilter, cursor?: string): AuditLogPage {
  try {
    return auditLog.list(filter, cursor);
  } catch (error) {
    if (!(error instanceof InvalidAuditCursorError)) throw error;
    throw new HttpProblem(400, problemTypes.badRequest, { detail: error.message });
  }
}
