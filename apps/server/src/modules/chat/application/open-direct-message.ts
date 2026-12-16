import { randomUUID } from "node:crypto";
import { InvalidChatInput } from "../domain/errors.ts";
import type { ChatChanges } from "../ports/chat-changes.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";
import type { Clock } from "../ports/clock.ts";
import type { Members } from "../ports/members.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { pickedMembers } from "./picked-members.ts";
import { withClosed, type SeenConversation } from "./seen-conversation.ts";

/** The member's direct message with another: the pair's one, whichever of them started it. */
export class OpenDirectMessage {
  readonly #chats: ChatRepository;
  readonly #members: Members;
  readonly #transactions: TransactionRunner;
  readonly #changes: ChatChanges;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly chats: ChatRepository;
    readonly members: Members;
    readonly transactions: TransactionRunner;
    readonly changes: ChatChanges;
    readonly clock: Clock;
  }) {
    this.#chats = dependencies.chats;
    this.#members = dependencies.members;
    this.#transactions = dependencies.transactions;
    this.#changes = dependencies.changes;
    this.#clock = dependencies.clock;
  }

  /**
   * Answers whether it was made now. Throws `InvalidChatInput` for the member themselves,
   * `MemberNotFound` for a removed or unknown member.
   */
  execute(
    actor: Actor,
    memberId: string,
  ): { readonly seen: SeenConversation; readonly made: boolean } {
    if (memberId === actor.memberId) {
      throw new InvalidChatInput("A direct message is with another member.");
    }
    pickedMembers([memberId], this.#members);
    const at = this.#clock.now();
    const { conversation, made } = this.#transactions.run(() =>
      this.#chats.openDirect({
        id: randomUUID(),
        familyId: actor.familyId,
        kind: "direct",
        name: null,
        createdBy: actor.memberId,
        createdAt: at,
        updatedAt: at,
        lastMessageAt: null,
        lastMessage: null,
        memberIds: [actor.memberId, memberId],
        pinnedCount: 0,
      }),
    );
    if (made) this.#changes.conversationShown(conversation);
    return { seen: withClosed(conversation, this.#members), made };
  }
}
