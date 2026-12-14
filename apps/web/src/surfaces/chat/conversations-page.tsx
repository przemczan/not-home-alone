import type { ChatConversation, ConversationKind } from "@nothomealone/contracts";
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Icon,
  Menu,
  PageHeader,
  cn,
  type IconName,
} from "@nothomealone/design-system";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useConversations } from "../../api/chat.ts";
import { shownCount } from "../../shell/shown-count.ts";
import {
  NewDirectMessageDialog,
  NewPrivateRoomDialog,
  NewRoomDialog,
} from "./new-conversation-dialogs.tsx";
import { conversationPath } from "./paths.ts";
import { useCanEdit } from "./use-can-edit.ts";
import { useChatMembers } from "./use-chat-members.ts";

/** Each kind of conversation's icon, on its card and in its screen's header. */
export const conversationIcons = {
  general: "message-circle",
  "family-room": "users",
  "private-room": "lock",
  direct: "user",
} as const satisfies Record<ConversationKind, IconName>;

/**
 * The conversations the member sees: General first, then the rest as the server orders them, by
 * their latest message; with edit, a menu to start a room, a private room or a direct message.
 */
export function ConversationsPage() {
  const { t } = useTranslation("chat");
  const conversations = useConversations();
  const canEdit = useCanEdit();
  const shown = conversations.data?.conversations ?? [];
  // The server lists General first already; this keeps it first whatever the order.
  const ordered = [
    ...shown.filter((conversation) => conversation.kind === "general"),
    ...shown.filter((conversation) => conversation.kind !== "general"),
  ];

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader title={t("list.title")} actions={canEdit ? <NewConversationMenu /> : null} />
      {conversations.isError ? <Alert tone="danger">{t("list.loadFailed")}</Alert> : null}
      {conversations.isSuccess ? (
        <ul aria-label={t("list.title")} className="m-0 flex list-none flex-col gap-3 p-0">
          {ordered.map((conversation) => (
            <li key={conversation.id}>
              <ConversationCard conversation={conversation} />
            </li>
          ))}
        </ul>
      ) : null}
      {conversations.isSuccess && ordered.every(({ kind }) => kind === "general") ? (
        <Card padding="none">
          <EmptyState
            icon="message-circle"
            title={t(canEdit ? "list.empty" : "list.emptyViewOnly")}
            compact
          />
        </Card>
      ) : null}
    </div>
  );
}

/** "New": a room, a private room or a direct message, each in its own dialog. */
function NewConversationMenu() {
  const { t } = useTranslation("chat");
  const [open, setOpen] = useState<"room" | "private" | "direct" | undefined>(undefined);

  function close() {
    setOpen(undefined);
  }

  return (
    <>
      <Menu
        align="end"
        width={240}
        items={[
          {
            label: t("new.room"),
            icon: <Icon name="users" size={14} />,
            onSelect: () => {
              setOpen("room");
            },
          },
          {
            label: t("new.privateRoom"),
            icon: <Icon name="lock" size={14} />,
            onSelect: () => {
              setOpen("private");
            },
          },
          {
            label: t("new.directMessage"),
            icon: <Icon name="user" size={14} />,
            onSelect: () => {
              setOpen("direct");
            },
          },
        ]}
        trigger={<Button iconLeft={<Icon name="plus" size={14} />}>{t("new.menu")}</Button>}
      />
      {open === "room" ? <NewRoomDialog onClose={close} /> : null}
      {open === "private" ? <NewPrivateRoomDialog onClose={close} /> : null}
      {open === "direct" ? <NewDirectMessageDialog onClose={close} /> : null}
    </>
  );
}

/**
 * A conversation as a card: its kind's icon and its name, leading to it; with unread messages, the
 * name in bold and their count in the accent, "99+" above 99.
 */
function ConversationCard({ conversation }: { readonly conversation: ChatConversation }) {
  const { t } = useTranslation("chat");
  const { conversationName } = useChatMembers();
  const unread = conversation.unreadCount;
  return (
    <Link
      to={conversationPath(conversation.id)}
      className="flex min-h-row items-center gap-3 rounded-lg border border-solid border-border bg-card px-4 py-3 text-foreground no-underline hover:border-border-strong hover:bg-accent focus-visible:shadow-focus"
    >
      <span title={t(`kind.${conversation.kind}`)} className="flex-none text-subtle-foreground">
        <Icon name={conversationIcons[conversation.kind]} size={16} />
        <span className="sr-only">{t(`kind.${conversation.kind}`)}</span>
      </span>
      <span
        className={cn(
          "min-w-0 flex-1 type-body wrap-anywhere",
          // Semibold is the scale's heaviest weight, so the others step down to medium.
          unread > 0 ? "font-semibold" : "font-medium",
        )}
      >
        {conversationName(conversation)}
      </span>
      {unread > 0 ? (
        <Badge tone="accent" size="sm" mono>
          <span aria-hidden="true">{shownCount(unread)}</span>
          <span className="sr-only">{t("list.unread", { count: unread })}</span>
        </Badge>
      ) : null}
    </Link>
  );
}
