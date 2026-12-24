import { defineLiveEvent, type LiveEventPayload } from "../live-updates/events.ts";
import { z } from "zod";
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

/**
 * A message's text was edited, or an admin's clearing of chat history took its files; a clearing
 * sends one, for the conversation's newest changed message, as a client reloads the page on any.
 */
export const messageEditedEvent = defineLiveEvent("chat.message-edited", messageFields);

/** A message was deleted; deleting it again sends none. */
export const messageDeletedEvent = defineLiveEvent("chat.message-deleted", messageFields);

/** A message's reactions changed: one was given or taken off. */
export const reactionsChangedEvent = defineLiveEvent("chat.reactions-changed", messageFields);

/** A message was pinned or unpinned, or a pinned message was deleted. */
export const pinsChangedEvent = defineLiveEvent("chat.pins-changed", messageFields);

/** A message's poll changed: a member voted, changed or took back their vote, or it was closed. */
export const pollChangedEvent = defineLiveEvent("chat.poll-changed", messageFields);

/**
 * A member is typing in the conversation. Published ephemeral: it has no sequence and is never kept
 * for replay (docs/live-updates/decisions/0001-websocket-with-replay.md).
 */
export const typingEvent = defineLiveEvent("chat.typing", {
  ...conversationFields,
  memberId: z.uuid().describe("The member typing."),
});

/**
 * A member's read position in the conversation moved, or went with their removal; a post moving its
 * author's own position sends none, as `chat.message-posted` already has screens read them again.
 */
export const readPositionChangedEvent = defineLiveEvent("chat.read-position-changed", {
  ...conversationFields,
  memberId: z.uuid().describe("The member whose read position changed."),
});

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
  reactionsChangedEvent,
  pinsChangedEvent,
  pollChangedEvent,
  typingEvent,
  readPositionChangedEvent,
] as const;

export type ChatLiveEvent = LiveEventPayload<(typeof chatEvents)[number]>;
