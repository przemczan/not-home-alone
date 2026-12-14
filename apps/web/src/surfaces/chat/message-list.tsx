import { MESSAGE_TEXT_MAX_LENGTH, type ChatMessage } from "@nothomealone/contracts";
import {
  Alert,
  Avatar,
  Button,
  Dialog,
  Icon,
  IconButton,
  Menu,
  MessageBubble,
  Textarea,
  type MenuItem,
} from "@nothomealone/design-system";
import { useEffect, useRef, useState, type FormEvent, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { messagesOf, useDeleteMessage, useEditMessage, useMessages } from "../../api/chat.ts";
import { commonErrorKey } from "../../shell/errors.ts";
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
 * A conversation's messages, oldest at the top, under a heading for each day, with "Load older
 * messages" above them while there are more. It scrolls `end` into view, which the screen puts
 * below the composer, when it opens and after the member's own post, so the newest message and
 * the composer both show; never when another's arrives while they read further up.
 */
export function MessageList({
  conversationId,
  end,
}: {
  readonly conversationId: string;
  readonly end: RefObject<HTMLElement | null>;
}) {
  const { t } = useTranslation("chat");
  const messages = useMessages(conversationId);
  const members = useChatMembers();
  const dayLabel = useDayLabel();
  const newestSeen = useRef<string | undefined>(undefined);
  const shown = messagesOf(messages.data);
  const newest = shown.at(-1);
  const ready = messages.isSuccess && members.ready;

  useEffect(() => {
    if (!ready || newest === undefined || newest.id === newestSeen.current) return;
    const opening = newestSeen.current === undefined;
    newestSeen.current = newest.id;
    if (opening || newest.authorId === members.viewerId) {
      end.current?.scrollIntoView({ block: "end" });
    }
  }, [ready, newest, members.viewerId, end, newestSeen]);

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
        <p className="m-0 type-body-sm text-fg-3">{t("messages.empty")}</p>
      ) : (
        daysOf(shown, dayLabel).map((day) => (
          <section key={day.key} aria-label={day.label} className="flex flex-col gap-3">
            <h2 className="m-0 text-center type-label text-fg-3">{day.label}</h2>
            <ol className="m-0 flex list-none flex-col gap-3 p-0">
              {day.messages.map((message) => (
                <li key={message.id}>
                  <Message conversationId={conversationId} message={message} members={members} />
                </li>
              ))}
            </ol>
          </section>
        ))
      )}
    </div>
  );
}

/** One message: its bubble with its actions, or the form editing it. */
function Message({
  conversationId,
  message,
  members,
}: {
  readonly conversationId: string;
  readonly message: ChatMessage;
  readonly members: ChatMembers;
}) {
  const { t, i18n } = useTranslation("chat");
  const [open, setOpen] = useState<"edit" | "delete" | undefined>(undefined);
  const own = message.authorId === members.viewerId;
  const deleted = message.deletedAt !== null;
  const author = members.memberOf(message.authorId);
  const name = members.nameOf(message.authorId);
  const time = new Intl.DateTimeFormat(i18n.language, { timeStyle: "short" }).format(
    new Date(message.createdAt),
  );

  if (open === "edit" && !deleted) {
    return (
      <EditMessageForm
        conversationId={conversationId}
        message={message}
        onClose={() => {
          setOpen(undefined);
        }}
      />
    );
  }

  const items: MenuItem[] = [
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

  return (
    <>
      <MessageBubble
        side={own ? "own" : "other"}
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
        {...(deleted || items.length === 0
          ? {}
          : {
              actions: (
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
              ),
            })}
      >
        {message.text}
      </MessageBubble>
      {open === "delete" ? (
        <DeleteMessageDialog
          conversationId={conversationId}
          messageId={message.id}
          onClose={() => {
            setOpen(undefined);
          }}
        />
      ) : null}
    </>
  );
}

/** A message's text in place of its bubble, saved or put back as it was. */
function EditMessageForm({
  conversationId,
  message,
  onClose,
}: {
  readonly conversationId: string;
  readonly message: ChatMessage;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation("chat");
  const [text, setText] = useState(message.text);
  const edit = useEditMessage(conversationId);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = text.trim();
    if (trimmed === "") return;
    if (trimmed === message.text) {
      onClose();
      return;
    }
    edit.mutate({ messageId: message.id, text: trimmed }, { onSuccess: onClose });
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-2">
      <Textarea
        aria-label={t("messages.editLabel")}
        rows={3}
        maxLength={MESSAGE_TEXT_MAX_LENGTH}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
        }}
      />
      {edit.isError ? (
        <Alert tone="danger">{t(commonErrorKey(edit.error), { ns: "common" })}</Alert>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          {t("dialog.cancel")}
        </Button>
        <Button type="submit" loading={edit.isPending} disabled={text.trim() === ""}>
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
