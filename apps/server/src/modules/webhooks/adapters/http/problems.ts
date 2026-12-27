import { problemTypes } from "@nothomealone/contracts";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import { TooManyWebhooks, WebhookAddressNotAllowed, WebhookNotFound } from "../../domain/errors.ts";

/** The problem answered for an error of the webhooks; any other is left as it is. */
function problemOf(error: unknown): unknown {
  if (error instanceof WebhookNotFound) {
    return new HttpProblem(404, problemTypes.webhookNotFound, { detail: error.message });
  }
  if (error instanceof TooManyWebhooks) {
    return new HttpProblem(409, problemTypes.tooManyWebhooks, { detail: error.message });
  }
  if (error instanceof WebhookAddressNotAllowed) {
    return new HttpProblem(422, problemTypes.webhookAddressNotAllowed, { detail: error.message });
  }
  return error;
}

/** Runs a handler's work, answering an error of the webhooks with its problem. */
export async function answeringProblems<Result>(
  work: () => Result | Promise<Result>,
): Promise<Result> {
  try {
    return await work();
  } catch (error) {
    throw problemOf(error);
  }
}
