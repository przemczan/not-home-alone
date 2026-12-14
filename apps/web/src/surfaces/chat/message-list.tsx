import {
  MESSAGE_TEXT_MAX_LENGTH,
  type ChatConversation,
  type ChatMessage,
  type ChatReadPosition,
  type Member,
} from "@nothomealone/contracts";
import {
  Alert,
  Avatar,
  AvatarStack,
  Button,
  Dialog,
  Icon,
  IconButton,
  MentionTextarea,
  Menu,
  MessageBubble,
  MessageQuote,
  cn,
  type MentionValue,
  type MenuItem,
} from "@nothomealone/design-system";
import { useEffect, useRef, useState, type FormEvent, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import {
  messagesOf,
  useDeleteMessage,
  useEditMessage,
  useMessages,
  usePin,
  useReadPositions,
  useUnpin,
} from "../../api/chat.ts";
import { commonErrorKey } from "../../shell/errors.ts";
import { composerValue, storedText } from "./mention-text.ts";
import { MessageFiles, MessageFilesSummary } from "./message-files.tsx";
import { MessageReactions, ReactionPickerFor } from "./message-reactions.tsx";
import { MessageText } from "./message-text.tsx";
import { messageElementId } from "./show-message.ts";
import { useChatMembers, type ChatMembers } from "./use-chat-members.ts";

/** The messages of one day, under its heading. */
interface Day {
  readonly key: string;
  readonly label: string;
  readonly messages: readonly ChatMessage[];
}

/** Today, Yesterday, or the day's date, in the page's language. */
function useDayLabel(): (at: Date) => string {
  const { t, i18n } = useTranslation("chat");
  const format = new Intl.DateTimeFormat(i18n.language, { dateStyle: "full" });
  return (at) => {
    const today = new Date();
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    if (at.toDateString() === today.toDateString()) return t("messages.today");
    if (at.toDateString() === yesterday.toDateString()) return t("messages.yesterday");
    return format.format(at);
  };
}

/** The messages, oldest first, split by the local day they were posted on. */
function daysOf(messages: readonly ChatMessage[], labelOf: (at: Date) => string): Day[] {
  const days: Day[] = [];
  for (const message of messages) {
    const at = new Date(message.createdAt);
    const key = at.toDateString();
    const last = days.at(-1);
    if (last?.key === key)
      days[days.length - 1] = { ...last, messages: [...last.messages, message] };
    else days.push({ key, label: labelOf(at), messages: [message] });
  }
  return days;
}

/**
 * Who has read up to each message, by its id: the members whose read position it is, but the
 * viewer, the message's own author and members removed, in the order they read it.
 */
function seenByOf(
  positions: readonly ChatReadPosition[],
  messages: readonly ChatMessage[],
  members: ChatMembers,
): ReadonlyMap<string, readonly Member[]> {
  const seen = new Map<string, Member[]>();
  const authors = new Map(messages.map((message) => [message.id, message.authorId]));
  for (const position of positions.toSorted((a, b) => a.readAt.localeCompare(b.readAt))) {
    const member = members.memberOf(position.memberId);
    if (member === undefined || member.state !== "active") continue;
    if (member.id === members.viewerId || member.id === authors.get(position.messageId)) continue;
    seen.set(position.messageId, [...(seen.get(position.messageId) ?? []), member]);
  }
  return seen;
}

/**
 * A conversation's messages, oldest at the top, under a heading for each day, with "Load older
 * messages" above them while there are more, "New messages" above the first the member hadn't read
 * as the page opened, and who has read up to each message under it. When it opens it scrolls to
 * "New messages" where that is loaded, otherwise `end`, which the screen puts below the composer,
 * so the newest message and the composer both show; it scrolls `end` into view again after the
 * member's own post, never when another's arrives while they read further up.
 */
export function MessageList({
  conversation,
  end,
  highlighted,
  newMessagesFrom,
  onReply,
  onShowMessage,
}: {
  readonly conversation: ChatConversation;
  readonly end: RefObject<HTMLElement | null>;
  /** The message brought into view from a quote or a pin, ringed for a moment. */
  readonly highlighted: string | undefined;
  /**
   * The message "New messages" goes above: null for none, undefined while the page doesn't know
   * yet, so it opens at neither.
   */
  readonly newMessagesFrom: string | null | undefined;
  readonly onReply: (message: ChatMessage) => void;
  readonly onShowMessage: (messageId: string) => void;
}) {
  const { t } = useTranslation("chat");
  const conversationId = conversation.id;
  const messages = useMessages(conversationId);
  const readPositions = useReadPositions(conversationId);
  const members = useChatMembers();
  const dayLabel = useDayLabel();
  const newestSeen = useRef<string | undefined>(undefined);
  const newMessagesLine = useRef<HTMLDivElement>(null);
  const shown = messagesOf(messages.data);
  const newest = shown.at(-1);
  const ready = messages.isSuccess && members.ready;
  const seenBy = seenByOf(readPositions.data?.readPositions ?? [], shown, members);

  useEffect(() => {
    if (!ready || newMessagesFrom === undefined) return;
    if (newest === undefined || newest.id === newestSeen.current) return;
    const opening = newestSeen.current === undefined;
    newestSeen.current = newest.id;
    if (opening && newMessagesLine.current !== null) {
      newMessagesLine.current.scrollIntoView({ block: "center" });
    } else if (opening || newest.authorId === members.viewerId) {
      end.current?.scrollIntoView({ block: "end" });
    }
  }, [ready, newMessagesFrom, newest, members.viewerId, end, newestSeen, newMessagesLine]);

  if (messages.isError) return <Alert tone="danger">{t("messages.loadFailed")}</Alert>;
  if (!ready) return null;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {messages.hasNextPage ? (
        <div className="flex justify-center">
          <Button
            variant="secondary"
            loading={messages.isFetchingNextPage}
            onClick={() => {
              void messages.fetchNextPage();
            }}
          >
            {t("messages.loadOlder")}
          </Button>
        </div>
      ) : null}
      {shown.length === 0 ? (
        <p className="m-0 type-body-sm text-subtle-foreground">{t("messages.empty")}</p>
      ) : (
        daysOf(shown, dayLabel).map((day) => (
          <section key={day.key} aria-label={day.label} className="flex flex-col gap-3">
            <h2 className="m-0 text-center type-label text-subtle-foreground">{day.label}</h2>
            <ol className="m-0 flex list-none flex-col gap-3 p-0">
              {day.messages.map((message) => (
                <li key={message.id} className="flex flex-col gap-1">
                  {message.id === newMessagesFrom ? (
                    <NewMessagesLine lineRef={newMessagesLine} />
                  ) : null}
                  <Message
                    conversation={conversation}
                    message={message}
                    members={members}
                    highlighted={message.id === highlighted}
                    onReply={onReply}
                    onShowMessage={onShowMessage}
                  />
                  <SeenBy
                    own={message.authorId === members.viewerId}
                    seenBy={seenBy.get(message.id) ?? []}
                    members={members}
                  />
                </li>
              ))}
            </ol>
          </section>
        ))
      )}
    </div>
  );
}

/** "New messages": an accent rule across the list, named for screen readers. */
function NewMessagesLine({ lineRef }: { readonly lineRef: RefObject<HTMLDivElement | null> }) {
  const { t } = useTranslation("chat");
  return (
    <div
      ref={lineRef}
      role="separator"
      aria-label={t("messages.newMessages")}
      className="mb-2 flex items-center gap-3 type-label text-indicator"
    >
      <span aria-hidden="true" className="h-px flex-1 bg-indicator" />
      <span aria-hidden="true">{t("messages.newMessages")}</span>
      <span aria-hidden="true" className="h-px flex-1 bg-indicator" />
    </div>
  );
}

/** Who has read up to a message, under it on its side; nothing when nobody has. */
function SeenBy({
  own,
  seenBy,
  members,
}: {
  readonly own: boolean;
  readonly seenBy: readonly Member[];
  readonly members: ChatMembers;
}) {
  const { t } = useTranslation("chat");
  if (seenBy.length === 0) return null;
  const names = seenBy.map((member) => members.nameOf(member.id));
  return (
    // Under another's bubble, past the sender's avatar (32px) and the gap beside it.
    <div className={cn("flex", own ? "justify-end" : "pl-10")}>
      <AvatarStack
        label={t("messages.seenBy", { names: names.join(", ") })}
        members={seenBy.map((member) => ({
          id: member.id,
          name: member.displayName,
          color: member.colour,
          ...(member.avatarUrl === null ? {} : { src: member.avatarUrl }),
        }))}
      />
    </div>
  );
}

/**
 * One message: its bubble, with the message it replies to, its reactions and its actions as its
 * flags allow, or the form editing it.
 */
function Message({
  conversation,
  message,
  members,
  highlighted,
  onReply,
  onShowMessage,
}: {
  readonly conversation: ChatConversation;
  readonly message: ChatMessage;
  readonly members: ChatMembers;
  readonly highlighted: boolean;
  readonly onReply: (message: ChatMessage) => void;
  readonly onShowMessage: (messageId: string) => void;
}) {
  const { t, i18n } = useTranslation("chat");
  const [open, setOpen] = useState<"edit" | "delete" | undefined>(undefined);
  const pin = usePin(conversation.id);
  const unpin = useUnpin(conversation.id);
  const own = message.authorId === members.viewerId;
  const deleted = message.deletedAt !== null;
  const author = members.memberOf(message.authorId);
  const name = members.nameOf(message.authorId);
  const tone = own ? "on-accent" : "default";
  const time = new Intl.DateTimeFormat(i18n.language, { timeStyle: "short" }).format(
    new Date(message.createdAt),
  );

  if (open === "edit" && !deleted) {
    return (
      <EditMessageForm
        conversation={conversation}
        message={message}
        members={members}
        onClose={() => {
          setOpen(undefined);
        }}
      />
    );
  }

  const items: MenuItem[] = [
    ...(message.can.reply
      ? [
          {
            label: t("messages.reply"),
            icon: <Icon name="reply" size={14} />,
            onSelect: () => {
              onReply(message);
            },
          },
        ]
      : []),
    ...(message.can.pin
      ? [
          message.pinned === null
            ? {
                label: t("messages.pin"),
                icon: <Icon name="pin" size={14} />,
                onSelect: () => {
                  pin.mutate(message.id);
                },
              }
            : {
                label: t("messages.unpin"),
                icon: <Icon name="pin-off" size={14} />,
                onSelect: () => {
                  unpin.mutate(message.id);
                },
              },
        ]
      : []),
    ...(message.can.edit
      ? [
          {
            label: t("messages.edit"),
            icon: <Icon name="pencil" size={14} />,
            onSelect: () => {
              setOpen("edit");
            },
          },
        ]
      : []),
    ...(message.can.delete
      ? [
          {
            label: t("messages.delete"),
            icon: <Icon name="trash-2" size={14} />,
            danger: true,
            onSelect: () => {
              setOpen("delete");
            },
          },
        ]
      : []),
  ];
  const picker = message.can.react ? (
    <ReactionPickerFor conversationId={conversation.id} message={message} members={members} />
  ) : null;
  const { replyTo } = message;
  const replyAuthor = replyTo === null ? "" : members.nameOf(replyTo.authorId);

  return (
    <>
      <MessageBubble
        id={messageElementId(message.id)}
        side={own ? "own" : "other"}
        highlighted={highlighted}
        {...(own
          ? {}
          : {
              sender: {
                name,
                // The avatar carries the member's colour; the bubble and the name don't (0007).
                avatar: (
                  <Avatar
                    // Initials from the plain name, never from the removed mark.
                    name={author?.displayName ?? name}
                    {...(author === undefined ? {} : { color: author.colour })}
                    {...(author === undefined || author.avatarUrl === null
                      ? {}
                      : { src: author.avatarUrl })}
                  />
                ),
              },
            })}
        time={time}
        dateTime={message.createdAt}
        {...(message.editedAt === null ? {} : { edited: t("messages.edited") })}
        {...(deleted ? { deleted: t("messages.deleted") } : {})}
        {...(message.pinned === null || deleted ? {} : { pinned: t("messages.pinned") })}
        {...(replyTo === null
          ? {}
          : {
              quote: (
                <MessageQuote
                  author={replyAuthor}
                  tone={tone}
                  label={t("reply.goTo", { name: replyAuthor })}
                  // Brings the original into view when it is loaded; otherwise nothing happens.
                  onClick={() => {
                    onShowMessage(replyTo.messageId);
                  }}
                  {...(replyTo.deleted || replyTo.text === null
                    ? { deleted: t("messages.deleted") }
                    : {})}
                >
                  {replyTo.text === null ? null : replyTo.text === "" ? (
                    <MessageFilesSummary
                      fileCount={replyTo.fileCount}
                      firstFileName={replyTo.firstFileName}
                    />
                  ) : (
                    <MessageText text={replyTo.text} members={members} tone={tone} />
                  )}
                </MessageQuote>
              ),
            })}
        {...(deleted || message.files.length === 0
          ? {}
          : { attachments: <MessageFiles files={message.files} /> })}
        {...(deleted || message.reactions.length === 0
          ? {}
          : {
              reactions: (
                <MessageReactions
                  conversationId={conversation.id}
                  message={message}
                  members={members}
                />
              ),
            })}
        {...(deleted || (items.length === 0 && picker === null)
          ? {}
          : {
              actions: (
                <div className="flex items-center">
                  {picker}
                  {items.length === 0 ? null : (
                    <Menu
                      align="end"
                      width={200}
                      items={items}
                      trigger={
                        <IconButton
                          label={t("messages.menu")}
                          variant="ghost"
                          icon={<Icon name="more-horizontal" size={16} />}
                        />
                      }
                    />
                  )}
                </div>
              ),
            })}
      >
        {message.text === "" ? undefined : (
          <MessageText text={message.text} members={members} tone={tone} />
        )}
      </MessageBubble>
      {open === "delete" ? (
        <DeleteMessageDialog
          conversationId={conversation.id}
          messageId={message.id}
          onClose={() => {
            setOpen(undefined);
          }}
        />
      ) : null}
    </>
  );
}

/**
 * A message's text in place of its bubble, with its mentions as names, saved with them as tokens
 * or put back as it was.
 */
function EditMessageForm({
  conversation,
  message,
  members,
  onClose,
}: {
  readonly conversation: ChatConversation;
  readonly message: ChatMessage;
  readonly members: ChatMembers;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("chat");
  const [value, setValue] = useState<MentionValue>(() =>
    composerValue(message.text, members.nameOf),
  );
  const edit = useEditMessage(conversation.id);
  const text = storedText(value);
  // A message with files may lose its text; one without needs some.
  const empty = text === "" && message.files.length === 0;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (empty) return;
    if (text === message.text) {
      onClose();
      return;
    }
    edit.mutate({ messageId: message.id, text }, { onSuccess: onClose });
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-2">
      <MentionTextarea
        aria-label={t("messages.editLabel")}
        listLabel={t("mentions.listLabel")}
        rows={3}
        maxLength={MESSAGE_TEXT_MAX_LENGTH}
        value={value}
        candidates={members.mentionCandidates(conversation)}
        onValueChange={setValue}
      />
      {edit.isError ? (
        <Alert tone="danger">{t(commonErrorKey(edit.error), { ns: "common" })}</Alert>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          {t("dialog.cancel")}
        </Button>
        <Button type="submit" loading={edit.isPending} disabled={empty}>
          {t("messages.save")}
        </Button>
      </div>
    </form>
  );
}

/** Deletes a message once the member confirms; it then shows as Message deleted. */
function DeleteMessageDialog({
  conversationId,
  messageId,
  onClose,
}: {
  readonly conversationId: string;
  readonly messageId: string;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("chat");
  const remove = useDeleteMessage(conversationId);
  return (
    <Dialog
      open
      tone="danger"
      title={t("messages.deleteTitle")}
      description={t("messages.deleteBody")}
      closeLabel={t("dialog.close")}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t("dialog.cancel")}
          </Button>
          <Button
            variant="danger"
            loading={remove.isPending}
            onClick={() => {
              remove.mutate(messageId, { onSuccess: onClose });
            }}
          >
            {t("messages.deleteConfirm")}
          </Button>
        </>
      }
    >
      {remove.isError ? <Alert tone="danger">{t("dialog.failed")}</Alert> : null}
    </Dialog>
  );
}
