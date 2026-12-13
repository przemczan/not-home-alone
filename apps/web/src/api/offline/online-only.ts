import { ServerUnreachable } from "../client.ts";
import { sendOutboxNow } from "./outbox-sender.ts";

/**
 * Runs an action that needs a connection (deleting an item, clearing bought items, any change to a
 * list itself) only once the member's outbox is sent, so it never overtakes the changes made
 * before it: a delete after an offline edit of the same item must reach the server after the edit.
 * Dropped entries count as sent. When the server can't be reached it rejects with
 * `ServerUnreachable`, as the action itself would, rather than wait for the signal.
 */
export async function whenOutboxEmpty<T>(run: () => Promise<T>): Promise<T> {
  const outcome = await sendOutboxNow();
  if (outcome === "unreachable") throw new ServerUnreachable();
  // Held, the action answers why itself, as an ended session; stopped, the member signed out.
  return run();
}
