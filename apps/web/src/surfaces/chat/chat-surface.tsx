import {
  CHAT_MODULE_KEY,
  chatEvents,
  conversationChangedEvent,
  conversationHiddenEvent,
  conversationShownEvent,
  type LiveEvent,
} from "@nothomealone/contracts";
import type { QueryKey } from "@tanstack/react-query";
import { createRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { conversationQueryKey, conversationsQueryKey, messagesQueryKey } from "../../api/chat.ts";
import type { WebSurface } from "../../shell/surfaces.ts";
import { ConversationPage } from "./conversation-page.tsx";
import { ConversationsPage } from "./conversations-page.tsx";

type ChatEventDefinition = (typeof chatEvents)[number];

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
 * The queries an event of chat makes out of date. Every event makes the conversations out of
 * date: a conversation shown, changed or hidden changes the list, and a message moves its
 * conversation up by its last activity. A conversation's event refetches that conversation, whose
 * refetch finds a hidden one gone (conversation-page.tsx); a message's refetches its messages. The
 * conversation's id is read through the event's own schema, so a malformed event refetches the
 * conversations alone rather than a made-up key.
 */
function queriesOf(definition: ChatEventDefinition) {
  return (event: LiveEvent): readonly QueryKey[] => {
    const parsed = definition.schema.safeParse(event);
    if (!parsed.success) return [conversationsQueryKey];
    const { conversationId } = parsed.data;
    return isConversationEvent(definition)
      ? [conversationsQueryKey, conversationQueryKey(conversationId)]
      : [conversationsQueryKey, messagesQueryKey(conversationId)];
  };
}

/** A hidden conversation's own queries, which no screen should open again on a cached copy. */
function hiddenConversationQueries(event: LiveEvent): readonly QueryKey[] {
  const parsed = conversationHiddenEvent.schema.safeParse(event);
  return parsed.success
    ? [
        conversationQueryKey(parsed.data.conversationId),
        messagesQueryKey(parsed.data.conversationId),
      ]
    : [];
}

/** Chat: the conversations at `/chat`, each at `/chat/<id>`. */
export const chatSurface: WebSurface = {
  key: CHAT_MODULE_KEY,
  navLabelKey: `${CHAT_MODULE_KEY}:name`,
  navIcon: "message-circle",
  routes: (parent) => {
    const conversationsRoute = createRoute({
      getParentRoute: () => parent,
      path: "/",
      component: ConversationsPage,
    });
    const conversationRoute = createRoute({
      getParentRoute: () => parent,
      path: "$conversationId",
      component: ConversationRoute,
    });
    // Its return type is given, so the route's type doesn't depend on the component reading it.
    function ConversationRoute(): ReactNode {
      const { conversationId } = conversationRoute.useParams();
      // Keyed by the conversation, so a typed message never carries over to another one.
      return <ConversationPage key={conversationId} conversationId={conversationId} />;
    }
    return [conversationsRoute, conversationRoute];
  },
  liveQueries: Object.fromEntries(
    chatEvents.map((definition) => [definition.type, queriesOf(definition)]),
  ),
  liveRemovedQueries: { [conversationHiddenEvent.type]: hiddenConversationQueries },
};
