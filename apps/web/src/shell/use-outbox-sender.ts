import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { startOutboxSender } from "../api/offline/outbox-sender.ts";
import { useSession } from "../api/session.ts";

/**
 * Sends the signed-in member's shopping list outbox from this tab while they are signed in. When
 * the session ends the sender stops and the outbox stays, to be sent once they sign in again.
 */
export function useOutboxSender(): void {
  const queryClient = useQueryClient();
  const session = useSession();
  const memberId = session.data?.signedIn === true ? session.data.member.id : undefined;
  useEffect(() => {
    if (memberId === undefined) return undefined;
    return startOutboxSender({ queryClient, memberId });
  }, [queryClient, memberId]);
}
