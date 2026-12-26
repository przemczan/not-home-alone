import {
  inShownOrder,
  type AssistantModule,
  type AssistantSettings,
} from "../domain/assistant-settings.ts";
import { permissionOn, type Connection } from "../domain/connection.ts";
import { AssistantModuleNotOffered, ConnectionNotFound } from "../domain/errors.ts";
import type { AssistantSettingsRepository } from "../ports/assistant-repositories.ts";
import type { AuditOrigin, AuditRecorder } from "../ports/audit-recorder.ts";
import type { Clock } from "../ports/clock.ts";
import type { ConnectionRepository } from "../ports/connection-repository.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import { assertAllowed, assertRecentSignIn, type Actor } from "./actor.ts";
import type { AssistantEnder } from "./assistant-ender.ts";
import type { AssistantOffers } from "./assistant-offers.ts";
import { namedIn, reachOf } from "./connections.ts";

const isAdmin = (actor: Actor): boolean => actor.isAdmin;
const isParent = (actor: Actor): boolean => actor.role === "parent";

/** An admin's settings of members' assistants (docs/integrations/spec.md#settings--integrations). */
export class ManageAssistantSettings {
  readonly #settings: AssistantSettingsRepository;
  readonly #ender: AssistantEnder;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #audit: AuditRecorder;

  constructor(dependencies: {
    readonly settings: AssistantSettingsRepository;
    readonly ender: AssistantEnder;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
    readonly audit: AuditRecorder;
  }) {
    this.#settings = dependencies.settings;
    this.#ender = dependencies.ender;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#audit = dependencies.audit;
  }

  read(actor: Actor): AssistantSettings {
    assertAllowed(actor, isAdmin);
    return this.#settings.current(actor.familyId);
  }

  /** No longer allowing assistants ends every one of them. */
  change(actor: Actor, asked: AssistantSettings, origin: AuditOrigin): AssistantSettings {
    assertAllowed(actor, isAdmin);
    const now = this.#clock.now();
    assertRecentSignIn(actor, now);
    const { familyId, memberId } = actor;
    return this.#transactions.run(() => {
      const before = settingsValues(this.#settings.current(familyId));
      const after = settingsValues(asked);
      if (JSON.stringify(before) === JSON.stringify(after)) return after;
      this.#settings.change(familyId, after, { by: memberId, at: now });
      const by = { actor: { kind: "member", memberId }, origin } as const;
      this.#audit.record({
        type: "settings.changed",
        details: { setting: "assistants", before, after },
        ...by,
        targetMemberId: null,
        outcome: "succeeded",
      });
      if (!after.allowed) this.#ender.endEveryone(familyId, by);
      return after;
    });
  }
}

function settingsValues({ allowed, modules }: AssistantSettings) {
  return { allowed, modules: inShownOrder(modules) };
}

/** What a member ticks for an assistant of theirs. */
export interface AssistantReach {
  readonly modules: readonly AssistantModule[];
  readonly outsideCalendars: boolean;
}

/** A member's own assistants, in Account › Assistants. */
export class OwnAssistants {
  readonly #connections: ConnectionRepository;
  readonly #offers: AssistantOffers;
  readonly #ender: AssistantEnder;
  readonly #transactions: TransactionRunner;
  readonly #clock: Clock;
  readonly #audit: AuditRecorder;

  constructor(dependencies: {
    readonly connections: ConnectionRepository;
    readonly offers: AssistantOffers;
    readonly ender: AssistantEnder;
    readonly transactions: TransactionRunner;
    readonly clock: Clock;
    readonly audit: AuditRecorder;
  }) {
    this.#connections = dependencies.connections;
    this.#offers = dependencies.offers;
    this.#ender = dependencies.ender;
    this.#transactions = dependencies.transactions;
    this.#clock = dependencies.clock;
    this.#audit = dependencies.audit;
  }

  list(actor: Actor): {
    readonly assistants: readonly Connection[];
    readonly allowed: boolean;
    readonly offeredModules: readonly AssistantModule[];
  } {
    const refusal = this.#offers.refusalFor(actor);
    return {
      assistants: this.#connections.listActiveAssistants(actor.familyId, actor.memberId),
      allowed: refusal !== "not-allowed" && refusal !== "child",
      offeredModules: this.#offers.offeredTo(actor),
    };
  }

  /** A module ticked already may stay though it isn't on offer now: it works again once it is. */
  change(
    actor: Actor,
    connectionId: string,
    reach: AssistantReach,
    origin: AuditOrigin,
  ): Connection {
    assertAllowed(actor, isParent);
    assertRecentSignIn(actor, this.#clock.now());
    return this.#transactions.run(() => {
      const before = this.#ownAssistant(actor, connectionId);
      const offered = this.#offers.offeredTo(actor);
      const mayTick = (key: AssistantModule): boolean =>
        offered.includes(key) || permissionOn(before, key) !== "none";
      if (!reach.modules.every(mayTick)) throw new AssistantModuleNotOffered();
      const after: Connection = { ...before, ...reachFields(reach) };
      const reaches = { before: reachOf(before), after: reachOf(after) };
      if (JSON.stringify(reaches.before) === JSON.stringify(reaches.after)) return before;
      this.#connections.update(after);
      this.#audit.record({
        type: "connection.changed",
        details: { ...namedIn(after), ...reaches },
        actor: { kind: "member", memberId: actor.memberId },
        targetMemberId: actor.memberId,
        outcome: "succeeded",
        origin,
      });
      return after;
    });
  }

  end(actor: Actor, connectionId: string, origin: AuditOrigin): void {
    this.#transactions.run(() => {
      this.#ender.end(this.#ownAssistant(actor, connectionId), {
        actor: { kind: "member", memberId: actor.memberId },
        origin,
      });
    });
  }

  #ownAssistant({ familyId, memberId }: Actor, connectionId: string): Connection {
    const connection = this.#connections.findActive(familyId, connectionId);
    if (connection?.kind !== "assistant" || connection.memberId !== memberId) {
      throw new ConnectionNotFound();
    }
    return connection;
  }
}

/**
 * The ticked modules as a connection holds them. Edit is the most an assistant can do; its member's
 * own permission limits it at each call. Outside calendars count only with Calendar.
 */
export function reachFields({
  modules,
  outsideCalendars,
}: {
  readonly modules: readonly string[];
  readonly outsideCalendars: boolean;
}): Pick<Connection, "modules" | "outsideCalendars"> {
  const ticked = inShownOrder(modules);
  return {
    modules: ticked.map((key) => ({ key, permission: "edit" })),
    outsideCalendars: outsideCalendars && ticked.includes("calendar"),
  };
}
