import { createHmac } from "node:crypto";

/** What a signing secret starts with, before its key in base64. */
export const SECRET_PREFIX = "whsec_";

/** A request's parts its signature is over; the timestamp is in seconds since the epoch. */
export interface SignedParts {
  readonly id: string;
  readonly timestamp: number;
  readonly body: string;
}

/**
 * The `webhook-signature` header, in the Standard Webhooks form
 * (docs/integrations/webhooks.md#the-request): one signature for each secret, any of which a
 * receiver may check.
 */
export function signatureHeader(secrets: readonly string[], parts: SignedParts): string {
  const content = `${parts.id}.${String(parts.timestamp)}.${parts.body}`;
  return secrets
    .map((secret) => {
      const key = Buffer.from(secret.slice(SECRET_PREFIX.length), "base64");
      return `v1,${createHmac("sha256", key).update(content).digest("base64")}`;
    })
    .join(" ");
}
