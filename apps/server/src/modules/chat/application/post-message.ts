import { randomUUID } from "node:crypto";
import { audienceOf } from "../domain/audience.ts";
import { mayPost } from "../domain/conversation-rules.ts";
import {
  ChatActionRefused,
  ConversationClosed,
  LinkNotAvailable,
  MessageNotFound,
} from "../domain/errors.ts";
import { lastMessageOf } from "../domain/last-message.ts";
import { mentionIdsOf } from "../domain/mentions.ts";
import { isDeleted, type Message, type MessageFile, type MessageLink } from "../domain/message.ts";
import { messageContent, pollContent, type MessageContent } from "../domain/message-content.ts";
import { planMessageNotifications } from "../domain/notification-plan.ts";
import type { NewPoll, Poll } from "../domain/poll.ts";
import { movesForward } from "../domain/read-position.ts";
import type { ChatChanges } from "../ports/chat-changes.ts";
import type { FilePreparer, PreparedFile, PreparedFiles } from "../ports/chat-files.ts";
import type { ChatNotifications, PostedMessageNotice } from "../ports/chat-notifications.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";
import type { Clock } from "../ports/clock.ts";
import type { LinkedItems } from "../ports/linked-items.ts";
import type { Members } from "../ports/members.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import type { ConversationReadings } from "./conversation-reading.ts";
import { ruled, seenBy, type SeenConversation } from "./seen-conversation.ts";
import { showMessage, type ShownSeenMessage } from "./shown-message.ts";

/** A post once its transaction is done: what it answers, and what its notifications say. */
interface PostedMessage {
  readonly posted: ShownSeenMessage;
  readonly notice: PostedMessageNotice;
}

/** A post with no files: nothing to claim or attach. */
const noFiles: Pick<PreparedFiles, "files" | "claim"> = { files: [], claim: () => undefined };

/**
 * Posts a message as the member, with text, files, a link or any of them together, perhaps as a
 * reply, or a poll alone, its question the text; which reads it for them, and notifies the
 * conversation's audience, the members it mentions by a mention instead.
 */
export class PostMessage {
  readonly #chats: ChatRepository;
  readonly #members: Members;
  readonly #transactions: TransactionRunner;
  readonly #changes: ChatChanges;
  readonly #notifications: ChatNotifications;
  readonly #readings: ConversationReadings;
  readonly #files: FilePreparer;
  readonly #linkedItems: LinkedItems;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly chats: ChatRepository;
    readonly members: Members;
    readonly transactions: TransactionRunner;
    readonly changes: ChatChanges;
    readonly notifications: ChatNotifications;
    readonly readings: ConversationReadings;
    readonly files: FilePreparer;
    readonly linkedItems: LinkedItems;
    readonly clock: Clock;
  }) {
    this.#chats = dependencies.chats;
    this.#members = dependencies.members;
    this.#transactions = dependencies.transactions;
    this.#changes = dependencies.changes;
    this.#notifications = dependencies.notifications;
    this.#readings = dependencies.readings;
    this.#files = dependencies.files;
    this.#linkedItems = dependencies.linkedItems;
    this.#clock = dependencies.clock;
  }

  /**
   * Throws `ConversationNotFound` for one the member doesn't see, `ConversationClosed` for a direct
   * message whose other member was removed, `InvalidChatInput` for text the rules refuse,
   * `InvalidMessageContent` for no text, no files and no link, too many files or one given twice,
   * `InvalidPoll` for a poll the rules refuse,
   * `FileNotUsable` for a file that isn't the member's own unclaimed upload, `LinkNotAvailable` for
   * a link the member doesn't see as available, `MessageNotFound` for a reply to a message deleted
   * or of another conversation, and `MediaProcessingBusy` when the server is busy with other
   * images and videos; none posts anything. The files are prepared
   * before the post's transaction and claimed in it, so a refusal leaves every upload as it was
   * and none of the files made. `mentionedIds` are the ids the text's tokens name, each once, as
   * the contracts' parser reads them; only those the rules keep are stored. Its notifications go
   * once it is committed, and never fail the post.
   */
  async execute(
    actor: Actor,
    conversationId: string,
    given: {
      readonly text: string;
      readonly fileIds: readonly string[];
      readonly link?: MessageLink | undefined;
      /** Makes the message a poll, its question the text. */
      readonly poll?: NewPoll | undefined;
    },
    mentionedIds: readonly string[],
    replyToId?: string,
  ): Promise<ShownSeenMessage> {
    const { text, fileIds, link = null, poll } = given;
    const content =
      poll === undefined
        ? messageContent(text, fileIds, link)
        : pollContent({ question: text, mentionedIds, poll, fileIds, link, replyToId });
    // Checked first too, so no image or video is prepared for a post the rules refuse.
    if (content.fileIds.length > 0) this.#postable(actor, conversationId, replyToId, content.link);
    const files = await this.#files.prepare(actor.familyId, actor.memberId, content.fileIds);
    let done: PostedMessage;
    try {
      done = this.#transactions.run(() =>
        this.#add(actor, conversationId, content, files, mentionedIds, replyToId, null),
      );
    } catch (error) {
      files.discard();
      throw error;
    }
    files.committed();
    await this.#sendOut(done);
    return done.posted;
  }

  /**
   * Posts another module's message of text and perhaps a link, with no files, mentions or reply,
   * inside the caller's open transaction: by the same rules as {@link execute}, which it throws the
   * errors of. What it sends out waits for `afterCommit`, which the caller runs once its
   * transaction commits.
   */
  postWithin(
    actor: Actor,
    conversationId: string,
    given: {
      readonly text: string;
      readonly link: MessageLink | null;
      readonly postedByModule: string;
    },
  ): { readonly posted: ShownSeenMessage; readonly afterCommit: () => Promise<void> } {
    const content = messageContent(given.text, [], given.link);
    const done = this.#transactions.run(() =>
      this.#add(actor, conversationId, content, noFiles, [], undefined, given.postedByModule),
    );
    return { posted: done.posted, afterCommit: async () => this.#sendOut(done) };
  }

  /** The post itself, in its transaction: the message, its files, poll, mentions and read position. */
  #add(
    actor: Actor,
    conversationId: string,
    content: MessageContent,
    files: Pick<PreparedFiles, "files" | "claim">,
    mentionedIds: readonly string[],
    replyToId: string | undefined,
    postedByModule: string | null,
  ): PostedMessage {
    const at = this.#clock.now();
    const seen = this.#postable(actor, conversationId, replyToId, content.link);
    const message: Message = {
      id: randomUUID(),
      familyId: actor.familyId,
      conversationId,
      authorId: actor.memberId,
      text: content.text,
      createdAt: at,
      editedAt: null,
      deletedAt: null,
      deletedBy: null,
      replyToId: replyToId ?? null,
      link: content.link,
      postedByModule,
    };
    this.#chats.addMessage(message);
    files.claim();
    this.#chats.addFiles(files.files.map((file, position) => attached(message, file, position)));
    if (content.poll !== null) this.#chats.addPoll(message, openPoll(message.id, content.poll));
    const mentionIds = mentionIdsOf(mentionedIds, {
      authorId: actor.memberId,
      conversation: seen.conversation,
      isActiveMember: (memberId) => this.#members.find(memberId) !== undefined,
    });
    this.#chats.replaceMentions(actor.familyId, conversationId, message.id, mentionIds);
    this.#readOwn(actor, message);
    const conversation = {
      ...seen.conversation,
      lastMessageAt: at,
      lastMessage: lastMessageOf(message, files.files.length),
    };
    const posted: ShownSeenMessage = {
      seen: { ...seen, conversation },
      message: showMessage(this.#chats, actor.familyId, message),
    };
    const notice: PostedMessageNotice = {
      conversation,
      messageId: message.id,
      authorName: this.#members.find(actor.memberId)?.displayName ?? "",
      fileCount: message.text === "" ? content.fileIds.length : 0,
      plan: planMessageNotifications({
        audience: audienceOf(conversation),
        authorId: actor.memberId,
        activeMemberIds: this.#members.list().map((member) => member.memberId),
        mentionedIds: mentionIds,
        unreadCountOf: (memberId) => this.#readings.unreadCountOf(memberId, conversation),
      }),
    };
    return { posted, notice };
  }

  /** Once the post committed: its live event, then its notifications, which never fail it. */
  async #sendOut(done: PostedMessage): Promise<void> {
    this.#changes.messagePosted(done.posted.seen.conversation, done.posted.message.id);
    await this.#notifications.messagePosted(done.notice);
  }

  /**
   * The conversation, if the member may post in it now, the message replied to is in it and not
   * deleted, and the link is available to them; throws otherwise.
   */
  #postable(
    actor: Actor,
    conversationId: string,
    replyToId: string | undefined,
    link: MessageLink | null,
  ): SeenConversation {
    const seen = seenBy(this.#chats.find(actor.familyId, conversationId), actor, this.#members);
    if (seen.closed) throw new ConversationClosed();
    if (!mayPost(actor, ruled(seen))) {
      throw new ChatActionRefused("You may not post in this conversation.");
    }
    if (replyToId !== undefined) {
      const repliedTo = this.#chats.findMessage(actor.familyId, replyToId);
      if (
        repliedTo === undefined ||
        repliedTo.conversationId !== conversationId ||
        isDeleted(repliedTo)
      ) {
        throw new MessageNotFound();
      }
    }
    if (link !== null && !this.#linkedItems.isAvailableTo(actor, link)) {
      throw new LinkNotAvailable();
    }
    return seen;
  }

  /**
   * The author has read their own message: their position moves to it, telling nobody, as screens
   * read the positions again on the message posted.
   */
  #readOwn(actor: Actor, message: Message): void {
    const position = this.#chats.findReadPosition(
      actor.familyId,
      message.conversationId,
      actor.memberId,
    );
    if (!movesForward(position, message)) return;
    this.#chats.saveReadPosition({
      familyId: actor.familyId,
      conversationId: message.conversationId,
      memberId: actor.memberId,
      messageId: message.id,
      messageCreatedAt: message.createdAt,
      updatedAt: message.createdAt,
    });
  }
}

/** The poll as posted: open, each option with an id of its own and no votes. */
function openPoll(messageId: string, { kind, several, options }: NewPoll): Poll {
  return {
    messageId,
    kind,
    several,
    options: options.map((value) => ({ id: randomUUID(), value, memberIds: [] })),
    closed: null,
  };
}

function attached(message: Message, file: PreparedFile, position: number): MessageFile {
  return {
    id: file.id,
    familyId: message.familyId,
    messageId: message.id,
    position,
    name: file.name,
    mediaType: file.mediaType,
    size: file.size,
    copies: file.copies,
    createdAt: message.createdAt,
  };
}
