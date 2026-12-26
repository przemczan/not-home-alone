import { normalisedName, wordsOf } from "../../../platform/search/word-match.ts";
import { assistantMaySee } from "../domain/conversation-rules.ts";
import type { Conversation } from "../domain/conversation.ts";
import { MessageNotFound } from "../domain/errors.ts";
import { withMentionedNames } from "../domain/mentions.ts";
import { isDeleted, type Message } from "../domain/message.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";
import type { ConversationNames } from "../ports/conversation-names.ts";
import type { Members } from "../ports/members.ts";
import type { Actor } from "./actor.ts";
import { ruled, withClosed } from "./seen-conversation.ts";
import { seenMessage } from "./seen-message.ts";
import { showMessages, type ShownMessage } from "./shown-message.ts";

/** How many messages before and after the one read come with it. */
const MESSAGES_AROUND = 5;

/** The conversation a message is in, as an assistant is told it. */
export interface NamedConversation {
  readonly id: string;
  readonly name: string;
  /** Who made it, so named it; null for General. */
  readonly createdBy: string | null;
}

export interface FoundMessage {
  readonly conversation: NamedConversation;
  readonly message: Message;
}

export interface MessageInContext {
  readonly conversation: NamedConversation;
  /** The message with those around it, oldest first. */
  readonly messages: readonly ShownMessage[];
}

/**
 * The messages a member's assistant reads, by the rule of `assistantMaySee`; any other answers as
 * one that isn't there, as does one another module posted, such as Location's check-in: its
 * content is that module's, which may not be ticked. Mentions read as names, and reading moves no
 * read position.
 */
export class AssistantMessages {
  readonly #chats: ChatRepository;
  readonly #members: Members;
  readonly #names: ConversationNames;

  constructor(dependencies: {
    readonly chats: ChatRepository;
    readonly members: Members;
    readonly names: ConversationNames;
  }) {
    this.#chats = dependencies.chats;
    this.#members = dependencies.members;
    this.#names = dependencies.names;
  }

  /** The messages with every word, newest first. */
  search(actor: Actor, query: string, limit: number): readonly FoundMessage[] {
    const reached = new Map(
      this.#chats
        .listSeenBy(actor.familyId, actor.memberId)
        .filter((each) => assistantMaySee(actor, ruled(withClosed(each, this.#members))))
        .map((each) => [each.id, this.#named(actor, each)]),
    );
    const { messages } = this.#chats.searchMessages(
      actor.familyId,
      {
        conversationIds: [...reached.keys()],
        words: wordsOf(normalisedName(query)),
        ownPostsAlone: true,
      },
      null,
      limit,
    );
    return messages.flatMap((message) => {
      const conversation = reached.get(message.conversationId);
      return conversation === undefined ? [] : [{ conversation, message: this.#readable(message) }];
    });
  }

  /** Throws `MessageNotFound` for a message out of reach, deleted, another module's or unknown. */
  read(actor: Actor, messageId: string): MessageInContext {
    const { seen, message } = seenMessage(this.#chats, this.#members, actor, messageId);
    if (
      !assistantMaySee(actor, ruled(seen)) ||
      isDeleted(message) ||
      message.postedByModule !== null
    ) {
      throw new MessageNotFound();
    }
    const around = this.#chats.listAround(message, MESSAGES_AROUND);
    return {
      conversation: this.#named(actor, seen.conversation),
      messages: showMessages(this.#chats, actor.familyId, around).map((each) =>
        this.#readable(each),
      ),
    };
  }

  #named(actor: Actor, { id, name, createdBy }: Conversation): NamedConversation {
    return { id, name: name ?? this.#names.general(actor.memberId), createdBy };
  }

  #readable<Shown extends Message>(message: Shown): Shown {
    const nameOf = (memberId: string) => this.#members.find(memberId)?.displayName;
    return { ...message, text: withMentionedNames(message.text, nameOf) };
  }
}
