import { useTranslation } from "react-i18next";
import { messagesOf, useMessages } from "../../api/chat.ts";
import type { ChatMembers } from "./use-chat-members.ts";
import { useStopTypingOnPost, useTypingMembers } from "./typing-store.ts";

/**
 * "Anna is typing…", "Anna and Tom are typing…" or, for three or more, "Several people are
 * typing…", above the composer. It is a polite live region, there while empty, so a screen reader
 * hears the line as it changes.
 */
export function TypingLine({
  conversationId,
  members,
}: {
  readonly conversationId: string;
  readonly members: ChatMembers;
}) {
  const { t } = useTranslation("chat");
  const messages = useMessages(conversationId);
  useStopTypingOnPost(
    conversationId,
    messages.data === undefined ? undefined : messagesOf(messages.data),
  );
  const [first, second, ...rest] = useTypingMembers(conversationId, members.viewerId).map(
    members.nameOf,
  );

  const line =
    first === undefined
      ? ""
      : second === undefined
        ? t("typing.one", { name: first })
        : rest.length === 0
          ? t("typing.two", { first, second })
          : t("typing.several");

  return (
    <p aria-live="polite" className="m-0 min-h-5 type-body-sm text-subtle-foreground">
      {line}
    </p>
  );
}
