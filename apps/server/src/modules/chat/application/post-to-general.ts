import { randomUUID } from "node:crypto";
import type { MessageLink } from "../domain/message.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";
import type { Clock } from "../ports/clock.ts";
import type { Members } from "../ports/members.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import { actorOf, type Actor } from "./actor.ts";
import type { PostMessage } from "./post-message.ts";

/**
 * Posts another module's message to the family's General as its author, such as Location's
 * check-in (docs/modules/decisions/0019-slots-offered-through-the-shell-and-the-platform.md): in
 * the caller's open transaction, by the same rules as a post of the member's own. General is made
 * here when nobody has listed the conversations yet, as listing does.
 */
export class PostToGeneral {
  readonly #chats: ChatRepository;
  readonly #members: Members;
  readonly #transactions: TransactionRunner;
  readonly #postMessage: Pick<PostMessage, "postWithin">;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly chats: ChatRepository;
    readonly members: Members;
    readonly transactions: TransactionRunner;
    readonly postMessage: Pick<PostMessage, "postWithin">;
    readonly clock: Clock;
  }) {
    this.#chats = dependencies.chats;
    this.#members = dependencies.members;
    this.#transactions = dependencies.transactions;
    this.#postMessage = dependencies.postMessage;
    this.#clock = dependencies.clock;
  }

  /**
   * Throws as a post of the member's own does, such as `ChatActionRefused` without edit,
   * `InvalidChatInput` for text the rules refuse and `LinkNotAvailable` for a link the author
   * doesn't see as available. Its live event and notifications wait for `afterCommit`.
   */
  execute(
    author: Omit<Actor, "permission">,
    given: {
      readonly text: string;
      readonly link: MessageLink | null;
      readonly postedByModule: string;
    },
  ): { readonly afterCommit: () => Promise<void> } {
    const actor = actorOf(author, this.#members);
    return this.#transactions.run(() => {
      const general = this.#chats.ensureGeneral(actor.familyId, randomUUID(), this.#clock.now());
      const { afterCommit } = this.#postMessage.postWithin(actor, general.id, given);
      return { afterCommit };
    });
  }
}
