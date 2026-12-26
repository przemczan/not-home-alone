/** Makes signing secrets and opens the stored ones. */
export interface WebhookSecrets {
  make(webhookId: string): { readonly text: string; readonly sealed: Uint8Array };
  /** The secret, or undefined when it can't be opened, such as with another secret key. */
  open(sealed: Uint8Array, webhookId: string): string | undefined;
}
