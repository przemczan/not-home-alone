import { ChatError, MessageNotFound } from "../domain/errors.ts";
import type { Message } from "../domain/message.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";
import type { Members } from "../ports/members.ts";
import type { Actor } from "./actor.ts";
import { seenBy, type SeenConversation } from "./seen-conversation.ts";

/** A message the caller sees, with its conversation. */
export interface SeenMessage {
  readonly seen: SeenConversation;
  readonly message: Message;
}

/**
 * The message if the caller sees its conversation. Throws `MessageNotFound` for one that isn't
 * there or is in a conversation they don't see.
 */
export function seenMessage(
  chats: Pick<ChatRepository, "find" | "findMessage">,
  members: Pick<Members, "find">,
  actor: Actor,
  messageId: string,
): SeenMessage {
  const message = chats.findMessage(actor.familyId, messageId);
  if (message === undefined) throw new MessageNotFound();
  try {
    return {
      seen: seenBy(chats.find(actor.familyId, message.conversationId), actor, members),
      message,
    };
  } catch (error) {
    if (error instanceof ChatError) throw new MessageNotFound();
    throw error;
  }
}
