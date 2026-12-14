import { isFamilyWide, type Conversation } from "../domain/conversation.ts";
import type { ChatChanges } from "../ports/chat-changes.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";
import type { AfterCommit } from "./after-commit.ts";
import type { ConversationDeletion } from "./conversation-deletion.ts";

/**
 * Takes a removed member out of chat (docs/modules/decisions/0012-removed-member-handler.md): out
 * of every private room, deleting one left with nobody, with its messages. Their direct messages
 * keep them, which closes them; their messages and the family rooms they made stay. Their read
 * positions go, so "Seen by" no longer shows them; the platform deletes their notifications.
 */
export class RemoveMemberFromChat {
  readonly #chats: ChatRepository;
  readonly #changes: ChatChanges;
  readonly #conversationDeletion: ConversationDeletion;

  constructor(dependencies: {
    readonly chats: ChatRepository;
    readonly changes: ChatChanges;
    readonly conversationDeletion: ConversationDeletion;
  }) {
    this.#chats = dependencies.chats;
    this.#changes = dependencies.changes;
    this.#conversationDeletion = dependencies.conversationDeletion;
  }

  /**
   * Runs in the removal's transaction, and answers what to do once it commits: tell the others in
   * each private room they left and each direct message they were in, and the audience of each
   * General and family room they had read, that their read position went.
   */
  execute(familyId: string, memberId: string, at: Date): AfterCommit {
    const readFamilyWide = this.#chats
      .deleteReadPositionsOf(familyId, memberId)
      .flatMap((conversationId) => this.#chats.find(familyId, conversationId) ?? [])
      .filter(isFamilyWide);
    const changed: Conversation[] = [];
    for (const conversation of this.#chats.listMembershipsOf(familyId, memberId)) {
      if (conversation.kind === "direct") {
        changed.push(conversation);
        continue;
      }
      const rest = conversation.memberIds.filter((each) => each !== memberId);
      if (rest.length === 0) {
        // Nobody is left to hear of it: the removed member was its only audience.
        this.#conversationDeletion.delete(conversation);
        continue;
      }
      this.#chats.removeMember(familyId, conversation.id, memberId, at);
      changed.push({ ...conversation, memberIds: rest, updatedAt: at });
    }
    return () => {
      for (const conversation of changed) {
        this.#changes.conversationChanged(conversation, [memberId]);
      }
      for (const conversation of readFamilyWide) {
        this.#changes.readPositionChanged(conversation, memberId);
      }
    };
  }
}
