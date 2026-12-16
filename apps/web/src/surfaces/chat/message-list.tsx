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
  Drawer,
  EmptyState,
  ErrorState,
  Icon,
  IconButton,
  MentionTextarea,
  LoadingState,
  Menu,
  MessageBubble,
  MessageQuote,
  cn,
  useMediaQuery,
  type MentionValue,
  type MenuItem,
  type MessageBubbleGrouped,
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
import { ModuleLink } from "../../shell/module-link.tsx";
import { SIDE_BAR_QUERY } from "../../shell/side-bar-query.ts";
import { conversationIcons } from "./conversation-list.tsx";
import { separatesDanger, withDangerApart } from "./danger-apart.ts";
import { groupOf, positionIn } from "./group-messages.ts";
import { composerValue, storedText } from "./mention-text.ts";
import { MessageFiles } from "./message-files.tsx";
import { MessageReactions, ReactionPickerFor } from "./message-reactions.tsx";
import { MessageSummary, summarised } from "./message-summary.tsx";
import { MessageText } from "./message-text.tsx";
import { messageElementId } from "./show-message.ts";
import { useLongPress } from "./use-long-press.ts";
import { useChatMembers, type ChatMembers } from "./use-chat-members.ts";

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
 * A conversation's messages, oldest at the top, by day under a label that sticks while its day
 * scrolls, each member's messages in a row grouped under their name (group-messages.ts), with
 * "Load older messages" above them while there are more, "New messages" above the first the
 * member hadn't read as the page opened, and who has read up to each message under it. When it
 * opens it scrolls to "New messages" where that is loaded, otherwise `end`, at the bottom of the
 * scrolling list; it scrolls `end` into view again after the member's own post, never when
 * another's arrives while they read further up.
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

  if (messages.isError) {
    return (
      <ErrorState
        title={t("messages.loadFailed")}
        retryLabel={t("list.retry")}
        retrying={messages.isFetching}
        onRetry={() => {
          void messages.refetch();
        }}
        className="my-auto"
      />
    );
  }
  if (!ready) return <LoadingState label={t("messages.loading")} className="my-auto" />;
  if (shown.length === 0) return <NoMessagesYet conversation={conversation} members={members} />;

  return (
    <div className="flex min-w-0 flex-col pt-3">
      {messages.hasNextPage ? (
        <div className="flex justify-center">
          <Button
            variant="ghost"
            loading={messages.isFetchingNextPage}
            onClick={() => {
              void messages.fetchNextPage();
            }}
          >
            {t("messages.loadOlder")}
          </Button>
        </div>
      ) : null}
      {groupOf(shown, newMessagesFrom).map((day) => {
        const label = dayLabel(day.at);
        return (
          <section key={day.key} aria-label={label} className="flex flex-col">
            {/* Sticks to the top of the list while its day scrolls under it. */}
            <h2 className="pointer-events-none sticky top-2 z-sticky m-0 mt-4 mb-1 flex justify-center">
              <span className="rounded-full border border-solid border-border bg-card px-3 py-0.5 type-label text-muted-foreground shadow-xs">
                {label}
              </span>
            </h2>
            {day.blocks.map((block) =>
              block.kind === "new-messages" ? (
                <NewMessagesLine key="new-messages" lineRef={newMessagesLine} />
              ) : (
                <ol key={block.key} className="m-0 mt-4 flex list-none flex-col gap-0.5 p-0">
                  {block.messages.map((message, index) => (
                    <li key={message.id} className="flex flex-col gap-1">
                      <Message
                        conversation={conversation}
                        message={message}
                        members={members}
                        grouped={positionIn(index, block.messages.length)}
                        highlighted={message.id === highlighted}
                        onReply={onReply}
                        onShowMessage={onShowMessage}
                      />
                      <SeenBy seenBy={seenBy.get(message.id) ?? []} members={members} />
                    </li>
                  ))}
                </ol>
              ),
            )}
          </section>
        );
      })}
    </div>
  );
}

/**
 * A conversation with no messages: "Say hi" with the other member's avatar in a direct message, or
 * who sees a room.
 */
function NoMessagesYet({
  conversation,
  members,
}: {
  readonly conversation: ChatConversation;
  readonly members: ChatMembers;
}) {
  const { t } = useTranslation("chat");
  if (conversation.kind !== "direct") {
    return (
      <EmptyState
        icon={conversationIcons[conversation.kind]}
        title={t("messages.empty")}
        description={
          conversation.kind === "private-room" ? t("room.emptyPrivate") : t("room.emptyFamily")
        }
        className="my-auto"
      />
    );
  }
  const otherId = conversation.memberIds.find((memberId) => memberId !== members.viewerId);
  const other = otherId === undefined ? undefined : members.memberOf(otherId);
  const name = other?.displayName ?? t("unknownMember");
  return (
    <div className="m-auto flex max-w-90 flex-col items-center gap-2 px-4 py-8 text-center">
      <Avatar
        size="xl"
        name={name}
        {...(other === undefined ? {} : { color: other.colour })}
        {...(other === undefined || other.avatarUrl === null ? {} : { src: other.avatarUrl })}
        className="mb-2"
      />
      <h2 className="m-0 type-section-title text-foreground">{t("direct.sayHi", { name })}</h2>
      <p className="m-0 type-body-sm text-muted-foreground">{t("direct.start", { name })}</p>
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
      className="mt-4 flex items-center gap-3"
    >
      <span aria-hidden="true" className="h-px flex-1 bg-indicator opacity-70" />
      <span
        aria-hidden="true"
        className="rounded-full bg-brand-subtle px-2.5 py-0.5 type-label font-semibold text-brand-subtle-foreground"
      >
        {t("messages.newMessages")}
      </span>
      <span aria-hidden="true" className="h-px flex-1 bg-indicator opacity-70" />
    </div>
  );
}

/** Who has read up to a message, under it at the right; nothing when nobody has. */
function SeenBy({
  seenBy,
  members,
}: {
  readonly seenBy: readonly Member[];
  readonly members: ChatMembers;
}) {
  const { t } = useTranslation("chat");
  if (seenBy.length === 0) return null;
  const names = seenBy.map((member) => members.nameOf(member.id));
  return (
    // At the right for every message, out of the way of a group's bubbles on the left.
    <div className="flex justify-end">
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
  grouped,
  highlighted,
  onReply,
  onShowMessage,
}: {
  readonly conversation: ChatConversation;
  readonly message: ChatMessage;
  readonly members: ChatMembers;
  readonly grouped: MessageBubbleGrouped;
  readonly highlighted: boolean;
  readonly onReply: (message: ChatMessage) => void;
  readonly onShowMessage: (messageId: string) => void;
}) {
  const { t, i18n } = useTranslation("chat");
  const [open, setOpen] = useState<"edit" | "delete" | "sheet" | undefined>(undefined);
  const pin = usePin(conversation.id);
  const unpin = useUnpin(conversation.id);
  // On a phone a long press opens the actions in a sheet, in place of a toolbar by every bubble.
  const wide = useMediaQuery(SIDE_BAR_QUERY);
  const longPress = useLongPress(() => {
    setOpen("sheet");
  });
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
  const hasActions = !deleted && (items.length > 0 || picker !== null);
  const close = () => {
    setOpen(undefined);
  };

  return (
    <>
      <MessageBubble
        id={messageElementId(message.id)}
        side={own ? "own" : "other"}
        grouped={grouped}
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
                  {replyTo.text === null ? null : (
                    <MessageSummary
                      message={{ ...replyTo, text: replyTo.text }}
                      members={members}
                      tone={tone}
                    />
                  )}
                </MessageQuote>
              ),
            })}
        {...(deleted || (message.link === null && message.files.length === 0)
          ? {}
          : {
              attachments: (
                <>
                  {message.link === null ? null : (
                    // On the viewer's own accent bubble the link's plain states would be unreadable.
                    <div className="min-w-0 rounded-lg bg-card">
                      <ModuleLink link={message.link} />
                    </div>
                  )}
                  {message.files.length === 0 ? null : <MessageFiles files={message.files} />}
                </>
              ),
            })}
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
        {...(hasActions && !wide ? longPress : {})}
        {...(!hasActions || !wide
          ? {}
          : {
              actions: (
                <div className="flex items-center">
                  {picker}
                  {items.length === 0 ? null : (
                    <Menu
                      align="end"
                      width={200}
                      items={withDangerApart(items)}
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
      {open === "sheet" ? (
        <MessageActionsSheet
          conversation={conversation}
          message={message}
          members={members}
          items={items}
          onClose={close}
        />
      ) : null}
      {open === "delete" ? (
        <DeleteMessageDialog
          conversationId={conversation.id}
          messageId={message.id}
          onClose={close}
        />
      ) : null}
    </>
  );
}

/**
 * A message's actions on a phone, opened by a long press: the message it is about, its reactions
 * in place, then the same actions its menu has from 768px.
 */
function MessageActionsSheet({
  conversation,
  message,
  members,
  items,
  onClose,
}: {
  readonly conversation: ChatConversation;
  readonly message: ChatMessage;
  readonly members: ChatMembers;
  readonly items: readonly MenuItem[];
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("chat");
  return (
    <Drawer
      open
      placement="bottom"
      title={t("messages.menu")}
      closeLabel={t("dialog.close")}
      onClose={onClose}
    >
      <div className="flex flex-col gap-3">
        <p className="m-0 line-clamp-2 type-body-sm text-muted-foreground">
          <strong className="font-semibold text-foreground">
            {members.nameOf(message.authorId)}
          </strong>{" "}
          <MessageSummary message={summarised(message)} members={members} />
        </p>
        {message.can.react ? (
          <ReactionPickerFor
            conversationId={conversation.id}
            message={message}
            members={members}
            inline
            onPicked={onClose}
          />
        ) : null}
        <ul className="m-0 flex list-none flex-col p-0">
          {items.map((item, index) => [
            separatesDanger(items, index) ? (
              <li
                key={`${String(index)}-separator`}
                role="separator"
                className="my-1 h-px bg-border"
              />
            ) : null,
            <li key={index}>
              <button
                type="button"
                className={cn(
                  "flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-sm border-0 bg-transparent px-2 text-left type-body hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring [&_svg]:size-5",
                  item.danger === true ? "text-destructive-text" : "text-foreground",
                )}
                onClick={() => {
                  // Edit and Delete open their own form in its place, so close first.
                  onClose();
                  item.onSelect?.();
                }}
              >
                {item.icon}
                {item.label}
              </button>
            </li>,
          ])}
        </ul>
      </div>
    </Drawer>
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
  // A message with files or a link may lose its text; one without needs some.
  const empty = text === "" && message.files.length === 0 && message.link === null;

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
        // Opened from the menu or the sheet, so the text is ready to change.
        autoFocus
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
