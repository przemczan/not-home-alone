import { defineLiveEvent, type LiveEventPayload } from "../live-updates/events.ts";
import { conversationIdSchema, messageIdSchema } from "./routes.ts";

const conversationFields = { conversationId: conversationIdSchema };
const messageFields = { conversationId: conversationIdSchema, messageId: messageIdSchema };

/** A conversation now shows for whoever hears it: made, or they were added to it. */
export const conversationShownEvent = defineLiveEvent(
  "chat.conversation-shown",
  conversationFields,
);

/** A conversation's name or members changed, or a member of it was removed. */
export const conversationChangedEvent = defineLiveEvent(
  "chat.conversation-changed",
  conversationFields,
);

/** A conversation no longer shows for whoever hears it: deleted, or they left it. */
export const conversationHiddenEvent = defineLiveEvent(
  "chat.conversation-hidden",
  conversationFields,
);

/** A message was posted. */
export const messagePostedEvent = defineLiveEvent("chat.message-posted", messageFields);

/** A message's text was edited. */
export const messageEditedEvent = defineLiveEvent("chat.message-edited", messageFields);

/** A message was deleted; deleting it again sends none. */
export const messageDeletedEvent = defineLiveEvent("chat.message-deleted", messageFields);

/**
 * Every live event of chat; they carry ids only, and reach only the conversation's audience
 * (docs/live-updates/spec.md#who-gets-an-event).
 */
export const chatEvents = [
  conversationShownEvent,
  conversationChangedEvent,
  conversationHiddenEvent,
  messagePostedEvent,
  messageEditedEvent,
  messageDeletedEvent,
] as const;

export type ChatLiveEvent = LiveEventPayload<(typeof chatEvents)[number]>;
