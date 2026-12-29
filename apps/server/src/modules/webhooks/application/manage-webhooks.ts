import { randomUUID } from "node:crypto";
import { TooManyWebhooks, WebhookNotFound } from "../domain/errors.ts";
import { DAY_MS } from "../domain/retries.ts";
import {
  assertAddressAllowed,
  isOn,
  mayKnowWhoIsHome,
  type EventChoice,
  type Webhook,
} from "../domain/webhook.ts";
import type { ListedDelivery, Outbox } from "../ports/outbox.ts";
import type { Clock, ConnectionPlacesChoice, TransactionRunner } from "../ports/surroundings.ts";
import type { AskingAdmin, WebhookAudit } from "../ports/webhook-audit.ts";
import type { WebhookRepository } from "../ports/webhook-repository.ts";
import type { WebhookSecrets } from "../ports/webhook-secrets.ts";

/** How long a replaced secret still signs beside the new one. */
const REPLACED_SECRET_SIGNS_MS = DAY_MS;

const MOST_LISTED_DELIVERIES = 50;

export interface WebhookSetup {
  readonly name: string;
  readonly address: string;
  readonly inHomeNetwork: boolean;
  readonly events: readonly EventChoice[];
}

/** What to change; what is left out stays. */
export type WebhookChange = {
  readonly [Field in keyof WebhookSetup]?: WebhookSetup[Field] | undefined;
} & {
  readonly on?: boolean | undefined;
  /** Says a webhook the upgrade marked is fine as it is. */
  readonly setUpAgain?: false | undefined;
};

export interface WebhookWithSecret {
  readonly webhook: Webhook;
  /** The signing secret, which is never answered again. */
  readonly secret: string;
}

export interface ManageWebhooksDependencies {
  readonly webhooks: WebhookRepository;
  readonly outbox: Outbox;
  readonly secrets: WebhookSecrets;
  readonly audit: WebhookAudit;
  readonly transactions: TransactionRunner;
  readonly connectionPlaces: Pick<ConnectionPlacesChoice, "connectionMayKnow">;
  readonly clock: Clock;
  readonly mostWebhooks: number;
}

/** An admin's changes to the family's webhooks (docs/integrations/webhooks.md#making-one). */
export class ManageWebhooks {
  readonly #dependencies: ManageWebhooksDependencies;

  constructor(dependencies: ManageWebhooksDependencies) {
    this.#dependencies = dependencies;
  }

  list(familyId: string): readonly Webhook[] {
    return this.#dependencies.webhooks.list(familyId);
  }

  make(admin: AskingAdmin, setup: WebhookSetup): WebhookWithSecret {
    const { webhooks, secrets, audit, transactions, clock, mostWebhooks } = this.#dependencies;
    assertAddressAllowed(setup);
    return transactions.run(() => {
      if (webhooks.list(admin.familyId).length >= mostWebhooks) {
        throw new TooManyWebhooks(mostWebhooks);
      }
      const id = randomUUID();
      const secret = secrets.make(id);
      const webhook: Webhook = {
        id,
        familyId: admin.familyId,
        ...setup,
        events: uniqueEvents(setup.events),
        secrets: { current: secret.sealed, previous: null },
        madeBy: admin.memberId,
        createdAt: clock.now(),
        failingSince: null,
        switchedOffBecause: null,
        setUpAgain: false,
      };
      webhooks.add(webhook);
      audit.made(admin, webhook);
      if (mayKnowWhoIsHome(webhook)) this.#tellItMayKnow(webhook);
      return { webhook, secret: secret.text };
    });
  }

  /** Switched off, what waits is dropped; on again, it starts with new events. */
  change(admin: AskingAdmin, webhookId: string, change: WebhookChange): Webhook {
    const { webhooks, outbox, audit, transactions, clock } = this.#dependencies;
    return transactions.run(() => {
      const before = this.#get(admin.familyId, webhookId);
      const after = changed(before, change);
      if (isSameSetup(before, after) && before.setUpAgain === after.setUpAgain) return before;
      assertAddressAllowed(after);
      webhooks.save(after);
      if (isOn(before) && !isOn(after)) {
        outbox.giveUpWaiting(admin.familyId, { webhookId }, clock.now());
      }
      // Saying it is fine as it is changes nothing the audit log keeps.
      if (!isSameSetup(before, after)) audit.changed(admin, before, after);
      if (mayKnowWhoIsHome(after) && !mayKnowWhoIsHome(before)) this.#tellItMayKnow(after);
      return after;
    });
  }

  end(admin: AskingAdmin, webhookId: string): void {
    const { webhooks, audit, transactions } = this.#dependencies;
    transactions.run(() => {
      const webhook = this.#get(admin.familyId, webhookId);
      webhooks.delete(admin.familyId, webhookId);
      audit.ended(admin, webhook);
    });
  }

  /** The secret replaced signs for a day more, so the receiver has time to take the new one. */
  replaceSecret(admin: AskingAdmin, webhookId: string): WebhookWithSecret {
    const { webhooks, secrets, audit, transactions, clock } = this.#dependencies;
    return transactions.run(() => {
      const before = this.#get(admin.familyId, webhookId);
      const secret = secrets.make(webhookId);
      const until = new Date(clock.now().getTime() + REPLACED_SECRET_SIGNS_MS);
      const webhook: Webhook = {
        ...before,
        secrets: { current: secret.sealed, previous: { sealed: before.secrets.current, until } },
      };
      webhooks.save(webhook);
      audit.secretReplaced(admin, webhook);
      return { webhook, secret: secret.text };
    });
  }

  latestDeliveries(familyId: string, webhookId: string): readonly ListedDelivery[] {
    this.#get(familyId, webhookId);
    return this.#dependencies.outbox.latest(familyId, webhookId, MOST_LISTED_DELIVERIES);
  }

  /** The webhooks told who arrives at a place or leaves it now. */
  thatMayKnowWhoIsHome(familyId: string): readonly Webhook[] {
    return this.list(familyId).filter(mayKnowWhoIsHome);
  }

  #get(familyId: string, webhookId: string): Webhook {
    const webhook = this.#dependencies.webhooks.find(familyId, webhookId);
    if (webhook === undefined) throw new WebhookNotFound();
    return webhook;
  }

  #tellItMayKnow({ id, name }: Webhook): void {
    const { transactions, connectionPlaces } = this.#dependencies;
    transactions.afterCommit(() => {
      connectionPlaces.connectionMayKnow({ id, name });
    });
  }
}

function changed(webhook: Webhook, change: WebhookChange): Webhook {
  const address = change.address ?? webhook.address;
  const on = change.on ?? isOn(webhook);
  const isFreshStart = address !== webhook.address || (on && !isOn(webhook));
  return {
    ...webhook,
    name: change.name ?? webhook.name,
    address,
    inHomeNetwork: change.inHomeNetwork ?? webhook.inHomeNetwork,
    events: change.events === undefined ? webhook.events : uniqueEvents(change.events),
    setUpAgain:
      webhook.setUpAgain && change.events === undefined && change.setUpAgain === undefined,
    failingSince: isFreshStart ? null : webhook.failingSince,
    // One the server switched off stays off for the server's reason.
    switchedOffBecause: on ? null : (webhook.switchedOffBecause ?? "admin"),
  };
}

function isSameSetup(one: Webhook, other: Webhook): boolean {
  return (
    one.name === other.name &&
    one.address === other.address &&
    one.inHomeNetwork === other.inHomeNetwork &&
    one.switchedOffBecause === other.switchedOffBecause &&
    one.events.length === other.events.length &&
    one.events.every((choice) => other.events.includes(choice))
  );
}

function uniqueEvents(events: readonly EventChoice[]): readonly EventChoice[] {
  return [...new Set(events)];
}
