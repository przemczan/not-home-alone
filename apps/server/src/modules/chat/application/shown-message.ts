import { isDeleted, type Message, type MessageFile } from "../domain/message.ts";
import type { Poll } from "../domain/poll.ts";
import { reactionsOf, type MessageReaction } from "../domain/reactions.ts";
import { replyQuoteOf, type ReplyQuote } from "../domain/replies.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";
import type { SeenConversation } from "./seen-conversation.ts";

/**
 * A message as a response shows it: with its files, mentions, reactions, pin, poll and the quote it
 * replies to.
 */
export interface ShownMessage extends Message {
  /** Its files in order; none once it is deleted. */
  readonly files: readonly MessageFile[];
  readonly mentionIds: readonly string[];
  readonly reactions: readonly MessageReaction[];
  readonly pinned: { readonly by: string; readonly at: Date } | null;
  /** Its poll; null when it has none, or once it is deleted. */
  readonly poll: Poll | null;
  /**
   * The quote of the message it replies to; null if none. A message replied to is only ever gone
   * with its whole conversation, which takes the reply too, so a reply always finds it.
   */
  readonly replyTo: ReplyQuote | null;
}

/** A message as a response shows it, with the conversation it is in. */
export interface ShownSeenMessage {
  readonly seen: SeenConversation;
  readonly message: ShownMessage;
}

/** The messages, in the order given, each with what it shows besides its own fields. */
export function showMessages(
  chats: Pick<ChatRepository, "detailsOf">,
  familyId: string,
  messages: readonly Message[],
): ShownMessage[] {
  if (messages.length === 0) return [];
  const details = chats.detailsOf(familyId, messages);
  const mentionsOf = Map.groupBy(details.mentions, (mention) => mention.messageId);
  const reactionsGiven = Map.groupBy(details.reactions, (reaction) => reaction.messageId);
  const pinOf = new Map(details.pins.map((pin) => [pin.messageId, pin]));
  const pollOf = new Map(details.polls.map((poll) => [poll.messageId, poll]));
  const repliedTo = new Map(details.repliedTo.map((message) => [message.id, message]));
  // Each message's files come in order from the repository.
  const filesOf = Map.groupBy(details.files, (file) => file.messageId);
  return messages.map((message) => {
    const pin = pinOf.get(message.id);
    const target = message.replyToId === null ? undefined : repliedTo.get(message.replyToId);
    return {
      ...message,
      files: isDeleted(message) ? [] : (filesOf.get(message.id) ?? []),
      mentionIds: (mentionsOf.get(message.id) ?? []).map((mention) => mention.memberId),
      reactions: reactionsOf(reactionsGiven.get(message.id) ?? []),
      pinned: pin === undefined ? null : { by: pin.pinnedBy, at: pin.pinnedAt },
      poll: pollOf.get(message.id) ?? null,
      replyTo: target === undefined ? null : replyQuoteOf(target, filesOf.get(target.id) ?? []),
    };
  });
}

/** The message with what it shows besides its own fields. */
export function showMessage(
  chats: Pick<ChatRepository, "detailsOf">,
  familyId: string,
  message: Message,
): ShownMessage {
  const [shown] = showMessages(chats, familyId, [message]);
  if (shown === undefined) throw new Error("A message shown is always answered");
  return shown;
}
