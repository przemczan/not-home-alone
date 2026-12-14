import { isClosed, type Conversation } from "../domain/conversation.ts";
import { maySee, type RuledConversation } from "../domain/conversation-rules.ts";
import { ConversationNotFound } from "../domain/errors.ts";
import type { Members } from "../ports/members.ts";
import type { Actor } from "./actor.ts";

/** A conversation the caller sees, with whether it is closed now, as the rules and responses need it. */
export interface SeenConversation {
  readonly conversation: Conversation;
  readonly closed: boolean;
}

/** The conversation as the rules take it. */
export function ruled({ conversation, closed }: SeenConversation): RuledConversation {
  return { ...conversation, closed };
}

/** The conversation with whether it is closed: a direct message one of whose members was removed. */
export function withClosed(
  conversation: Conversation,
  members: Pick<Members, "find">,
): SeenConversation {
  return {
    conversation,
    closed: isClosed(conversation, (memberId) => members.find(memberId) !== undefined),
  };
}

/**
 * The conversation if the caller sees it. Throws `ConversationNotFound` for one that isn't there or
 * that they don't see, a private room or direct message they aren't in, as for a Parent or an admin.
 */
export function seenBy(
  conversation: Conversation | undefined,
  actor: Actor,
  members: Pick<Members, "find">,
): SeenConversation {
  if (conversation === undefined) throw new ConversationNotFound();
  const seen = withClosed(conversation, members);
  if (!maySee(actor, ruled(seen))) throw new ConversationNotFound();
  return seen;
}
