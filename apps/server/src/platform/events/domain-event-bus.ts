import type { DomainEvent } from "./domain-event.ts";

/** A class of domain events, by which subscribers pick the events they handle. */
export type DomainEventClass<Event extends DomainEvent> = abstract new (...args: never[]) => Event;

export type DomainEventHandler<Event extends DomainEvent> = (event: Event) => void | Promise<void>;

export type Unsubscribe = () => void;

/** Where the bus reports a failing subscriber; a pino logger is one. */
export interface DomainEventLogger {
  error(details: object, message: string): void;
}

/**
 * The in-process publish/subscribe bus between modules.
 *
 * - A subscriber gets the events of exactly its class, not of its subclasses.
 * - Publish after the transaction that recorded the change has committed: a subscriber then never
 *   sees a change that is rolled back, and its own failure can't undo the publisher's.
 * - `publish` runs every subscriber, awaits them all and never rejects: a subscriber that throws
 *   is logged and doesn't stop the others, since the publisher's change is already saved.
 */
export class DomainEventBus {
  readonly #logger: DomainEventLogger;
  readonly #handlers = new Map<Function, Set<DomainEventHandler<DomainEvent>>>();

  constructor(logger: DomainEventLogger) {
    this.#logger = logger;
  }

  subscribe<Event extends DomainEvent>(
    eventClass: DomainEventClass<Event>,
    handler: DomainEventHandler<Event>,
  ): Unsubscribe {
    // Publish hands it only events whose constructor is eventClass; the guard narrows the type.
    const stored: DomainEventHandler<DomainEvent> = async (event) => {
      if (event instanceof eventClass) await handler(event);
    };
    let handlers = this.#handlers.get(eventClass);
    if (handlers === undefined) {
      handlers = new Set();
      this.#handlers.set(eventClass, handlers);
    }
    handlers.add(stored);
    return () => {
      handlers.delete(stored);
    };
  }

  async publish(event: DomainEvent): Promise<void> {
    // A copy, so a subscriber that unsubscribes or subscribes meanwhile doesn't change this delivery.
    const handlers = [...(this.#handlers.get(event.constructor) ?? [])];
    const results = await Promise.allSettled(
      handlers.map(async (handler) => {
        await handler(event);
      }),
    );
    for (const result of results) {
      if (result.status === "rejected") {
        this.#logger.error(
          { err: result.reason, event: event.constructor.name },
          "A domain event subscriber failed",
        );
      }
    }
  }
}
