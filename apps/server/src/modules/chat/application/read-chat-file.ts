import { ChatError, ChatFileNotFound } from "../domain/errors.ts";
import { copyIdOf, isDeleted, type FileCopy, type MessageFile } from "../domain/message.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";
import type { Members } from "../ports/members.ts";
import type { Actor } from "./actor.ts";
import { seenMessage } from "./seen-message.ts";

/**
 * A file attached to a message, for the member to download: only if they see its conversation
 * now, by the same rule as its messages, so a Parent or an admin outside a private room or direct
 * message doesn't get it either (docs/chat/spec.md#files).
 */
export class ReadChatFile {
  readonly #chats: ChatRepository;
  readonly #members: Members;

  constructor(dependencies: { readonly chats: ChatRepository; readonly members: Members }) {
    this.#chats = dependencies.chats;
    this.#members = dependencies.members;
  }

  /** Throws `ChatFileNotFound` for one unknown, of a deleted message, or not seen. */
  execute(actor: Actor, fileId: string): MessageFile {
    const file = this.#chats.findFile(actor.familyId, fileId);
    if (file === undefined) throw new ChatFileNotFound();
    try {
      const { message } = seenMessage(this.#chats, this.#members, actor, file.messageId);
      // A deleted message's file rows go with it; this holds should one be read in between.
      if (isDeleted(message)) throw new ChatFileNotFound();
    } catch (error) {
      if (error instanceof ChatError) throw new ChatFileNotFound();
      throw error;
    }
    return file;
  }

  /**
   * The stored id of the file's thumbnail or display copy, by the same rule as the file; throws
   * `ChatFileNotFound` for a file the server made no copies of too.
   */
  copy(actor: Actor, fileId: string, copy: FileCopy): string {
    const copyId = copyIdOf(this.execute(actor, fileId), copy);
    if (copyId === undefined) throw new ChatFileNotFound();
    return copyId;
  }
}
