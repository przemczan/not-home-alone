import { normalisedName, wordsOf } from "../../../platform/search/word-match.ts";
import type { FileGroup } from "../domain/file-kind.ts";
import type { ChatRepository, PostedFile } from "../ports/chat-repository.ts";
import type { Members } from "../ports/members.ts";
import type { Actor } from "./actor.ts";
import { fileCursorOf, parseFileCursor } from "./message-cursor.ts";
import { seenBy } from "./seen-conversation.ts";

export interface FilesRequest {
  /** What to find in the files' names; every file when left out. */
  readonly query?: string | undefined;
  /** Only this group's; both groups' when left out. */
  readonly group?: FileGroup | undefined;
  readonly cursor?: string | undefined;
}

/** One page of a conversation's files, the newest message's first, in their order in a message. */
export interface FilesPage {
  readonly files: readonly PostedFile[];
  /** How many there are in all. */
  readonly total: number;
  /** Where the next, older page starts; null when this is the last. */
  readonly nextCursor: string | null;
}

/** The files of a conversation the member sees, or those with a name searched for. */
export class ListFiles {
  readonly #chats: ChatRepository;
  readonly #members: Members;
  readonly #pageSize: number;

  constructor(
    dependencies: { readonly chats: ChatRepository; readonly members: Members },
    pageSize: number,
  ) {
    this.#chats = dependencies.chats;
    this.#members = dependencies.members;
    this.#pageSize = pageSize;
  }

  /**
   * Throws `ConversationNotFound` for a conversation the member doesn't see, `InvalidChatInput` for
   * a cursor no page gave.
   */
  execute(actor: Actor, conversationId: string, request: FilesRequest): FilesPage {
    seenBy(this.#chats.find(actor.familyId, conversationId), actor, this.#members);
    const { files: found, total } = this.#chats.listFiles(
      actor.familyId,
      {
        conversationId,
        words: request.query === undefined ? null : wordsOf(normalisedName(request.query)),
        group: request.group ?? null,
      },
      request.cursor === undefined ? null : parseFileCursor(request.cursor),
      // One more than a page tells whether an older page follows.
      this.#pageSize + 1,
    );
    const files = found.slice(0, this.#pageSize);
    const last = files.at(-1);
    return {
      files,
      total,
      nextCursor: found.length > this.#pageSize && last !== undefined ? fileCursorOf(last) : null,
    };
  }
}
