import { randomUUID } from "node:crypto";
import type { Conversation } from "../domain/conversation.ts";
import { roomName } from "../domain/message-text.ts";
import type { ChatChanges } from "../ports/chat-changes.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";
import type { Clock } from "../ports/clock.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import type { SeenConversation } from "./seen-conversation.ts";

/** Makes a family room, which everyone with view sees. */
export class CreateRoom {
  readonly #chats: ChatRepository;
  readonly #transactions: TransactionRunner;
  readonly #changes: ChatChanges;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly chats: ChatRepository;
    readonly transactions: TransactionRunner;
    readonly changes: ChatChanges;
    readonly clock: Clock;
  }) {
    this.#chats = dependencies.chats;
    this.#transactions = dependencies.transactions;
    this.#changes = dependencies.changes;
    this.#clock = dependencies.clock;
  }

  /** Throws `InvalidChatInput` for a name the rules refuse. */
  execute(actor: Actor, name: string): SeenConversation {
    const at = this.#clock.now();
    const room: Conversation = {
      id: randomUUID(),
      familyId: actor.familyId,
      kind: "family-room",
      name: roomName(name),
      createdBy: actor.memberId,
      createdAt: at,
      updatedAt: at,
      lastMessageAt: null,
      lastMessage: null,
      memberIds: [],
      pinnedCount: 0,
    };
    this.#transactions.run(() => {
      this.#chats.addRoom(room);
    });
    this.#changes.conversationShown(room);
    return { conversation: room, closed: false };
  }
}
