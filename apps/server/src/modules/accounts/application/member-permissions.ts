import { ModuleNotFound } from "../domain/errors.ts";
import { mayManage, type Member } from "../domain/member.ts";
import type { AuditOrigin } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { MemberRepository } from "../ports/member-repository.ts";
import type {
  MemberModulePermission,
  ModulePermissionsPort,
  Permission,
  PermissionHolder,
} from "../ports/module-permissions.ts";
import { assertRecentSignIn, memberToManage, type Actor } from "./actor.ts";

/**
 * A Parent reads a Child's permission per module, an admin anyone else's
 * (docs/accounts-and-access/decisions/0011-permissions-and-item-ownership.md); nobody their own.
 */
export class GetMemberPermissions {
  readonly #members: MemberRepository;
  readonly #permissions: ModulePermissionsPort;

  constructor(dependencies: {
    readonly members: MemberRepository;
    readonly permissions: ModulePermissionsPort;
  }) {
    this.#members = dependencies.members;
    this.#permissions = dependencies.permissions;
  }

  execute(actor: Actor, memberId: string): readonly MemberModulePermission[] {
    const target = memberToManage(this.#members, actor, memberId, mayManage);
    return this.#permissions.listFor(holderOf(target));
  }
}

/**
 * A Parent sets a Child's permission per module, an admin anyone else's, with a recent sign-in. A
 * module the instance doesn't have refuses the whole change.
 */
export class SetMemberPermissions {
  readonly #members: MemberRepository;
  readonly #permissions: ModulePermissionsPort;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly members: MemberRepository;
    readonly permissions: ModulePermissionsPort;
    readonly clock: Clock;
  }) {
    this.#members = dependencies.members;
    this.#permissions = dependencies.permissions;
    this.#clock = dependencies.clock;
  }

  async execute(
    actor: Actor,
    memberId: string,
    changes: Readonly<Record<string, Permission>>,
    origin: AuditOrigin,
  ): Promise<readonly MemberModulePermission[]> {
    const target = memberToManage(this.#members, actor, memberId, mayManage);
    assertRecentSignIn(actor, this.#clock.now());
    const holder = holderOf(target);
    const known = new Set(this.#permissions.listFor(holder).map((module) => module.key));
    const unknown = Object.keys(changes).filter((moduleKey) => !known.has(moduleKey));
    if (unknown.length > 0) throw new ModuleNotFound(unknown);
    return this.#permissions.setFor(holder, changes, { actorMemberId: actor.memberId, origin });
  }
}

function holderOf(member: Member): PermissionHolder {
  return { memberId: member.id, role: member.role, isAdmin: member.isAdmin };
}
