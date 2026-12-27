import type { Transactions } from "../database/transactions.ts";
import type { ModuleWebhooks } from "../modules/module-definition.ts";
import type { LiveEventFields, LiveEvents, PublishOptions } from "./live-events.ts";

export interface RecordedLiveEventsDependencies {
  readonly transactions: Pick<Transactions, "isOpen" | "afterCommit">;
  /** The webhooks module's; undefined on an instance without it. */
  readonly webhooks: () => Pick<ModuleWebhooks, "canChoose" | "record"> | undefined;
  /** The open screens' and connections' stream. */
  readonly stream: () => LiveEvents;
}

/**
 * The modules' one call for an event (docs/architecture/decisions/0022-webhooks-and-connections.md):
 * kept for the webhooks in the open transaction, so neither is without the other, and sent live
 * once it has committed.
 */
export class RecordedLiveEvents implements LiveEvents {
  readonly #dependencies: RecordedLiveEventsDependencies;

  constructor(dependencies: RecordedLiveEventsDependencies) {
    this.#dependencies = dependencies;
  }

  publish(event: LiveEventFields, options: PublishOptions): void {
    const { transactions, stream } = this.#dependencies;
    this.#record(event, options);
    transactions.afterCommit(() => {
      stream().publish(event, options);
    });
  }

  #record(event: LiveEventFields, { audience }: PublishOptions): void {
    const webhooks = this.#dependencies.webhooks();
    // One for a list of members is about a private item or a member, which no webhook is told.
    if (audience.kind === "members" || webhooks?.canChoose(event.type) !== true) return;
    if (!this.#dependencies.transactions.isOpen) {
      throw new Error(
        `The event ${event.type} may go to webhooks, so it is published in its change's transaction`,
      );
    }
    webhooks.record(event, audience);
  }
}
