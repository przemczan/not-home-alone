import {
  MESSAGE_TEXT_MAX_LENGTH,
  problemTypes,
  type ChatConversation,
  type ChatMessage,
} from "@nothomealone/contracts";
import {
  Alert,
  emptyMentionValue,
  Icon,
  IconButton,
  MentionTextarea,
  MessageQuote,
  type MentionValue,
} from "@nothomealone/design-system";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { conversationQueryKey, usePostMessage, useSendTyping } from "../../api/chat.ts";
import { commonErrorKey, problemTypeOf } from "../../shell/errors.ts";
import { storedText } from "./mention-text.ts";
import { MessageText } from "./message-text.tsx";
import { useChatMembers } from "./use-chat-members.ts";

/**
 * The box a member writes a message in, with @mentions of those who see the conversation: Enter
 * sends it, Shift+Enter starts a new line. Writing tells the others the member is typing. A reply
 * shows the message it answers above the box, until it is sent or cancelled with its X or Escape.
 * A post refused as closed refetches the conversation, whose screen then says why it takes none.
 */
export function Composer({
  conversation,
  replyTo,
  onCancelReply,
}: {
  readonly conversation: ChatConversation;
  /** The message the next one replies to, if any. */
  readonly replyTo: ChatMessage | undefined;
  readonly onCancelReply: () => void;
}) {
  const { t } = useTranslation("chat");
  const queryClient = useQueryClient();
  const members = useChatMembers();
  const [value, setValue] = useState<MentionValue>(emptyMentionValue);
  const box = useRef<HTMLTextAreaElement>(null);
  const post = usePostMessage(conversation.id);
  const sendTyping = useSendTyping(conversation.id);
  const text = storedText(value);
  const empty = text === "";
  const replyToId = replyTo?.id;

  // After the menu that chose Reply gives focus back to its trigger.
  useEffect(() => {
    if (replyToId !== undefined) box.current?.focus();
  }, [replyToId]);

  function send() {
    if (empty || post.isPending) return;
    post.mutate(replyToId === undefined ? { text } : { text, replyToId }, {
      onSuccess: () => {
        setValue(emptyMentionValue);
        onCancelReply();
      },
      onError: (error) => {
        if (problemTypeOf(error) === problemTypes.conversationClosed) {
          void queryClient.invalidateQueries({ queryKey: conversationQueryKey(conversation.id) });
        }
      },
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    send();
  }

  // The mention list, while open, keeps Enter and Escape for itself.
  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Escape" && replyTo !== undefined) {
      event.preventDefault();
      onCancelReply();
      return;
    }
    // An Enter that ends an IME composition picks the word, never sends.
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    send();
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-2">
      {post.isError ? (
        <Alert tone="danger">
          {problemTypeOf(post.error) === problemTypes.conversationClosed
            ? t("composer.closedNow")
            : t(commonErrorKey(post.error), { ns: "common" })}
        </Alert>
      ) : null}
      {replyTo === undefined ? null : <ReplyBar message={replyTo} onCancel={onCancelReply} />}
      <div className="flex items-end gap-2">
        <MentionTextarea
          ref={box}
          aria-label={t("composer.label")}
          placeholder={t("composer.placeholder")}
          listLabel={t("mentions.listLabel")}
          rows={2}
          maxLength={MESSAGE_TEXT_MAX_LENGTH}
          value={value}
          candidates={members.mentionCandidates(conversation)}
          onValueChange={(next) => {
            setValue(next);
            post.reset();
            if (next.text.trim() !== "") sendTyping();
          }}
          onKeyDown={keyDown}
          className="min-w-0 flex-1"
        />
        <IconButton
          type="submit"
          variant="primary"
          label={t("composer.send")}
          icon={<Icon name="send" size={16} />}
          disabled={empty || post.isPending}
        />
      </div>
    </form>
  );
}

/** "Replying to Anna" over the start of her message, with an X that cancels the reply. */
function ReplyBar({
  message,
  onCancel,
}: {
  readonly message: ChatMessage;
  readonly onCancel: () => void;
}) {
  const { t } = useTranslation("chat");
  const members = useChatMembers();
  const title = t("reply.replyingTo", { name: members.nameOf(message.authorId) });
  return (
    <div role="group" aria-label={title} className="flex items-start gap-2">
      <MessageQuote author={title} className="min-w-0 flex-1">
        <MessageText text={message.text} members={members} />
      </MessageQuote>
      <IconButton
        variant="ghost"
        label={t("reply.cancel")}
        icon={<Icon name="x" size={16} />}
        onClick={onCancel}
      />
    </div>
  );
}
