import { describe, expect, it, vi } from "vitest";
import { DomainEvent } from "./domain-event.ts";
import { DomainEventBus } from "./domain-event-bus.ts";

class ItemAdded extends DomainEvent {
  readonly name: string;

  constructor(name: string) {
    super();
    this.name = name;
  }
}

class ItemRemoved extends DomainEvent {}

function busWithLogger() {
  const logger = { error: vi.fn<(details: object, message: string) => void>() };
  return { bus: new DomainEventBus(logger), logger };
}

describe("DomainEventBus", () => {
  it("delivers an event to every subscriber of its class, and to no other", async () => {
    const { bus } = busWithLogger();
    const first: string[] = [];
    const second: string[] = [];
    const removed = vi.fn<(event: ItemRemoved) => void>();
    bus.subscribe(ItemAdded, (event) => {
      first.push(event.name);
    });
    bus.subscribe(ItemAdded, async (event) => {
      second.push(event.name);
    });
    bus.subscribe(ItemRemoved, removed);

    await bus.publish(new ItemAdded("milk"));

    expect(first).toEqual(["milk"]);
    expect(second).toEqual(["milk"]);
    expect(removed).not.toHaveBeenCalled();
  });

  it("stops delivering to a subscriber once it unsubscribed", async () => {
    const { bus } = busWithLogger();
    const handler = vi.fn<(event: ItemRemoved) => void>();
    const unsubscribe = bus.subscribe(ItemRemoved, handler);
    await bus.publish(new ItemRemoved());
    unsubscribe();
    await bus.publish(new ItemRemoved());
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("logs a failing subscriber and still delivers to the others", async () => {
    const { bus, logger } = busWithLogger();
    const after = vi.fn<(event: ItemRemoved) => void>();
    const failure = new Error("subscriber broke");
    bus.subscribe(ItemRemoved, () => {
      throw failure;
    });
    bus.subscribe(ItemRemoved, after);

    await expect(bus.publish(new ItemRemoved())).resolves.toBeUndefined();

    expect(after).toHaveBeenCalledTimes(1);
    expect(logger.error).toHaveBeenCalledWith(
      { err: failure, event: "ItemRemoved" },
      "A domain event subscriber failed",
    );
  });

  it("stamps when the event occurred", () => {
    const at = new Date("2026-12-12T10:00:00Z");
    expect(new ItemRemoved(at).occurredAt).toBe(at);
  });
});
