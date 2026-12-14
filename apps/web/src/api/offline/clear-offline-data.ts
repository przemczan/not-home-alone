import type { QueryClient } from "@tanstack/react-query";
import { sessionQueryKey } from "../session.ts";
import { listenToOtherTabs, tellOtherTabs } from "./channel.ts";
import { deleteEverything, deleteOtherMembers } from "./database.ts";
import { forgetDroppedMirror } from "./dropped.ts";
import { stopOutboxSender } from "./outbox-sender.ts";
import { forgetOutboxMirror } from "./outbox.ts";
import { shoppingListModuleKey } from "./query-keys.ts";

function forgetMirrors(): void {
  forgetOutboxMirror();
  forgetDroppedMirror();
}

/**
 * Empties the offline copy, the outbox and the dropped changes, here and in every other tab, as
 * on signing out: family devices are often shared (docs/live-updates/decisions/0007). Never on an
 * ended session, whose outbox waits for the member to sign in again.
 */
export async function clearOfflineData(): Promise<void> {
  await deleteEverything();
  forgetMirrors();
  tellOtherTabs({ type: "cleared" });
}

/**
 * Deletes the records of anyone but `memberId`, once they signed in on a device where another
 * member's records waited, as an outbox kept through an ended session.
 */
export async function keepOnlyMemberData(memberId: string): Promise<void> {
  await deleteOtherMembers(memberId);
  forgetMirrors();
}

/**
 * Forgets in this tab what another tab cleared: the mirrors, the sender, the shopping list's
 * queries, and the session, which is read again and leads to signing in. Answers the function that
 * stops listening.
 */
export function listenForClearingElsewhere(queryClient: QueryClient): () => void {
  return listenToOtherTabs((message) => {
    if (message.type !== "cleared") return;
    forgetMirrors();
    stopOutboxSender();
    queryClient.removeQueries({ queryKey: shoppingListModuleKey });
    void queryClient.resetQueries({ queryKey: sessionQueryKey });
  });
}
