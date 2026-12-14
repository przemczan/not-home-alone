import { mayType } from "../domain/conversation-rules.ts";
import { ChatActionRefused, ConversationClosed } from "../domain/errors.ts";
import type { ChatChanges } from "../ports/chat-changes.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";
import type { Clock } from "../ports/clock.ts";
import type { Members } from "../ports/members.ts";
import type { Actor } from "./actor.ts";
import { ruled, seenBy } from "./seen-conversation.ts";

/** How long a member's typing in a conversation is told once: a repeat within it sends none. */
export const TYPING_REPEAT_MS = 2000;

/**
 * Tells a conversation's audience the member is typing, as an ephemeral live event: nothing is
 * stored. Kept in memory, per server, when each member last told each conversation, so a client
 * sending on every keystroke sends at most one event each 2 seconds.
 */
export class SendTyping {
  readonly #chats: Pick<ChatRepository, "find">;
  readonly #members: Pick<Members, "find">;
  readonly #changes: Pick<ChatChanges, "typing">;
  readonly #clock: Clock;
  /** When each member last told each conversation, by `<conversationId>:<memberId>`. */
  readonly #lastSent = new Map<string, number>();

  constructor(dependencies: {
    readonly chats: Pick<ChatRepository, "find">;
    readonly members: Pick<Members, "find">;
    readonly changes: Pick<ChatChanges, "typing">;
    readonly clock: Clock;
  }) {
    this.#chats = dependencies.chats;
    this.#members = dependencies.members;
    this.#changes = dependencies.changes;
    this.#clock = dependencies.clock;
  }

  /**
   * Throws `ConversationNotFound` for one the member doesn't see, `ConversationClosed` for a direct
   * message whose other member was removed.
   */
  execute(actor: Actor, conversationId: string): void {
    const seen = seenBy(this.#chats.find(actor.familyId, conversationId), actor, this.#members);
    if (seen.closed) throw new ConversationClosed();
    if (!mayType(actor, ruled(seen))) {
      throw new ChatActionRefused("You may not post in this conversation.");
    }
    const now = this.#clock.now().getTime();
    this.#prune(now);
    const key = `${conversationId}:${actor.memberId}`;
    // The first time stays until it is 2 seconds old, so steady typing is told every 2 seconds.
    if (this.#lastSent.has(key)) return;
    this.#lastSent.set(key, now);
    this.#changes.typing(seen.conversation, actor.memberId);
  }

  /** How many members' typing is remembered now, for the tests of its pruning. */
  get remembered(): number {
    return this.#lastSent.size;
  }

  /** Forgets every time 2 seconds old or more, so the map holds only those typing now. */
  #prune(now: number): void {
    for (const [key, sentAt] of this.#lastSent) {
      if (now - sentAt >= TYPING_REPEAT_MS) this.#lastSent.delete(key);
    }
  }
}
