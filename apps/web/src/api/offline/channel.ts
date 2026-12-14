/**
 * Tells the page's other tabs what changed in the offline database, since IndexedDB has no change
 * events of its own: each tab then reads its mirrors again, or forgets everything once cleared.
 */

const CHANNEL_NAME = "nha-offline";

export type OfflineMessage =
  /** The outbox gained or lost entries. */
  | { readonly type: "outbox-changed" }
  /** Dropped changes were added or dismissed. */
  | { readonly type: "dropped-changed" }
  /** Every store was emptied, as on signing out. */
  | { readonly type: "cleared" };

const messageTypes: ReadonlySet<string> = new Set(["outbox-changed", "dropped-changed", "cleared"]);

let channel: BroadcastChannel | undefined;
const listeners = new Set<(message: OfflineMessage) => void>();

function isOfflineMessage(data: unknown): data is OfflineMessage {
  return (
    typeof data === "object" &&
    data !== null &&
    "type" in data &&
    typeof data.type === "string" &&
    messageTypes.has(data.type)
  );
}

/** The tab's one channel, opened on first use; none where the browser lacks BroadcastChannel. */
function tabChannel(): BroadcastChannel | undefined {
  if (channel !== undefined || typeof BroadcastChannel === "undefined") return channel;
  channel = new BroadcastChannel(CHANNEL_NAME);
  channel.addEventListener("message", (event: MessageEvent<unknown>) => {
    const { data } = event;
    if (!isOfflineMessage(data)) return;
    for (const listener of listeners) listener(data);
  });
  return channel;
}

/** Tells the other tabs; this tab hears nothing of its own message. */
export function tellOtherTabs(message: OfflineMessage): void {
  tabChannel()?.postMessage(message);
}

/** Listens to what the other tabs tell; answers the function that stops listening. */
export function listenToOtherTabs(listener: (message: OfflineMessage) => void): () => void {
  tabChannel();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
