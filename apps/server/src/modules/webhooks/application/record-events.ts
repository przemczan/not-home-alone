import { randomUUID } from "node:crypto";
import { aboutPlaceGivenUpAt } from "../domain/retries.ts";
import { wants } from "../domain/webhook.ts";
import type { EventBodies } from "../ports/event-bodies.ts";
import type { MemberAtPlace, Outbox, WaitingScope } from "../ports/outbox.ts";
import type { Clock, ModuleSwitches, TransactionRunner } from "../ports/surroundings.ts";
import type { WebhookRepository } from "../ports/webhook-repository.ts";

/** Past it the webhook's oldest waiting event is given up (docs/integrations/webhooks.md). */
const MOST_WAITING_EVENTS = 1000;

/** A module's event for everyone with view on it, as it is published. */
export interface PublishedEvent {
  readonly type: string;
  readonly moduleKey: string;
  readonly ids: Readonly<Record<string, unknown>>;
  /** Which member at which place it tells of, and until when it may; null for any other event. */
  readonly atPlace: (MemberAtPlace & { readonly until: Date }) | null;
}

export interface RecordEventsDependencies {
  readonly webhooks: WebhookRepository;
  readonly outbox: Outbox;
  readonly bodies: EventBodies;
  readonly transactions: TransactionRunner;
  readonly modules: ModuleSwitches;
  readonly clock: Clock;
  /** The webhooks module's own key. */
  readonly moduleKey: string;
  readonly familyId: () => string;
  /** Called once a recorded event has committed. */
  readonly recorded: () => void;
}

/** Keeps the modules' events in the outbox, in the transaction of the change each tells about. */
export class RecordEvents {
  readonly #dependencies: RecordEventsDependencies;

  constructor(dependencies: RecordEventsDependencies) {
    this.#dependencies = dependencies;
  }

  /** Keeps the event for each webhook that wants it, and nothing when none does. */
  record({ type, moduleKey, ids, atPlace }: PublishedEvent): void {
    const { webhooks, outbox, bodies, transactions, modules, clock } = this.#dependencies;
    if (!modules.isOn(this.#dependencies.moduleKey)) return;
    const familyId = this.#dependencies.familyId();
    const wanting = webhooks.list(familyId).filter((webhook) => wants(webhook, type));
    if (wanting.length === 0) return;

    const happenedAt = clock.now();
    outbox.add(
      {
        id: randomUUID(),
        familyId,
        type,
        moduleKey,
        body: bodies.of({ familyId, type, happenedAt, ids }),
        about: atPlace === null ? null : { memberId: atPlace.memberId, placeId: atPlace.placeId },
        happenedAt,
        giveUpAt: atPlace === null ? null : aboutPlaceGivenUpAt(happenedAt, atPlace.until),
      },
      wanting.map(({ id }) => id),
    );
    for (const { id } of wanting) {
      outbox.giveUpOldest(familyId, id, MOST_WAITING_EVENTS, happenedAt);
    }
    transactions.afterCommit(this.#dependencies.recorded);
  }

  /** Drops what waits, in the caller's transaction: all of it, or a switched-off module's. */
  drop(scope: Pick<WaitingScope, "moduleKey"> = {}): void {
    const { outbox, clock, familyId } = this.#dependencies;
    outbox.giveUpWaiting(familyId(), scope, clock.now());
  }
}
