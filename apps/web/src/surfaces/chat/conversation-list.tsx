import type { ChatConversation, ConversationKind } from "@nothomealone/contracts";
import {
  Avatar,
  Badge,
  EmptyState,
  ErrorState,
  Icon,
  IconButton,
  Input,
  LoadingState,
  cn,
  type IconName,
} from "@nothomealone/design-system";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useState, type KeyboardEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { prefetchConversation } from "../../api/chat.ts";
import { shownCount } from "../../shell/shown-count.ts";
import type {
  ConversationListSections,
  PersonEntry,
  RoomEntry,
} from "./conversation-list-model.ts";
import { NewRoomDialog } from "./new-room-dialog.tsx";
import { conversationPath } from "./paths.ts";
import { useStartDirectMessage } from "./use-start-direct-message.ts";

/** Each kind of conversation's icon, in the list and in its header. */
export const conversationIcons = {
  general: "house",
  "family-room": "hash",
  "private-room": "lock",
  direct: "user",
} as const satisfies Record<ConversationKind, IconName>;

/** The list's own state: its conversations loading, failed or there. */
export type ConversationListState =
  | { readonly status: "loading" }
  | { readonly status: "error"; readonly retry: () => void; readonly retrying: boolean }
  | { readonly status: "ready"; readonly sections: ConversationListSections };

export interface ConversationListProps {
  readonly state: ConversationListState;
  /** The conversation open beside the list, if any. */
  readonly selectedId: string | undefined;
  readonly query: string;
  readonly onQueryChange: (query: string) => void;
  /** Whether the member may start rooms and direct messages. */
  readonly canEdit: boolean;
  readonly className?: string;
}

/**
 * Search, then Rooms and People. A room, or a person the member has a direct message with, leads
 * to it; a person without one makes it on a click and then opens it. Pointing at an entry reads
 * its conversation ahead. ↑ and ↓ move between the entries.
 */
export function ConversationList({
  state,
  selectedId,
  query,
  onQueryChange,
  canEdit,
  className,
}: ConversationListProps) {
  const { t } = useTranslation("chat");
  const [newRoomOpen, setNewRoomOpen] = useState(false);

  return (
    <nav
      aria-label={t("list.title")}
      className={cn("flex min-h-0 min-w-0 flex-col bg-card", className)}
    >
      <div className="flex flex-col gap-3 px-4 pt-4 pb-2">
        <h1 className="m-0 type-page-title text-foreground">{t("list.title")}</h1>
        <Input
          type="search"
          aria-label={t("list.search")}
          placeholder={t("list.search")}
          autoComplete="off"
          iconLeft={<Icon name="search" size={16} />}
          value={query}
          onChange={(event) => {
            onQueryChange(event.target.value);
          }}
        />
      </div>
      <div
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-2 pb-4"
        onKeyDown={moveFocus}
      >
        {state.status === "loading" ? (
          <LoadingState label={t("list.loading")} rows={6} className="px-2" />
        ) : state.status === "error" ? (
          <ErrorState
            title={t("list.loadFailed")}
            onRetry={state.retry}
            retryLabel={t("list.retry")}
            retrying={state.retrying}
          />
        ) : (
          <Sections
            sections={state.sections}
            selectedId={selectedId}
            query={query}
            canEdit={canEdit}
            onNewRoom={() => {
              setNewRoomOpen(true);
            }}
          />
        )}
      </div>
      {newRoomOpen ? (
        <NewRoomDialog
          onClose={() => {
            setNewRoomOpen(false);
          }}
        />
      ) : null}
    </nav>
  );
}

function Sections({
  sections,
  selectedId,
  query,
  canEdit,
  onNewRoom,
}: {
  readonly sections: ConversationListSections;
  readonly selectedId: string | undefined;
  readonly query: string;
  readonly canEdit: boolean;
  readonly onNewRoom: () => void;
}) {
  const { t } = useTranslation("chat");
  const searching = query.trim() !== "";
  if (searching && sections.rooms.length === 0 && sections.people.length === 0) {
    return <EmptyState icon="search" title={t("list.noMatch", { query: query.trim() })} compact />;
  }
  return (
    <>
      {searching && sections.rooms.length === 0 ? null : (
        <ListSection
          title={t("list.rooms")}
          action={
            canEdit ? (
              <IconButton
                variant="ghost"
                label={t("list.newRoom")}
                icon={<Icon name="plus" size={16} />}
                onClick={onNewRoom}
              />
            ) : null
          }
        >
          {sections.rooms.map((room) => (
            <RoomRow key={room.key} room={room} selected={room.conversation.id === selectedId} />
          ))}
        </ListSection>
      )}
      {sections.people.length === 0 ? null : (
        <ListSection title={t("list.people")}>
          <PeopleRows people={sections.people} selectedId={selectedId} />
        </ListSection>
      )}
    </>
  );
}

function ListSection({
  title,
  action,
  children,
}: {
  readonly title: string;
  readonly action?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <section aria-label={title} className="flex flex-col">
      <div className="flex min-h-control-md items-center justify-between gap-2 pr-1 pl-2">
        <h2 className="m-0 type-label text-muted-foreground">{title}</h2>
        {action}
      </div>
      <ul className="m-0 flex list-none flex-col gap-0.5 p-0">{children}</ul>
    </section>
  );
}

function RoomRow({ room, selected }: { readonly room: RoomEntry; readonly selected: boolean }) {
  const { t } = useTranslation("chat");
  const { conversation } = room;
  return (
    <li>
      <ConversationLink conversation={conversation} selected={selected}>
        <span
          title={t(`kind.${conversation.kind}`)}
          className="flex size-8 flex-none items-center justify-center rounded-md bg-muted text-muted-foreground"
        >
          <Icon name={conversationIcons[conversation.kind]} size={16} />
          <span className="sr-only">{t(`kind.${conversation.kind}`)}</span>
        </span>
        <RowName name={room.name} unread={conversation.unreadCount} />
      </ConversationLink>
    </li>
  );
}

/** The people, one opening its direct message at a time, with the one opening marked busy. */
function PeopleRows({
  people,
  selectedId,
}: {
  readonly people: readonly PersonEntry[];
  readonly selectedId: string | undefined;
}) {
  const { opening, start } = useStartDirectMessage();

  return people.map((person) => (
    <li key={person.key}>
      {person.conversation === undefined ? (
        <button
          type="button"
          data-list-row=""
          aria-busy={opening === person.member?.id ? true : undefined}
          className={rowClassName(false)}
          onClick={() => {
            if (person.member !== undefined) start({ id: person.member.id, name: person.name });
          }}
        >
          <PersonRowContent person={person} opening={opening === person.member?.id} />
        </button>
      ) : (
        <ConversationLink
          conversation={person.conversation}
          selected={person.conversation.id === selectedId}
        >
          <PersonRowContent person={person} opening={false} />
        </ConversationLink>
      )}
    </li>
  ));
}

function PersonRowContent({
  person,
  opening,
}: {
  readonly person: PersonEntry;
  readonly opening: boolean;
}) {
  const { t } = useTranslation("chat");
  const { member } = person;
  return (
    <>
      <Avatar
        name={person.name}
        {...(member === undefined ? {} : { color: member.colour })}
        {...(member === undefined || member.avatarUrl === null ? {} : { src: member.avatarUrl })}
        className={cn(person.removed && "opacity-60")}
      />
      <RowName
        name={person.name}
        unread={person.conversation?.unreadCount ?? 0}
        muted={person.removed}
      />
      {person.removed ? (
        <span className="flex-none type-body-sm text-subtle-foreground">{t("list.removed")}</span>
      ) : null}
      {opening ? (
        <Icon
          name="loader-circle"
          size={16}
          className="flex-none animate-spin text-muted-foreground"
        />
      ) : null}
    </>
  );
}

/** A row's name, in semibold with the count beside it while it has unread messages. */
function RowName({
  name,
  unread,
  muted = false,
}: {
  readonly name: string;
  readonly unread: number;
  readonly muted?: boolean;
}) {
  const { t } = useTranslation("chat");
  return (
    <>
      <span
        className={cn(
          "min-w-0 flex-1 truncate type-body",
          // Semibold is the scale's heaviest weight, so the others step down to medium.
          unread > 0 ? "font-semibold text-foreground" : "font-medium",
          muted ? "text-subtle-foreground" : "text-foreground",
        )}
      >
        {name}
      </span>
      {unread > 0 ? (
        <Badge tone="accent" size="sm" mono>
          <span aria-hidden="true">{shownCount(unread)}</span>
          <span className="sr-only">{t("list.unread", { count: unread })}</span>
        </Badge>
      ) : null}
    </>
  );
}

/** A row leading to a conversation, which it reads ahead as the member points at it. */
function ConversationLink({
  conversation,
  selected,
  children,
}: {
  readonly conversation: ChatConversation;
  readonly selected: boolean;
  readonly children: ReactNode;
}) {
  const queryClient = useQueryClient();
  const prefetch = () => {
    prefetchConversation(queryClient, conversation.id);
  };
  return (
    <Link
      to={conversationPath(conversation.id)}
      data-list-row=""
      aria-current={selected ? "page" : undefined}
      className={rowClassName(selected)}
      onPointerEnter={prefetch}
      onFocus={prefetch}
    >
      {children}
    </Link>
  );
}

function rowClassName(selected: boolean): string {
  return cn(
    "relative flex min-h-13 w-full cursor-pointer items-center gap-3 rounded-md border-0 px-2 text-left no-underline md:min-h-row",
    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
    selected
      ? "bg-row-selected before:absolute before:inset-y-2 before:-left-2 before:w-0.75 before:rounded-r-sm before:bg-indicator"
      : "bg-transparent hover:bg-row-hover",
  );
}

/** ↑ and ↓ move between the rows, Home and End to the first and the last. */
function moveFocus(event: KeyboardEvent<HTMLElement>) {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
  const rows = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-list-row]")];
  const at = rows.findIndex((row) => row === document.activeElement);
  if (at === -1) return;
  const next =
    event.key === "Home"
      ? 0
      : event.key === "End"
        ? rows.length - 1
        : Math.min(Math.max(at + (event.key === "ArrowDown" ? 1 : -1), 0), rows.length - 1);
  event.preventDefault();
  rows[next]?.focus();
}
