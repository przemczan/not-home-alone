import { problemTypes, type ChatConversation, type ChatMessage } from "@nothomealone/contracts";
import { Alert, EmptyState, ErrorState, Icon, LoadingState } from "@nothomealone/design-system";
import { useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useConversation } from "../../api/chat.ts";
import { problemTypeOf } from "../../shell/errors.ts";
import { RouterButtonLink } from "../../shell/router-button-link.tsx";
import { Composer } from "./composer.tsx";
import { ConversationHeader, ConversationHeaderFrame } from "./conversation-header.tsx";
import { MessageList } from "./message-list.tsx";
import { chatPath } from "./paths.ts";
import { PinnedMessages } from "./pinned-messages.tsx";
import { useShowMessage } from "./show-message.ts";
import { TypingLine } from "./typing-line.tsx";
import { useChatMembers } from "./use-chat-members.ts";
import { useMarkingRead } from "./use-marking-read.ts";

/**
 * One conversation, beside the list or full screen on a phone: its header, its pinned bar, its
 * messages scrolling between them and the composer, and who is typing. One not found, or hidden
 * from the member while open (deleted, or they left it), says it is no longer available. The
 * member reads it as it shows (use-marking-read.ts).
 */
export function ConversationPage({ conversationId }: { readonly conversationId: string }) {
  const { t } = useTranslation("chat");
  const conversation = useConversation(conversationId);

  if (problemTypeOf(conversation.error) === problemTypes.notFound) {
    return (
      <ConversationState>
        <EmptyState
          icon="ban"
          title={t("conversation.gone")}
          description={t("conversation.goneBody")}
          action={
            <RouterButtonLink
              to={chatPath}
              variant="secondary"
              iconLeft={<Icon name="arrow-left" size={16} />}
              className="md:hidden"
            >
              {t("conversation.backToChat")}
            </RouterButtonLink>
          }
          className="m-auto"
        />
      </ConversationState>
    );
  }
  if (conversation.isError) {
    return (
      <ConversationState>
        <ErrorState
          title={t("conversation.loadFailed")}
          retryLabel={t("list.retry")}
          retrying={conversation.isFetching}
          onRetry={() => {
            void conversation.refetch();
          }}
          className="m-auto"
        />
      </ConversationState>
    );
  }
  if (!conversation.isSuccess) {
    return (
      <ConversationState>
        <LoadingState label={t("conversation.loading")} className="m-auto w-full max-w-field-md" />
      </ConversationState>
    );
  }
  return (
    <ConversationDetails
      conversation={conversation.data}
      fresh={conversation.isFetchedAfterMount}
    />
  );
}

/** A conversation that isn't there to show: the header's frame, with the back arrow on a phone. */
function ConversationState({ children }: { readonly children: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-card lg:rounded-r-lg">
      <ConversationHeaderFrame />
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4">{children}</div>
    </div>
  );
}

function ConversationDetails({
  conversation,
  fresh,
}: {
  readonly conversation: ChatConversation;
  /** Whether the conversation was read since the page opened, rather than a cached copy. */
  readonly fresh: boolean;
}) {
  const { t } = useTranslation("chat");
  const members = useChatMembers();
  const { viewerId, memberOf } = members;
  const [replyTo, setReplyTo] = useState<ChatMessage | undefined>(undefined);
  const [pinsOpen, setPinsOpen] = useState(false);
  const showMessage = useShowMessage();
  const otherId = conversation.memberIds.find((memberId) => memberId !== viewerId);
  // Their plain name: the sentence itself says they were removed.
  const other = otherId === undefined ? undefined : memberOf(otherId);
  const end = useRef<HTMLDivElement>(null);
  // The oldest message unread as the page opened, with "New messages" above it until the member
  // leaves the page, however much they read meanwhile; undefined until the page has read it.
  const [newMessagesFrom, setNewMessagesFrom] = useState<string | null | undefined>(undefined);
  if (fresh && newMessagesFrom === undefined) {
    setNewMessagesFrom(conversation.firstUnreadMessageId);
  }
  useMarkingRead(conversation, newMessagesFrom !== undefined);

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-card lg:rounded-r-lg">
      <ConversationHeader
        conversation={conversation}
        members={members}
        onShowPins={() => {
          setPinsOpen(true);
        }}
      />
      <PinnedMessages
        conversation={conversation}
        members={members}
        open={pinsOpen}
        onOpenChange={setPinsOpen}
        onShowMessage={showMessage.show}
      />
      <div className="flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-contain pb-2">
        <div className="mt-auto flex min-w-0 flex-col">
          <MessageList
            conversation={conversation}
            end={end}
            highlighted={showMessage.highlighted}
            newMessagesFrom={newMessagesFrom}
            onReply={setReplyTo}
            onShowMessage={showMessage.show}
          />
        </div>
        {/* What the list scrolls to, to show the newest message. */}
        <div ref={end} />
      </div>
      <div className="flex flex-none flex-col gap-1 px-4 pb-4 md:px-6">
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
        ) : (
          <p className="m-0 flex min-h-control-md items-center justify-center gap-2 rounded-md bg-secondary px-3 text-center type-body-sm text-muted-foreground">
            <Icon name="eye" size={16} />
            {t("conversation.readOnly")}
          </p>
        )}
      </div>
    </div>
  );
}
