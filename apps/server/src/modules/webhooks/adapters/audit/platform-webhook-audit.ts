import type { AuditEventDetails } from "@nothomealone/contracts";
import type { ModulePlatform } from "../../../../platform/modules/index.ts";
import { isOn, type Webhook } from "../../domain/webhook.ts";
import type { AskingAdmin, WebhookAudit } from "../../ports/webhook-audit.ts";

type WebhookSetupDetails = AuditEventDetails<"webhook.made">["setup"];

/**
 * Records the webhooks' changes in the platform's security audit log: of an address only its
 * origin, as its path is often a secret.
 */
export class PlatformWebhookAudit implements WebhookAudit {
  readonly #audit: ModulePlatform["audit"];

  constructor(audit: ModulePlatform["audit"]) {
    this.#audit = audit;
  }

  made(admin: AskingAdmin, webhook: Webhook): void {
    this.#audit.record({
      type: "webhook.made",
      details: { ...detailsOf(webhook), setup: setupOf(webhook) },
      ...doneBy(admin),
    });
  }

  changed(admin: AskingAdmin, before: Webhook, after: Webhook): void {
    this.#audit.record({
      type: "webhook.changed",
      details: {
        ...detailsOf(after),
        before: setupOf(before),
        after: setupOf(after),
        addressChanged: before.address !== after.address,
      },
      ...doneBy(admin),
    });
  }

  secretReplaced(admin: AskingAdmin, webhook: Webhook): void {
    this.#audit.record({
      type: "webhook.secret-replaced",
      details: detailsOf(webhook),
      ...doneBy(admin),
    });
  }

  ended(admin: AskingAdmin, webhook: Webhook): void {
    this.#audit.record({ type: "webhook.ended", details: detailsOf(webhook), ...doneBy(admin) });
  }
}

function doneBy({ memberId, origin }: AskingAdmin) {
  return {
    actor: { kind: "member", memberId },
    targetMemberId: null,
    outcome: "succeeded",
    origin,
  } as const;
}

function detailsOf({ id, name }: Webhook) {
  return { webhookId: id, name };
}

function setupOf(webhook: Webhook): WebhookSetupDetails {
  return {
    name: webhook.name,
    addressOrigin: new URL(webhook.address).origin,
    inHomeNetwork: webhook.inHomeNetwork,
    events: [...webhook.events],
    on: isOn(webhook),
  };
}
