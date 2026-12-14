import { randomUUID } from "node:crypto";
import { audienceOf } from "../domain/audience.ts";
import { mayPost } from "../domain/conversation-rules.ts";
import {
  ChatActionRefused,
  ConversationClosed,
  FileNotUsable,
  MessageNotFound,
} from "../domain/errors.ts";
import { mentionIdsOf } from "../domain/mentions.ts";
import { isDeleted, type Message, type MessageFile } from "../domain/message.ts";
import { messageContent } from "../domain/message-content.ts";
import { planMessageNotifications } from "../domain/notification-plan.ts";
import { movesForward } from "../domain/read-position.ts";
import type { ChatChanges } from "../ports/chat-changes.ts";
import type { AttachableFile, FilePreparer } from "../ports/chat-files.ts";
import type { ChatNotifications, PostedMessageNotice } from "../ports/chat-notifications.ts";
import type { ChatRepository } from "../ports/chat-repository.ts";
import type { Clock } from "../ports/clock.ts";
import type { Members } from "../ports/members.ts";
import type { TransactionRunner } from "../ports/transaction-runner.ts";
import type { Actor } from "./actor.ts";
import type { ConversationReadings } from "./conversation-reading.ts";
import { ruled, seenBy } from "./seen-conversation.ts";
import { showMessage, type ShownSeenMessage } from "./shown-message.ts";

/**
 * Posts a message as the member, with text, files or both, perhaps as a reply, which reads it for
 * them, and notifies the conversation's audience, the members it mentions by a mention instead.
 */
export class PostMessage {
  readonly #chats: ChatRepository;
  readonly #members: Members;
  readonly #transactions: TransactionRunner;
  readonly #changes: ChatChanges;
  readonly #notifications: ChatNotifications;
  readonly #readings: ConversationReadings;
  readonly #files: FilePreparer;
  readonly #clock: Clock;

  constructor(dependencies: {
    readonly chats: ChatRepository;
    readonly members: Members;
    readonly transactions: TransactionRunner;
    readonly changes: ChatChanges;
    readonly notifications: ChatNotifications;
    readonly readings: ConversationReadings;
    readonly files: FilePreparer;
    readonly clock: Clock;
  }) {
    this.#chats = dependencies.chats;
    this.#members = dependencies.members;
    this.#transactions = dependencies.transactions;
    this.#changes = dependencies.changes;
    this.#notifications = dependencies.notifications;
    this.#readings = dependencies.readings;
    this.#files = dependencies.files;
    this.#clock = dependencies.clock;
  }

  /**
   * Throws `ConversationNotFound` for one the member doesn't see, `ConversationClosed` for a direct
   * message whose other member was removed, `InvalidChatInput` for text the rules refuse,
   * `InvalidMessageContent` for neither text nor files, too many files or one given twice,
   * `FileNotUsable` for a file that isn't the member's own unclaimed upload, and `MessageNotFound`
   * for a reply to a message deleted or of another conversation; none posts anything. The files
   * are claimed in the post's transaction, so a refusal leaves every upload as it was.
   * `mentionedIds` are the ids the text's tokens name, each once, as the contracts' parser reads
   * them; only those the rules keep are stored. Its notifications go once it is committed, and
   * never fail the post.
   */
  async execute(
    actor: Actor,
    conversationId: string,
    given: { readonly text: string; readonly fileIds: readonly string[] },
    mentionedIds: readonly string[],
    replyToId?: string,
  ): Promise<ShownSeenMessage> {
    const content = messageContent(given.text, given.fileIds);
    const at = this.#clock.now();
    const done = this.#transactions.run(() => {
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
      };
      this.#chats.addMessage(message);
      this.#attach(actor, message, content.fileIds);
      const mentionIds = mentionIdsOf(mentionedIds, {
        authorId: actor.memberId,
        conversation: seen.conversation,
        isActiveMember: (memberId) => this.#members.find(memberId) !== undefined,
      });
      this.#chats.replaceMentions(actor.familyId, conversationId, message.id, mentionIds);
      this.#readOwn(actor, message);
      const conversation = { ...seen.conversation, lastMessageAt: at };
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
    });
    this.#changes.messagePosted(done.posted.seen.conversation, done.posted.message.id);
    await this.#notifications.messagePosted(done.notice);
    return done.posted;
  }

  /**
   * Claims the files and attaches them in the order given, after the message they point at; an
   * upload that can't be claimed throws, which rolls the post back.
   */
  #attach(actor: Actor, message: Message, fileIds: readonly string[]): void {
    if (fileIds.length === 0) return;
    const prepared = this.#files.prepare(actor.familyId, actor.memberId, fileIds);
    if (prepared === undefined) throw new FileNotUsable();
    this.#chats.addFiles(prepared.map((file, position) => attached(message, file, position)));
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

function attached(message: Message, file: AttachableFile, position: number): MessageFile {
  return {
    id: file.id,
    familyId: message.familyId,
    messageId: message.id,
    position,
    name: file.name,
    mediaType: file.mediaType,
    size: file.size,
    createdAt: message.createdAt,
  };
}
