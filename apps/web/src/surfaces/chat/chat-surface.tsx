import {
  CHAT_MODULE_KEY,
  chatEvents,
  conversationChangedEvent,
  conversationHiddenEvent,
  conversationShownEvent,
  moduleSwitchedEvent,
  permissionsChangedEvent,
  pinsChangedEvent,
  pollChangedEvent,
  reactionsChangedEvent,
  readPositionChangedEvent,
  typingEvent,
  type LiveEvent,
} from "@nothomealone/contracts";
import type { QueryKey } from "@tanstack/react-query";
import { createRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import {
  conversationQueryKey,
  conversationsQueryKey,
  fetchUnreadCount,
  messagesQueryKey,
  messagesQueryPrefix,
  pinsQueryKey,
  pinsQueryPrefix,
  readPositionsQueryKey,
  unreadCountQueryKey,
} from "../../api/chat.ts";
import type { WebSurface } from "../../shell/surfaces.ts";
import { ChatLayout, PickConversation } from "./chat-layout.tsx";
import { ConversationPage } from "./conversation-page.tsx";
import { SendToChatDialog } from "./send-to-chat-dialog.tsx";
import { ChatTodayCard } from "./today-card.tsx";
import { clearDrafts } from "./draft-store.ts";
import { clearTyping, handleTypingEvent } from "./typing-store.ts";

/** Typing changes no query: it goes to the typing line through `liveHandlers` instead. */
type ChatEventDefinition = Exclude<(typeof chatEvents)[number], typeof typingEvent>;

const queriedEvents = chatEvents.filter(
  (definition): definition is ChatEventDefinition => definition !== typingEvent,
);

type ConversationEventDefinition =
  typeof conversationShownEvent | typeof conversationChangedEvent | typeof conversationHiddenEvent;

function isConversationEvent(
  definition: ChatEventDefinition,
): definition is ConversationEventDefinition {
  return (
    definition === conversationShownEvent ||
    definition === conversationChangedEvent ||
    definition === conversationHiddenEvent
  );
}

/**
 * The queries an event of chat makes out of date. A conversation's event refetches the
 * conversations, whose list it changes, and that conversation, whose refetch finds a hidden one
 * gone (conversation-page.tsx). A message's refetches the conversations, which it moves up by
 * their last activity, and its messages. A reaction changes the message alone; a pin its
 * messages' pin marks, the pins and the conversation's pinned count; a poll its messages and the
 * pins, which may show it. A conversation's or a message's event also refetches the unread count
 * and the read positions, which a new or deleted message, or a member added or removed, can change;
 * a read position's moving refetches them, and the conversation and the list, whose unread counts
 * it changes. The conversation's id is read through the event's own schema, so a malformed event
 * refetches the conversations alone rather than a made-up key.
 */
function queriesOf(definition: ChatEventDefinition) {
  return (event: LiveEvent): readonly QueryKey[] => {
    const parsed = definition.schema.safeParse(event);
    if (!parsed.success) return [conversationsQueryKey];
    const { conversationId } = parsed.data;
    if (isConversationEvent(definition)) {
      return [
        conversationsQueryKey,
        conversationQueryKey(conversationId),
        unreadCountQueryKey,
        readPositionsQueryKey(conversationId),
      ];
    }
    if (definition === reactionsChangedEvent) return [messagesQueryKey(conversationId)];
    if (definition === pollChangedEvent) {
      return [messagesQueryKey(conversationId), pinsQueryKey(conversationId)];
    }
    if (definition === pinsChangedEvent) {
      return [
        messagesQueryKey(conversationId),
        pinsQueryKey(conversationId),
        conversationQueryKey(conversationId),
      ];
    }
    if (definition === readPositionChangedEvent) {
      return [
        readPositionsQueryKey(conversationId),
        conversationQueryKey(conversationId),
        conversationsQueryKey,
        unreadCountQueryKey,
      ];
    }
    return [
      conversationsQueryKey,
      messagesQueryKey(conversationId),
      unreadCountQueryKey,
      readPositionsQueryKey(conversationId),
    ];
  };
}

/** A hidden conversation's own queries, which no screen should open again on a cached copy. */
function hiddenConversationQueries(event: LiveEvent): readonly QueryKey[] {
  const parsed = conversationHiddenEvent.schema.safeParse(event);
  return parsed.success
    ? [
        conversationQueryKey(parsed.data.conversationId),
        messagesQueryKey(parsed.data.conversationId),
        readPositionsQueryKey(parsed.data.conversationId),
      ]
    : [];
}

/**
 * The queries a module switch or a permission change makes out of date: messages' links are
 * resolved on read, so every conversation's messages, its pins and the conversations' last
 * messages refetch to show a link's state as it is now.
 */
function linkedQueries(): readonly QueryKey[] {
  return [messagesQueryPrefix, pinsQueryPrefix, conversationsQueryKey];
}

/**
 * Chat: the rooms and people at `/chat`, and each conversation at `/chat/<id>`, beside them from
 * 768px. Its messages' links to other modules' items are resolved on read, so a module switched
 * on or off, or a change to the member's permission on one, refetches them. It offers Send to chat
 * on other modules' items to a member who may post (edit), through the shell's item-action slot.
 */
export const chatSurface: WebSurface = {
  key: CHAT_MODULE_KEY,
  navLabelKey: `${CHAT_MODULE_KEY}:name`,
  summaryKey: `${CHAT_MODULE_KEY}:summary`,
  navIcon: "message-circle",
  unreadCount: { queryKey: unreadCountQueryKey, queryFn: fetchUnreadCount },
  todayCard: ChatTodayCard,
  routes: (parent) => {
    // The list beside the conversation stays mounted while the member moves between them.
    const layoutRoute = createRoute({
      getParentRoute: () => parent,
      id: "chat-layout",
      component: ChatLayout,
    });
    const pickRoute = createRoute({
      getParentRoute: () => layoutRoute,
      path: "/",
      component: PickConversation,
    });
    const conversationRoute = createRoute({
      getParentRoute: () => layoutRoute,
      path: "$conversationId",
      component: ConversationRoute,
      staticData: { fullScreenOnPhone: true },
    });
    // Its return type is given, so the route's type doesn't depend on the component reading it.
    function ConversationRoute(): ReactNode {
      const { conversationId } = conversationRoute.useParams();
      // Keyed by the conversation, so nothing of one, such as a reply, carries over to another.
      return <ConversationPage key={conversationId} conversationId={conversationId} />;
    }
    return [layoutRoute.addChildren([pickRoute, conversationRoute])];
  },
  liveQueries: {
    ...Object.fromEntries(
      queriedEvents.map((definition) => [definition.type, queriesOf(definition)]),
    ),
    [moduleSwitchedEvent.type]: linkedQueries,
    [permissionsChangedEvent.type]: linkedQueries,
  },
  itemAction: {
    labelKey: `${CHAT_MODULE_KEY}:sendToChat.action`,
    icon: "send",
    needs: "edit",
    Dialog: SendToChatDialog,
  },
  liveRemovedQueries: { [conversationHiddenEvent.type]: hiddenConversationQueries },
  liveHandlers: { [typingEvent.type]: handleTypingEvent },
  // Who was typing, and what they had typed, is the signed-out member's to know, not the next one's.
  liveReset: () => {
    clearTyping();
    clearDrafts();
  },
};
