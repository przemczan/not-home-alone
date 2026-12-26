export class WebhookNotFound extends Error {
  override readonly name = "WebhookNotFound";

  constructor() {
    super("The family has no such webhook");
  }
}

export class TooManyWebhooks extends Error {
  override readonly name = "TooManyWebhooks";

  constructor(most: number) {
    super(`A family has at most ${String(most)} webhooks`);
  }
}

export class WebhookAddressNotAllowed extends Error {
  override readonly name = "WebhookAddressNotAllowed";
}
