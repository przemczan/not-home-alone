import { useToast } from "@nothomealone/design-system";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useConversations, useOpenDirectMessage } from "../../api/chat.ts";
import { findDirectMessage } from "./conversation-list-model.ts";
import { conversationPath } from "./paths.ts";

export interface StartDirectMessage {
  /** The member whose direct message is being made now, if any. */
  readonly opening: string | undefined;
  /**
   * Opens the direct message with the member: the one the list has, or one made for the pair
   * first. A failure shows a toast naming them.
   */
  readonly start: (member: { readonly id: string; readonly name: string }) => void;
}

/**
 * Opening the direct message with a member in one step, from People, a room's Members or the
 * avatar beside their message. One
 * made here replaces the page it was opened from in the history, as the click only meant "go to
 * them".
 */
export function useStartDirectMessage(): StartDirectMessage {
  const { t } = useTranslation("chat");
  const navigate = useNavigate();
  const toast = useToast();
  const conversations = useConversations();
  const open = useOpenDirectMessage();

  function start(member: { readonly id: string; readonly name: string }) {
    const existing = findDirectMessage(conversations.data?.conversations ?? [], member.id);
    if (existing !== undefined) {
      void navigate({ to: conversationPath(existing.id) });
      return;
    }
    if (open.isPending) return;
    open.mutate(member.id, {
      onSuccess: (conversation) => {
        void navigate({ to: conversationPath(conversation.id), replace: true });
      },
      onError: () => {
        toast.show({ tone: "danger", title: t("direct.openFailed", { name: member.name }) });
      },
    });
  }

  return { opening: open.isPending ? open.variables : undefined, start };
}
