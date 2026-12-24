import {
  MESSAGE_TEXT_MAX_LENGTH,
  QUICK_REACTIONS,
  mentionedMemberIds,
  shownMemberColour,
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
  ChatMessage as ChatMessageRow,
  MessageQuote,
  cn,
  useMediaQuery,
  useToast,
  type MentionValue,
  type ChatMessageGrouped,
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
import { ModuleLink } from "../../shell/module-link.tsx";
import { SIDE_BAR_QUERY } from "../../shell/side-bar-query.ts";
import { conversationIcons } from "./conversation-list.tsx";
import { separatesDanger, withDangerApart } from "./danger-apart.ts";
import { groupOf, positionIn } from "./group-messages.ts";
import { composerValue, storedText } from "./mention-text.ts";
import { MessageFiles } from "./message-files.tsx";
import { ClosePollDialog, MessagePoll, WhoVoted } from "./message-poll.tsx";
import { MessageReactions, QuickReaction, ReactionPickerFor } from "./message-reactions.tsx";
import { MessageSummary, summarised } from "./message-summary.tsx";
import { MessageText } from "./message-text.tsx";
import { messageElementId } from "./show-message.ts";
import { useLongPress } from "./use-long-press.ts";
import { useChatMembers, type ChatMembers } from "./use-chat-members.ts";
import { useStartDirectMessage, type StartDirectMessage } from "./use-start-direct-message.ts";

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
  // One for the list, so a second avatar clicked while the first opens waits for it too.
  const { start } = useStartDirectMessage();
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
          <section key={day.key} aria-label={label} className="relative flex flex-col">
            {/*
              The rule stays where its day starts, through the pill's middle (mt-3 plus half of
              h-6), so it never crosses the messages the stuck pill floats over.
            */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-4 top-6 h-px bg-border md:inset-x-6"
            />
            {/* Sticks to the top of the list while its day scrolls under it. */}
            <h2 className="pointer-events-none sticky top-2 z-sticky m-0 mt-3 mb-1.5 flex justify-center">
              <span className="flex h-6 items-center rounded-full border border-solid border-border bg-card px-3 type-label text-muted-foreground shadow-xs">
                {label}
              </span>
            </h2>
            {day.blocks.map((block) =>
              block.kind === "new-messages" ? (
                <NewMessagesLine key="new-messages" lineRef={newMessagesLine} />
              ) : (
                <ol key={block.key} className="m-0 flex list-none flex-col p-0">
                  {block.messages.map((message, index) => (
                    <li key={message.id} className="flex flex-col">
                      <Message
                        conversation={conversation}
                        message={message}
                        members={members}
                        grouped={positionIn(index, block.messages.length)}
                        highlighted={message.id === highlighted}
                        // In a direct message the other member's is the one already open.
                        {...(conversation.kind === "direct" ? {} : { onMessageAuthor: start })}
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
        {...(other === undefined ? {} : { color: shownMemberColour(other) })}
        {...(other === undefined || other.avatarUrl === null ? {} : { src: other.avatarUrl })}
        className="mb-2"
      />
      <h2 className="m-0 type-section-title text-foreground">{t("direct.sayHi", { name })}</h2>
      <p className="m-0 type-body-sm text-muted-foreground">{t("direct.start", { name })}</p>
    </div>
  );
}

/** "New messages": an Ember rule across the list with its label at the end, named for screen readers. */
function NewMessagesLine({ lineRef }: { readonly lineRef: RefObject<HTMLDivElement | null> }) {
  const { t } = useTranslation("chat");
  return (
    <div
      ref={lineRef}
      role="separator"
      aria-label={t("messages.newMessages")}
      className="my-1.5 flex items-center gap-2.5 px-4 md:px-6"
    >
      <span aria-hidden="true" className="h-px flex-1 bg-indicator" />
      <span aria-hidden="true" className="type-label font-semibold text-brand-subtle-foreground">
        {t("messages.newMessages")}
      </span>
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
    // At the end of the line, out of the way of the names and avatars on the left.
    <div className="flex justify-end px-4 pt-0.5 pb-1 md:px-6">
      <AvatarStack
        label={t("messages.seenBy", { names: names.join(", ") })}
        members={seenBy.map((member) => ({
          id: member.id,
          name: member.displayName,
          color: shownMemberColour(member),
          ...(member.avatarUrl === null ? {} : { src: member.avatarUrl }),
        }))}
      />
    </div>
  );
}

/**
 * One message: its row, with the message it replies to, its poll, its reactions and its actions as
 * its flags allow, or the form editing it. Another active member's avatar opens the direct message
 * with them when `onMessageAuthor` is given.
 */
function Message({
  conversation,
  message,
  members,
  grouped,
  highlighted,
  onMessageAuthor,
  onReply,
  onShowMessage,
}: {
  readonly conversation: ChatConversation;
  readonly message: ChatMessage;
  readonly members: ChatMembers;
  readonly grouped: ChatMessageGrouped;
  readonly highlighted: boolean;
  readonly onMessageAuthor?: StartDirectMessage["start"];
  readonly onReply: (message: ChatMessage) => void;
  readonly onShowMessage: (messageId: string) => void;
}) {
  const { t, i18n } = useTranslation("chat");
  const [open, setOpen] = useState<
    "edit" | "delete" | "sheet" | "close-poll" | "who-voted" | undefined
  >(undefined);
  const toast = useToast();
  const pin = usePin(conversation.id);
  const unpin = useUnpin(conversation.id);
  // On a phone a long press opens the actions in a sheet, in place of a toolbar on every message.
  const wide = useMediaQuery(SIDE_BAR_QUERY);
  const longPress = useLongPress(() => {
    setOpen("sheet");
  });
  const own = message.authorId === members.viewerId;
  const deleted = message.deletedAt !== null;
  const poll = deleted ? null : message.poll;
  const author = members.memberOf(message.authorId);
  const name = members.nameOf(message.authorId);
  const mentionsViewer =
    !own &&
    members.viewerId !== undefined &&
    mentionedMemberIds(message.text).includes(members.viewerId);
  const time = new Intl.DateTimeFormat(i18n.language, { timeStyle: "short" }).format(
    new Date(message.createdAt),
  );

  // Pinning takes no confirmation, so a failure shows as a toast.
  function showError(error: unknown) {
    toast.show({ tone: "danger", title: t(commonErrorKey(error), { ns: "common" }) });
  }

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

  const replyItem: MenuItem = {
    label: t("messages.reply"),
    icon: <Icon name="reply" size={14} />,
    onSelect: () => {
      onReply(message);
    },
  };
  const items: MenuItem[] = [
    ...(message.can.reply ? [replyItem] : []),
    ...(message.can.pin
      ? [
          message.pinned === null
            ? {
                label: t("messages.pin"),
                icon: <Icon name="pin" size={14} />,
                onSelect: () => {
                  pin.mutate(message.id, { onError: showError });
                },
              }
            : {
                label: t("messages.unpin"),
                icon: <Icon name="pin-off" size={14} />,
                onSelect: () => {
                  unpin.mutate(message.id, { onError: showError });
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
    ...(poll?.can.close === true
      ? [
          {
            label: t("poll.close"),
            icon: <Icon name="lock" size={14} />,
            onSelect: () => {
              setOpen("close-poll");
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
  const { replyTo } = message;
  const replyAuthor = replyTo === null ? "" : members.nameOf(replyTo.authorId);
  const hasActions = !deleted && (items.length > 0 || message.can.react);
  const close = () => {
    setOpen(undefined);
  };
  const avatar = (
    <Avatar
      size={wide ? "lg" : "md"}
      // Initials from the plain name, never from the removed mark.
      name={author?.displayName ?? name}
      {...(author === undefined ? {} : { color: shownMemberColour(author) })}
      {...(author === undefined || author.avatarUrl === null ? {} : { src: author.avatarUrl })}
    />
  );

  return (
    <>
      <ChatMessageRow
        id={messageElementId(message.id)}
        own={own}
        sender={{
          name,
          // The avatar carries the member's colour; the name and the text don't (0007).
          // Never one's own, nor a removed member's: the server opens no direct message with them.
          avatar:
            onMessageAuthor === undefined || own || author?.state !== "active" ? (
              avatar
            ) : (
              <button
                type="button"
                aria-label={t("direct.message", { name: author.displayName })}
                // The avatar keeps its size in the row; hit-area reaches the 44px touch target.
                className="relative hit-area flex cursor-pointer rounded-full border-0 bg-transparent p-0 transition-opacity duration-fast ease-out hover:opacity-80 active:opacity-70"
                onClick={() => {
                  onMessageAuthor({ id: author.id, name: author.displayName });
                }}
              >
                {avatar}
              </button>
            ),
        }}
        grouped={grouped}
        highlighted={highlighted}
        mentionsViewer={mentionsViewer}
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
                  {message.link === null ? null : <ModuleLink link={message.link} />}
                  {message.files.length === 0 ? null : <MessageFiles files={message.files} />}
                </>
              ),
            })}
        {...(poll === null
          ? {}
          : {
              poll: (
                <MessagePoll
                  conversationId={conversation.id}
                  messageId={message.id}
                  question={message.text}
                  poll={poll}
                  own={own}
                  members={members}
                  onShowVoters={() => {
                    setOpen("who-voted");
                  }}
                  onClosePoll={() => {
                    setOpen("close-poll");
                  }}
                />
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
                <MessageToolbar
                  conversationId={conversation.id}
                  message={message}
                  members={members}
                  // Reply has its own button on the toolbar, so its menu leaves it out.
                  items={items.filter((item) => item !== replyItem)}
                  onReply={onReply}
                />
              ),
            })}
      >
        {message.text === "" ? undefined : <MessageText text={message.text} members={members} />}
      </ChatMessageRow>
      {open === "sheet" ? (
        <MessageActionsSheet
          conversation={conversation}
          message={message}
          members={members}
          items={items}
          onClose={close}
        />
      ) : null}
      {open === "who-voted" && poll !== null ? (
        <WhoVoted question={message.text} poll={poll} members={members} onClose={close} />
      ) : null}
      {open === "close-poll" && poll !== null ? (
        <ClosePollDialog conversationId={conversation.id} messageId={message.id} onClose={close} />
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
 * A message's toolbar where the device can hover: the first three quick reactions, More reactions,
 * Reply, and a menu of the rest of its actions, as its flags allow.
 */
function MessageToolbar({
  conversationId,
  message,
  members,
  items,
  onReply,
}: {
  readonly conversationId: string;
  readonly message: ChatMessage;
  readonly members: ChatMembers;
  readonly items: readonly MenuItem[];
  readonly onReply: (message: ChatMessage) => void;
}) {
  const { t } = useTranslation("chat");
  return (
    <div className="flex items-center">
      {message.can.react ? (
        <>
          {QUICK_REACTIONS.slice(0, 3).map((emoji) => (
            <QuickReaction
              key={emoji}
              conversationId={conversationId}
              message={message}
              members={members}
              emoji={emoji}
            />
          ))}
          <span aria-hidden="true" className="mx-0.5 h-5 w-px bg-border" />
          <ReactionPickerFor conversationId={conversationId} message={message} members={members} />
        </>
      ) : null}
      {message.can.reply ? (
        <IconButton
          label={t("messages.reply")}
          variant="ghost"
          icon={<Icon name="reply" size={16} />}
          onClick={() => {
            onReply(message);
          }}
        />
      ) : null}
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
    <form onSubmit={submit} noValidate className="flex flex-col gap-2 px-4 py-2 md:px-6">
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
