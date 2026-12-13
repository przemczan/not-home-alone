import { DomainEvent } from "../events/domain-event.ts";
import type { Permission } from "./module-definition.ts";

/**
 * A member's permission on a module changed
 * (docs/accounts-and-access/decisions/0011-permissions-and-item-ownership.md), published once the
 * change is saved; `occurredAt` is when. Live updates tell the member, so their open screens follow.
 */
export class MemberPermissionChanged extends DomainEvent {
  /** The member whose permission changed. */
  readonly memberId: string;
  readonly moduleKey: string;
  /** Their permission on the module now. */
  readonly permission: Permission;
  /** The Parent or admin who changed it. */
  readonly byMemberId: string;

  constructor(details: {
    readonly memberId: string;
    readonly moduleKey: string;
    readonly permission: Permission;
    readonly byMemberId: string;
    readonly at: Date;
  }) {
    super(details.at);
    this.memberId = details.memberId;
    this.moduleKey = details.moduleKey;
    this.permission = details.permission;
    this.byMemberId = details.byMemberId;
  }
}
