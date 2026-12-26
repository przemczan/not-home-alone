import type { TryFailure } from "./outbox.ts";

export interface WebhookRequest {
  readonly address: string;
  readonly inHomeNetwork: boolean;
  readonly id: string;
  /** Seconds since the epoch. */
  readonly timestamp: number;
  readonly signature: string;
  readonly body: string;
  /** Aborts the request as the server stops. */
  readonly signal: AbortSignal;
}

export type SendOutcome =
  | { readonly kind: "answered"; readonly status: number; readonly askedDelayMs: number | null }
  | { readonly kind: "failed"; readonly failure: Exclude<TryFailure, "secret-unreadable"> }
  | { readonly kind: "cancelled" };

export interface WebhookSender {
  /** Never rejects. */
  send(request: WebhookRequest): Promise<SendOutcome>;
}
