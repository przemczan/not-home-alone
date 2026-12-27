import type { OutgoingRequests } from "../../../../platform/outgoing-requests/outgoing-request.ts";
import type { Clock } from "../../ports/surroundings.ts";
import type { SendOutcome, WebhookRequest, WebhookSender } from "../../ports/webhook-sender.ts";

const ANSWER_TIMEOUT_MS = 10 * 1000;

/** Sends the requests through the platform, which decides where each may go. */
export class PlatformWebhookSender implements WebhookSender {
  readonly #requests: OutgoingRequests;
  readonly #clock: Clock;

  constructor(requests: OutgoingRequests, clock: Clock) {
    this.#requests = requests;
    this.#clock = clock;
  }

  async send(request: WebhookRequest): Promise<SendOutcome> {
    const result = await this.#requests.sendForStatus({
      url: new URL(request.address),
      reach: request.inHomeNetwork ? "home-network" : "public",
      method: "POST",
      headers: {
        "content-type": "application/json",
        "webhook-id": request.id,
        "webhook-timestamp": String(request.timestamp),
        "webhook-signature": request.signature,
      },
      body: request.body,
      timeoutMs: ANSWER_TIMEOUT_MS,
      signal: request.signal,
    });
    if (result.kind === "answered") {
      const askedDelayMs = delayAskedBy(result.retryAfter, this.#clock.now());
      return { kind: "answered", status: result.status, askedDelayMs };
    }
    return result.reason === "cancelled"
      ? { kind: "cancelled" }
      : { kind: "failed", failure: result.reason };
  }
}

/** The delay a `Retry-After` asks for, in seconds or as a date; null for none or a broken one. */
function delayAskedBy(retryAfter: string | null, now: Date): number | null {
  if (retryAfter === null) return null;
  if (/^\d+$/.test(retryAfter)) return Number(retryAfter) * 1000;
  const at = Date.parse(retryAfter);
  return Number.isNaN(at) ? null : Math.max(at - now.getTime(), 0);
}
