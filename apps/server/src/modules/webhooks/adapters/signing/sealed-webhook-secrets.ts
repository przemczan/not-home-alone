import { randomBytes } from "node:crypto";
import type { ModuleSeal } from "../../../../platform/modules/index.ts";
import { SECRET_PREFIX } from "../../domain/signature.ts";
import type { WebhookSecrets } from "../../ports/webhook-secrets.ts";

const KEY_BYTES = 32;

/** Seals each secret for its own webhook, so one copied to another webhook's row opens nothing. */
export class SealedWebhookSecrets implements WebhookSecrets {
  readonly #seal: ModuleSeal;

  constructor(seal: ModuleSeal) {
    this.#seal = seal;
  }

  make(webhookId: string): { readonly text: string; readonly sealed: Uint8Array } {
    const text = `${SECRET_PREFIX}${randomBytes(KEY_BYTES).toString("base64")}`;
    return { text, sealed: this.#seal.seal(text, webhookId) };
  }

  open(sealed: Uint8Array, webhookId: string): string | undefined {
    return this.#seal.open(sealed, webhookId);
  }
}
