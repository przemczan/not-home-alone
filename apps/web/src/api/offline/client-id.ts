/**
 * A new id made on the device for one offline change: the outbox entry's `Idempotency-Key`, and an
 * added item's own id, so a resend after a lost answer has no second effect.
 */
export function newChangeId(): string {
  return crypto.randomUUID();
}
