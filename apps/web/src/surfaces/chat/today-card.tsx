import { Badge } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { useConversations } from "../../api/chat.ts";
import {
  TodayCardFrame,
  TodayCardList,
  TodayCardRow,
  todayCardState,
} from "../../shell/today-card.tsx";
import { shownCount } from "../../shell/shown-count.ts";
import type { TodayCardProps } from "../../shell/surfaces.ts";
import { MessageSummary } from "./message-summary.tsx";
import { chatPath, conversationPath } from "./paths.ts";
import { unreadConversations } from "./today-conversations.ts";
import { useChatMembers } from "./use-chat-members.ts";

/**
 * Chat's card on Today: the conversations with unread messages, the latest first, each with its
 * unread count and its last message, and a link to the rest. The conversations refetch as chat's
 * live events arrive, so it keeps current without a query of its own.
 */
export function ChatTodayCard({ module }: TodayCardProps) {
  const { t } = useTranslation("chat");
  const conversations = useConversations();
  const members = useChatMembers();
  const { shown, more } = unreadConversations(conversations.data?.conversations ?? []);
  const state = todayCardState(conversations, conversations.data !== undefined, shown.length === 0);

  return (
    <TodayCardFrame
      module={module}
      title={t("today.title")}
      state={state}
      error={conversations.error}
      onRetry={() => {
        void conversations.refetch();
      }}
      retrying={conversations.isFetching}
      emptyTitle={t("today.none")}
      footer={more > 0 ? { label: t("today.more", { count: more }), href: chatPath } : undefined}
    >
      <TodayCardList label={t("today.title")}>
        {shown.map((conversation) => (
          <TodayCardRow
            key={conversation.id}
            href={conversationPath(conversation.id)}
            title={members.conversationName(conversation)}
            subLine={
              conversation.lastMessage === null ? undefined : (
                <MessageSummary
                  message={{
                    text: conversation.lastMessage.text,
                    link: conversation.lastMessage.link,
                    fileCount: conversation.lastMessage.fileCount,
                    firstFileName: null,
                  }}
                  members={members}
                />
              )
            }
            trailing={
              <Badge tone="accent" size="sm" mono>
                <span aria-hidden="true">{shownCount(conversation.unreadCount)}</span>
                <span className="sr-only">
                  {t("list.unread", { count: conversation.unreadCount })}
                </span>
              </Badge>
            }
          />
        ))}
      </TodayCardList>
    </TodayCardFrame>
  );
}
