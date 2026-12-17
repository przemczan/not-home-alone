import type { EmailSendingFailure } from "../domain/errors.ts";

/** How sending one email went: sent, no mail server set, or the mail server didn't take it. */
export type EmailDelivery =
  | { readonly status: "sent" }
  | { readonly status: "not-set" }
  | { readonly status: "failed"; readonly reason: EmailSendingFailure };
