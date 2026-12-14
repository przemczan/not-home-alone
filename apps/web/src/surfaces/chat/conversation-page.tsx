import { problemTypes, type ChatConversation, type ChatMessage } from "@nothomealone/contracts";
import { Alert, Icon, PageHeader } from "@nothomealone/design-system";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useConversation } from "../../api/chat.ts";
import { problemTypeOf } from "../../shell/errors.ts";
import { RouterButtonLink } from "../../shell/router-button-link.tsx";
import { BackLink } from "./back-link.tsx";
import { Composer } from "./composer.tsx";
import { ConversationActions } from "./conversation-actions.tsx";
import { conversationIcons } from "./conversations-page.tsx";
import { MessageList } from "./message-list.tsx";
import { chatPath } from "./paths.ts";
import { PinnedMessages } from "./pinned-messages.tsx";
import { useShowMessage } from "./show-message.ts";
import { TypingLine } from "./typing-line.tsx";
import { useChatMembers } from "./use-chat-members.ts";

/**
 * One conversation: its name and actions, its pinned messages, its messages, who is typing, and
 * the box to write one where the member may post. One not found, or hidden from the member while
 * open (deleted, or they left it), gives way to a message leading back to the conversations.
 */
export function ConversationPage({ conversationId }: { readonly conversationId: string }) {
  const { t } = useTranslation("chat");
  const conversation = useConversation(conversationId);

  if (problemTypeOf(conversation.error) === problemTypes.notFound) {
    return (
      <PageHeader title={t("conversation.gone")}>
        <div>
          <RouterButtonLink
            to={chatPath}
            variant="secondary"
            iconLeft={<Icon name="arrow-left" size={14} />}
          >
            {t("conversation.backToChat")}
          </RouterButtonLink>
        </div>
      </PageHeader>
    );
  }
  if (conversation.isError) {
    return (
      <div className="flex min-w-0 flex-col gap-4">
        <BackLink />
        <Alert tone="danger">{t("conversation.loadFailed")}</Alert>
      </div>
    );
  }
  if (!conversation.isSuccess) return <BackLink />;
  return <ConversationDetails conversation={conversation.data} />;
}

function ConversationDetails({ conversation }: { readonly conversation: ChatConversation }) {
  const { t } = useTranslation("chat");
  const members = useChatMembers();
  const { conversationName, viewerId, memberOf } = members;
  const [replyTo, setReplyTo] = useState<ChatMessage | undefined>(undefined);
  const showMessage = useShowMessage();
  const otherId = conversation.memberIds.find((memberId) => memberId !== viewerId);
  // Their plain name: the sentence itself says they were removed.
  const other = otherId === undefined ? undefined : memberOf(otherId);
  const end = useRef<HTMLDivElement>(null);

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader
        eyebrow={<BackLink />}
        title={
          <span className="inline-flex min-w-0 items-center gap-2 wrap-anywhere">
            <Icon name={conversationIcons[conversation.kind]} size={20} />
            {conversationName(conversation)}
          </span>
        }
        actions={<ConversationActions conversation={conversation} />}
      />
      <PinnedMessages
        conversation={conversation}
        members={members}
        onShowMessage={showMessage.show}
      />
      <MessageList
        conversation={conversation}
        end={end}
        highlighted={showMessage.highlighted}
        onReply={setReplyTo}
        onShowMessage={showMessage.show}
      />
      {/* What the list scrolls to: on a phone, kept clear of the bottom bar's height. */}
      <div ref={end} className="flex flex-col gap-1 scroll-mb-safe-bottom-bar">
        <TypingLine conversationId={conversation.id} members={members} />
        {conversation.closed ? (
          <Alert tone="info">
            {t("composer.closed", {
              name: other?.displayName ?? t("unknownMember"),
            })}
          </Alert>
        ) : conversation.can.post ? (
          <Composer
            conversation={conversation}
            replyTo={replyTo}
            onCancelReply={() => {
              setReplyTo(undefined);
            }}
          />
        ) : null}
      </div>
    </div>
  );
}
