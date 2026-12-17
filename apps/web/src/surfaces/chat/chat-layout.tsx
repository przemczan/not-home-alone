import {
  EmptyState,
  Icon,
  PageHeader,
  PageLayout,
  cn,
  useMediaQuery,
} from "@nothomealone/design-system";
import { Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useEffectEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { useConversations } from "../../api/chat.ts";
import { RouterIconButtonLink } from "../../shell/router-button-link.tsx";
import { SIDE_BAR_QUERY } from "../../shell/side-bar-query.ts";
import { ConversationList, type ConversationListState } from "./conversation-list.tsx";
import { conversationListOf, openableOf } from "./conversation-list-model.ts";
import { chatPath, conversationIdOf, conversationPath } from "./paths.ts";
import { useCanEdit } from "./use-can-edit.ts";
import { useChatMembers } from "./use-chat-members.ts";

/**
 * Chat's frame: from 768px the rooms and people beside the open conversation; under it the list
 * at `/chat` and the conversation alone, full screen, at `/chat/<id>`. The list stays mounted, with
 * its search and scroll, while the member moves between conversations, and Alt+↑ and Alt+↓ open
 * the previous and the next one from anywhere in Chat. Above it all, Chat's PageHeader, its one h1
 * where every page has it; on a phone with a conversation open, it leads back to the list.
 */
export function ChatLayout() {
  const { i18n, t } = useTranslation("chat");
  const pathname = useLocation({ select: (location) => location.pathname });
  const selectedId = conversationIdOf(pathname);
  const conversations = useConversations();
  const { members, viewerId, conversationName } = useChatMembers();
  const canEdit = useCanEdit();
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  const wide = useMediaQuery(SIDE_BAR_QUERY);

  const sections =
    conversations.isSuccess && members !== undefined
      ? conversationListOf({
          conversations: conversations.data.conversations,
          members,
          viewerId,
          canStart: canEdit,
          query,
          roomName: conversationName,
          unknownName: t("unknownMember"),
          locale: i18n.language,
        })
      : undefined;
  const state: ConversationListState = conversations.isError
    ? {
        status: "error",
        retry: () => {
          void conversations.refetch();
        },
        retrying: conversations.isFetching,
      }
    : sections === undefined
      ? { status: "loading" }
      : { status: "ready", sections };
  const openable = sections === undefined ? [] : openableOf(sections);

  // Reads the list as it is when the key is pressed, without listening again on every render.
  const step = useEffectEvent((event: KeyboardEvent) => {
    if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
    if (openable.length === 0) return;
    const at = openable.findIndex((conversation) => conversation.id === selectedId);
    const next =
      at === -1
        ? event.key === "ArrowDown"
          ? 0
          : openable.length - 1
        : at + (event.key === "ArrowDown" ? 1 : -1);
    const target = openable[next];
    if (target === undefined) return;
    event.preventDefault();
    void navigate({ to: conversationPath(target.id) });
  });

  useEffect(() => {
    document.addEventListener("keydown", step);
    return () => {
      document.removeEventListener("keydown", step);
    };
  }, []);

  const open = selectedId !== undefined;
  return (
    <PageLayout fill>
      {/* The page padding the split view leaves out under 1024px, so the title sits where every
          page has it; from 1024px PageLayout keeps the padding itself. */}
      <div className="flex-none px-4 pt-4 pb-3 md:px-page md:pt-page md:pb-4 lg:p-0">
        <PageHeader
          title={t("list.title")}
          back={
            open && !wide ? (
              <RouterIconButtonLink
                to={chatPath}
                label={t("conversation.backToChat")}
                icon={<Icon name="arrow-left" size={20} />}
              />
            ) : undefined
          }
        />
      </div>
      {/* From 1024px the split view is framed as a Card. Its panes round their own corners rather
          than the frame clipping them, which would cut off the @mentions list. */}
      <div className="flex min-h-0 flex-1 border-0 border-t border-solid border-border lg:rounded-lg lg:border lg:shadow-sm">
        <ConversationList
          state={state}
          selectedId={selectedId}
          query={query}
          onQueryChange={setQuery}
          canEdit={canEdit}
          className={cn(
            "flex-1 md:w-60 md:flex-none md:border-0 md:border-r md:border-solid md:border-border lg:w-75 lg:rounded-l-lg",
            open && "hidden md:flex",
          )}
        />
        <div className={cn("min-h-0 min-w-0 flex-1 flex-col", open ? "flex" : "hidden md:flex")}>
          <Outlet />
        </div>
      </div>
    </PageLayout>
  );
}

/** `/chat` from 768px, before a conversation is open. */
export function PickConversation() {
  const { t } = useTranslation("chat");
  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <EmptyState
        icon="messages-square"
        title={t("pick.title")}
        description={
          <>
            <span className="block">{t("pick.body")}</span>
            <span className="mt-2 block type-body-sm text-subtle-foreground">{t("pick.keys")}</span>
          </>
        }
      />
    </div>
  );
}
