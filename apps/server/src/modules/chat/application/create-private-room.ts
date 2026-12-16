import { randomUUID } from "node:crypto";
import type { Conversation } from "../domain/conversation.ts";
import { InvalidChatInput } from "../domain/errors.ts";
import { roomName } from "../domain/message-text.ts";
import type { ChatChanges } from "../ports/chat-changes.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";
import type { Clock } from "../ports/clock.ts";
import type { Members } from "../ports/members.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import { pickedMembers } from "./picked-members.ts";
import type { SeenConversation } from "./seen-conversation.ts";

/** Makes a private room with its maker and the members picked, which only its members see. */
export class CreatePrivateRoom {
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
   * Throws `MemberNotFound` for a member picked who is removed or unknown, `InvalidChatInput` for a
   * name the rules refuse or no member picked but the maker.
   */
  execute(actor: Actor, name: string, memberIds: readonly string[]): SeenConversation {
    const others = pickedMembers(memberIds, this.#members).filter(
      (memberId) => memberId !== actor.memberId,
    );
    if (others.length === 0) {
      throw new InvalidChatInput("A private room needs at least one other member.");
    }
    const at = this.#clock.now();
    const room: Conversation = {
      id: randomUUID(),
      familyId: actor.familyId,
      kind: "private-room",
      name: roomName(name),
      createdBy: actor.memberId,
      createdAt: at,
      updatedAt: at,
      lastMessageAt: null,
      lastMessage: null,
      memberIds: [actor.memberId, ...others],
      pinnedCount: 0,
    };
    this.#transactions.run(() => {
      this.#chats.addRoom(room);
    });
    this.#changes.conversationShown(room);
    return { conversation: room, closed: false };
  }
}
