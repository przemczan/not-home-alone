import {
  conversationChangedEvent,
  conversationHiddenEvent,
  conversationShownEvent,
  messageDeletedEvent,
  messageEditedEvent,
  messagePostedEvent,
  pinsChangedEvent,
  pollChangedEvent,
  reactionsChangedEvent,
  readPositionChangedEvent,
  typingEvent,
  type ChatLiveEvent,
} from "@nothomealone/contracts";
import type { LiveEvents, PublishOptions } from "../../../../platform/live-updates/live-events.ts";
import { audienceOf } from "../../domain/audience.ts";
import type { Conversation } from "../../domain/conversation.ts";
import type { ChatChanges } from "../../ports/chat-changes.ts";

/**
 * Whom an event about the conversation reaches: the members given, or else its audience but for
 * the members left out. Undefined when that is nobody, so nothing is sent. A family-wide
 * conversation has no members to add or take out, so none is ever left out of it.
 */
function optionsFor(
  conversation: Conversation,
  toMemberIds?: readonly string[],
  exceptMemberIds: readonly string[] = [],
): PublishOptions | undefined {
  const audience = audienceOf(conversation);
  if (toMemberIds !== undefined) {
    return toMemberIds.length === 0
      ? undefined
      : { audience: { kind: "members", memberIds: toMemberIds } };
  }
  if (audience.kind === "module") return { audience };
  const memberIds = audience.memberIds.filter((memberId) => !exceptMemberIds.includes(memberId));
  return memberIds.length === 0 ? undefined : { audience: { kind: "members", memberIds } };
}

/**
 * Sends the module's changes to open screens as its live events: everyone with view hears of
 * General and family rooms, only its members of a private room or direct message
 * (docs/live-updates/spec.md#who-gets-an-event).
 */
export class LiveChatChanges implements ChatChanges {
  readonly #events: LiveEvents<ChatLiveEvent>;

  constructor(events: LiveEvents<ChatLiveEvent>) {
    this.#events = events;
  }

  conversationShown(conversation: Conversation, toMemberIds?: readonly string[]): void {
    this.#publish(
      { type: conversationShownEvent.type, conversationId: conversation.id },
      optionsFor(conversation, toMemberIds),
    );
  }

  conversationChanged(conversation: Conversation, exceptMemberIds?: readonly string[]): void {
    this.#publish(
      { type: conversationChangedEvent.type, conversationId: conversation.id },
      optionsFor(conversation, undefined, exceptMemberIds),
    );
  }

  conversationHidden(conversation: Conversation, toMemberIds?: readonly string[]): void {
    this.#publish(
      { type: conversationHiddenEvent.type, conversationId: conversation.id },
      optionsFor(conversation, toMemberIds),
    );
  }

  messagePosted(conversation: Conversation, messageId: string): void {
    this.#publish(
      { type: messagePostedEvent.type, conversationId: conversation.id, messageId },
      optionsFor(conversation),
    );
  }

  messageEdited(conversation: Conversation, messageId: string): void {
    this.#publish(
      { type: messageEditedEvent.type, conversationId: conversation.id, messageId },
      optionsFor(conversation),
    );
  }

  messageDeleted(conversation: Conversation, messageId: string): void {
    this.#publish(
      { type: messageDeletedEvent.type, conversationId: conversation.id, messageId },
      optionsFor(conversation),
    );
  }

  reactionsChanged(conversation: Conversation, messageId: string): void {
    this.#publish(
      { type: reactionsChangedEvent.type, conversationId: conversation.id, messageId },
      optionsFor(conversation),
    );
  }

  pinsChanged(conversation: Conversation, messageId: string): void {
    this.#publish(
      { type: pinsChangedEvent.type, conversationId: conversation.id, messageId },
      optionsFor(conversation),
    );
  }

  pollChanged(conversation: Conversation, messageId: string): void {
    this.#publish(
      { type: pollChangedEvent.type, conversationId: conversation.id, messageId },
      optionsFor(conversation),
    );
  }

  readPositionChanged(conversation: Conversation, memberId: string): void {
    this.#publish(
      { type: readPositionChangedEvent.type, conversationId: conversation.id, memberId },
      optionsFor(conversation),
    );
  }

  typing(conversation: Conversation, memberId: string): void {
    const options = optionsFor(conversation);
    this.#publish(
      { type: typingEvent.type, conversationId: conversation.id, memberId },
      options === undefined ? undefined : { ...options, ephemeral: true },
    );
  }

  #publish(event: ChatLiveEvent, options: PublishOptions | undefined): void {
    if (options !== undefined) this.#events.publish(event, options);
  }
}
