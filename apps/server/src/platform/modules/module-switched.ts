import { DomainEvent } from "../events/domain-event.ts";

/**
 * An admin switched a module on or off (docs/modules/decisions/0003-switching-at-run-time.md),
 * published once the switch is saved; `occurredAt` is when. Live updates tell open clients, and the
 * audit log records it.
 */
export class ModuleSwitched extends DomainEvent {
  readonly moduleKey: string;
  /** The module's new state. */
  readonly on: boolean;
  /** The admin who switched it. */
  readonly byMemberId: string;

  constructor(moduleKey: string, on: boolean, byMemberId: string, at: Date) {
    super(at);
    this.moduleKey = moduleKey;
    this.on = on;
    this.byMemberId = byMemberId;
  }
}
