import {
  chatRoutes,
  isReactionEmoji,
  mentionedMemberIds,
  problemTypes,
  type ChatConversation,
  type ChatFoundFile,
  type ChatMessage,
  type ChatMessageFile,
  type ChatPin,
  type ChatPoll,
  type ChatReadPosition,
  type ResolvedLink,
} from "@nothomealone/contracts";
import type { FastifyReply, FastifyRequest } from "fastify";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import { sendStoredFile, type Disposition } from "../../../../platform/http/send-stored-file.ts";
import { auditOriginOf, type RequestContext } from "../../../../platform/http/request-context.ts";
import { moduleRoute, type ModuleRoute } from "../../../../platform/modules/index.ts";
import { actorOf, type Actor } from "../../application/actor.ts";
import type { AddMembers } from "../../application/add-members.ts";
import type { ClearChatHistory } from "../../application/clear-chat-history.ts";
import type {
  ConversationReading,
  ConversationReadings,
} from "../../application/conversation-reading.ts";
import type { ClosePoll } from "../../application/close-poll.ts";
import type { CountUnread } from "../../application/count-unread.ts";
import type { CreatePrivateRoom } from "../../application/create-private-room.ts";
import type { CreateRoom } from "../../application/create-room.ts";
import type { DeleteConversation } from "../../application/delete-conversation.ts";
import type { DeleteMessage } from "../../application/delete-message.ts";
import type { EditMessage } from "../../application/edit-message.ts";
import type { GetConversation } from "../../application/get-conversation.ts";
import type { LeaveConversation } from "../../application/leave-conversation.ts";
import type { ListConversations } from "../../application/list-conversations.ts";
import type { ListFiles } from "../../application/list-files.ts";
import type { ListMessages } from "../../application/list-messages.ts";
import type { ListPins } from "../../application/list-pins.ts";
import type { ListReadPositions } from "../../application/list-read-positions.ts";
import type { MarkRead } from "../../application/mark-read.ts";
import type { OpenDirectMessage } from "../../application/open-direct-message.ts";
import type { PinMessage } from "../../application/pin-message.ts";
import type { PostMessage } from "../../application/post-message.ts";
import type { ReadChatFile } from "../../application/read-chat-file.ts";
import type { ReactToMessage } from "../../application/react-to-message.ts";
import type { RenameConversation } from "../../application/rename-conversation.ts";
import type { SearchMessages } from "../../application/search-messages.ts";
import { ruled, type SeenConversation } from "../../application/seen-conversation.ts";
import type { ShownMessage, ShownSeenMessage } from "../../application/shown-message.ts";
import type { SendTyping } from "../../application/typing.ts";
import type { VoteInPoll } from "../../application/vote-in-poll.ts";
import { conversationCan, messageCan, pollCan } from "../../domain/conversation-rules.ts";
import { UnknownReaction } from "../../domain/errors.ts";
import { fileKindOf } from "../../domain/file-kind.ts";
import type { FileCopy, MessageFile, MessageLink } from "../../domain/message.ts";
import type { Poll } from "../../domain/poll.ts";
import type { PlatformLinkedItems } from "../links/platform-linked-items.ts";
import type { ReadPosition } from "../../domain/read-position.ts";
import type { PostedFile } from "../../ports/chat-repository.ts";
import type { Members } from "../../ports/members.ts";
import type { FileStorage } from "../../../../platform/storage/file-storage.ts";
import { answeringProblems } from "./problems.ts";

export interface ChatServices {
  readonly listConversations: ListConversations;
  readonly getConversation: GetConversation;
  readonly createRoom: CreateRoom;
  readonly createPrivateRoom: CreatePrivateRoom;
  readonly openDirectMessage: OpenDirectMessage;
  readonly renameConversation: RenameConversation;
  readonly deleteConversation: DeleteConversation;
  readonly addMembers: AddMembers;
  readonly leaveConversation: LeaveConversation;
  readonly listMessages: ListMessages;
  readonly searchMessages: SearchMessages;
  readonly listFiles: ListFiles;
  readonly postMessage: PostMessage;
  readonly editMessage: EditMessage;
  readonly deleteMessage: DeleteMessage;
  readonly reactToMessage: ReactToMessage;
  readonly voteInPoll: VoteInPoll;
  readonly closePoll: ClosePoll;
  readonly pinMessage: PinMessage;
  readonly listPins: ListPins;
  readonly sendTyping: SendTyping;
  readonly markRead: MarkRead;
  readonly listReadPositions: ListReadPositions;
  readonly countUnread: CountUnread;
  readonly readChatFile: ReadChatFile;
  readonly clearChatHistory: ClearChatHistory;
}

/** Where chat's file rows point: the stored files' bytes, through the storage port. */
export type ChatFileBytes = Pick<FileStorage, "getFile" | "openRead">;

/**
 * The module's routes, each answered by its application service; every answer carries the caller's
 * `can` flags, worked out from the same rules the services enforce, each conversation how far the
 * caller read it, and each link as the caller sees it now (docs/chat/spec.md#links).
 */
export function chatRouteHandlers(
  services: ChatServices,
  members: Members,
  readings: ConversationReadings,
  linkedItems: LinkResolver,
  fileBytes: ChatFileBytes,
): ModuleRoute[] {
  const actor = (context: RequestContext): Actor => actorOf(callerOf(context), members);
  const linksOf: LinksOf = (caller) => resolvedLinksFor(linkedItems, caller);
  const bodyOf: ConversationBodyOf = (caller, seen, links = linksOf(caller)) =>
    conversationBodyWith(caller, seen, readings.of(caller.memberId, seen.conversation), links);
  return [
    ...conversationRoutes(services, actor, bodyOf, linksOf),
    ...membershipRoutes(services, actor, bodyOf),
    ...messageRoutes(services, actor, linksOf),
    ...reactionAndPinRoutes(services, actor, linksOf),
    ...pollRoutes(services, actor),
    ...readingRoutes(services, actor),
    ...fileRoutes(services, actor, fileBytes),
    ...historyRoutes(services, actor),
  ];
}

type ActorOf = (context: RequestContext) => Actor;
/** A stored link as the caller sees it now; null for none. */
type LinkOf = (link: MessageLink | null) => ResolvedLink | null;
type LinkResolver = Pick<PlatformLinkedItems, "resolve">;
/** The links one answer shows the caller, each item resolved once however often it shows. */
type LinksOf = (caller: Actor) => LinkOf;
type ConversationBodyOf = (
  actor: Actor,
  seen: SeenConversation,
  links?: LinkOf,
) => ChatConversation;

function conversationRoutes(
  services: ChatServices,
  actor: ActorOf,
  bodyOf: ConversationBodyOf,
  linksOf: LinksOf,
): ModuleRoute[] {
  return [
    moduleRoute(chatRoutes.listConversations, async (_input, context) =>
      answeringProblems(() => {
        const caller = actor(context);
        const links = linksOf(caller);
        return {
          status: 200,
          body: {
            conversations: services.listConversations
              .execute(caller)
              .map((seen) => bodyOf(caller, seen, links)),
          },
        };
      }),
    ),
    moduleRoute(chatRoutes.getConversation, async ({ params }, context) =>
      answeringProblems(() => {
        const caller = actor(context);
        return {
          status: 200,
          body: bodyOf(caller, services.getConversation.execute(caller, params.conversationId)),
        };
      }),
    ),
    moduleRoute(chatRoutes.createRoom, async ({ body }, context) =>
      answeringProblems(() => {
        const caller = actor(context);
        return {
          status: 201,
          body: bodyOf(caller, services.createRoom.execute(caller, body.name)),
        };
      }),
    ),
    moduleRoute(chatRoutes.createPrivateRoom, async ({ body }, context) =>
      answeringProblems(() => {
        const caller = actor(context);
        return {
          status: 201,
          body: bodyOf(
            caller,
            services.createPrivateRoom.execute(caller, body.name, body.memberIds),
          ),
        };
      }),
    ),
    moduleRoute(chatRoutes.openDirectMessage, async ({ body }, context) =>
      answeringProblems(() => {
        const caller = actor(context);
        const { seen, made } = services.openDirectMessage.execute(caller, body.memberId);
        return { status: made ? 201 : 200, body: bodyOf(caller, seen) };
      }),
    ),
    moduleRoute(chatRoutes.renameConversation, async ({ params, body }, context) =>
      answeringProblems(() => {
        const caller = actor(context);
        return {
          status: 200,
          body: bodyOf(
            caller,
            services.renameConversation.execute(caller, params.conversationId, body.name),
          ),
        };
      }),
    ),
    moduleRoute(chatRoutes.deleteConversation, async ({ params }, context) =>
      answeringProblems(() => {
        services.deleteConversation.execute(actor(context), params.conversationId);
        return { status: 204 };
      }),
    ),
  ];
}

function membershipRoutes(
  services: ChatServices,
  actor: ActorOf,
  bodyOf: ConversationBodyOf,
): ModuleRoute[] {
  return [
    moduleRoute(chatRoutes.addMembers, async ({ params, body }, context) =>
      answeringProblems(() => {
        const caller = actor(context);
        return {
          status: 200,
          body: bodyOf(
            caller,
            services.addMembers.execute(caller, params.conversationId, body.memberIds),
          ),
        };
      }),
    ),
    moduleRoute(chatRoutes.leaveConversation, async ({ params }, context) =>
      answeringProblems(() => {
        services.leaveConversation.execute(actor(context), params.conversationId);
        return { status: 204 };
      }),
    ),
  ];
}

function messageRoutes(services: ChatServices, actor: ActorOf, linksOf: LinksOf): ModuleRoute[] {
  return [
    moduleRoute(chatRoutes.listMessages, async ({ params, query }, context) =>
      answeringProblems(() => {
        const caller = actor(context);
        const page = services.listMessages.execute(caller, params.conversationId, query.cursor);
        const links = linksOf(caller);
        return {
          status: 200,
          body: {
            messages: page.messages.map((message) =>
              messageBody(caller, page.seen, message, links),
            ),
            nextCursor: page.nextCursor,
          },
        };
      }),
    ),
    moduleRoute(chatRoutes.searchMessages, async ({ query }, context) =>
      answeringProblems(() => {
        const caller = actor(context);
        const page = services.searchMessages.execute(caller, query);
        const links = linksOf(caller);
        return {
          status: 200,
          body: {
            messages: page.messages.map((found) => seenMessageBody(caller, found, links)),
            total: page.total,
            nextCursor: page.nextCursor,
          },
        };
      }),
    ),
    moduleRoute(chatRoutes.postMessage, async ({ params, body }, context) =>
      answeringProblems(async () => {
        const caller = actor(context);
        const text = body.text ?? "";
        const posted = await services.postMessage.execute(
          caller,
          params.conversationId,
          { text, fileIds: body.fileIds ?? [], link: body.link, poll: body.poll },
          mentionedMemberIds(text),
          body.replyToId,
        );
        return { status: 201, body: seenMessageBody(caller, posted, linksOf(caller)) };
      }),
    ),
    moduleRoute(chatRoutes.editMessage, async ({ params, body }, context) =>
      answeringProblems(() => {
        const caller = actor(context);
        return {
          status: 200,
          body: seenMessageBody(
            caller,
            services.editMessage.execute(
              caller,
              params.messageId,
              body.text,
              mentionedMemberIds(body.text),
            ),
            linksOf(caller),
          ),
        };
      }),
    ),
    moduleRoute(chatRoutes.deleteMessage, async ({ params }, context) =>
      answeringProblems(() => {
        services.deleteMessage.execute(actor(context), params.messageId);
        return { status: 204 };
      }),
    ),
  ];
}

function reactionAndPinRoutes(
  services: ChatServices,
  actor: ActorOf,
  linksOf: LinksOf,
): ModuleRoute[] {
  return [
    // The router hands the emoji over decoded from the path, as the contract asks it encoded.
    moduleRoute(chatRoutes.addReaction, async ({ params }, context) =>
      answeringProblems(() => {
        services.reactToMessage.add(actor(context), params.messageId, reactionEmoji(params.emoji));
        return { status: 204 };
      }),
    ),
    moduleRoute(chatRoutes.removeReaction, async ({ params }, context) =>
      answeringProblems(() => {
        services.reactToMessage.remove(
          actor(context),
          params.messageId,
          reactionEmoji(params.emoji),
        );
        return { status: 204 };
      }),
    ),
    moduleRoute(chatRoutes.pinMessage, async ({ params }, context) =>
      answeringProblems(() => {
        services.pinMessage.pin(actor(context), params.messageId);
        return { status: 204 };
      }),
    ),
    moduleRoute(chatRoutes.unpinMessage, async ({ params }, context) =>
      answeringProblems(() => {
        services.pinMessage.unpin(actor(context), params.messageId);
        return { status: 204 };
      }),
    ),
    moduleRoute(chatRoutes.listPins, async ({ params }, context) =>
      answeringProblems(() => {
        const caller = actor(context);
        const { seen, messages } = services.listPins.execute(caller, params.conversationId);
        const links = linksOf(caller);
        return {
          status: 200,
          body: { pins: messages.map((message) => pinBody(caller, seen, message, links)) },
        };
      }),
    ),
    moduleRoute(chatRoutes.sendTyping, async ({ params }, context) =>
      answeringProblems(() => {
        services.sendTyping.execute(actor(context), params.conversationId);
        return { status: 204 };
      }),
    ),
  ];
}

function pollRoutes(services: ChatServices, actor: ActorOf): ModuleRoute[] {
  return [
    moduleRoute(chatRoutes.voteInPoll, async ({ params, body }, context) =>
      answeringProblems(() => {
        services.voteInPoll.execute(actor(context), params.messageId, body.optionIds);
        return { status: 204 };
      }),
    ),
    moduleRoute(chatRoutes.closePoll, async ({ params }, context) =>
      answeringProblems(async () => {
        await services.closePoll.execute(actor(context), params.messageId);
        return { status: 204 };
      }),
    ),
  ];
}

function readingRoutes(services: ChatServices, actor: ActorOf): ModuleRoute[] {
  return [
    moduleRoute(chatRoutes.markRead, async ({ params, body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: services.markRead.execute(actor(context), params.conversationId, body.messageId),
      })),
    ),
    moduleRoute(chatRoutes.listReadPositions, async ({ params }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: {
          readPositions: services.listReadPositions
            .execute(actor(context), params.conversationId)
            .map(readPositionBody),
        },
      })),
    ),
    moduleRoute(chatRoutes.unreadCount, async (_input, context) =>
      answeringProblems(() => ({
        status: 200,
        body: { count: services.countUnread.execute(actor(context)) },
      })),
    ),
  ];
}

function fileRoutes(
  services: ChatServices,
  actor: ActorOf,
  fileBytes: ChatFileBytes,
): ModuleRoute[] {
  // HEAD is answered by the same handlers, which send the headers without opening the bytes.
  const sendCopy = async (
    copy: FileCopy,
    fileId: string,
    context: RequestContext,
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<FastifyReply> => {
    const caller = actor(context);
    const copyId = await answeringProblems(() => services.readChatFile.copy(caller, fileId, copy));
    // Inline: a copy is always a WebP the server made, never a member's own bytes.
    return sendChatFile(fileBytes, caller, copyId, "by-type", request, reply);
  };
  return [
    moduleRoute(chatRoutes.listFiles, async ({ params, query }, context) =>
      answeringProblems(() => {
        const page = services.listFiles.execute(actor(context), params.conversationId, query);
        return {
          status: 200,
          body: {
            files: page.files.map(foundFileBody),
            total: page.total,
            nextCursor: page.nextCursor,
          },
        };
      }),
    ),
    moduleRoute(chatRoutes.downloadFile, async ({ params }, context, { request, reply }) => {
      const caller = actor(context);
      const file = await answeringProblems(() =>
        services.readChatFile.execute(caller, params.fileId),
      );
      // Always a download, so nothing a member sent, such as an SVG or a page, opens as one of the
      // instance's own pages (docs/chat/decisions/0002-any-file-type.md).
      return sendChatFile(fileBytes, caller, file.id, "attachment", request, reply);
    }),
    moduleRoute(chatRoutes.downloadFileThumbnail, async ({ params }, context, { request, reply }) =>
      sendCopy("thumbnail", params.fileId, context, request, reply),
    ),
    moduleRoute(chatRoutes.downloadFileDisplay, async ({ params }, context, { request, reply }) =>
      sendCopy("display", params.fileId, context, request, reply),
    ),
  ];
}

function historyRoutes(services: ChatServices, actor: ActorOf): ModuleRoute[] {
  return [
    moduleRoute(chatRoutes.measureChatHistoryClearing, async ({ query }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: services.clearChatHistory.measure(actor(context), query.clearing),
      })),
    ),
    moduleRoute(chatRoutes.clearChatHistory, async ({ body }, context) =>
      answeringProblems(() => ({
        status: 200,
        body: services.clearChatHistory.execute(
          actor(context),
          body.clearing,
          auditOriginOf(context),
        ),
      })),
    ),
  ];
}

/** Sends one of chat's stored files, which the caller was found to see. */
async function sendChatFile(
  fileBytes: ChatFileBytes,
  caller: Actor,
  fileId: string,
  disposition: Disposition,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply> {
  const stored = fileBytes.getFile(caller.familyId, fileId);
  if (stored === undefined) throw new HttpProblem(404, problemTypes.notFound);
  return sendStoredFile(
    request,
    reply,
    stored,
    async (range) => fileBytes.openRead(caller.familyId, stored.id, range),
    { disposition },
  );
}

/** Where a chat file downloads from. */
function chatFilePath(fileId: string): string {
  return chatRoutes.downloadFile.path.replace(":fileId", encodeURIComponent(fileId));
}

/** Where a chat file's copy shows from; null when the server made none. */
function chatCopyPath(file: MessageFile, copy: FileCopy): string | null {
  if (file.copies === null) return null;
  const route =
    copy === "thumbnail" ? chatRoutes.downloadFileThumbnail : chatRoutes.downloadFileDisplay;
  return route.path.replace(":fileId", encodeURIComponent(file.id));
}

/** The emoji, if it is one of the contracts' fixed set; any other throws `UnknownReaction`. */
function reactionEmoji(emoji: string): string {
  if (!isReactionEmoji(emoji)) throw new UnknownReaction();
  return emoji;
}

function callerOf(context: RequestContext): Omit<Actor, "permission"> {
  if (context.caller === null) throw new HttpProblem(401, problemTypes.signInRequired);
  const { familyId, memberId, role, isAdmin } = context.caller;
  return { familyId, memberId, role, isAdmin };
}

function conversationBodyWith(
  actor: Actor,
  seen: SeenConversation,
  reading: ConversationReading,
  links: LinkOf,
): ChatConversation {
  const { conversation, closed } = seen;
  return {
    id: conversation.id,
    kind: conversation.kind,
    name: conversation.name,
    createdBy: conversation.createdBy,
    createdAt: conversation.createdAt.toISOString(),
    lastMessageAt: conversation.lastMessageAt?.toISOString() ?? null,
    lastMessage:
      conversation.lastMessage === null
        ? null
        : {
            ...conversation.lastMessage,
            link: links(conversation.lastMessage.link),
            createdAt: conversation.lastMessage.createdAt.toISOString(),
          },
    memberIds: [...conversation.memberIds],
    closed,
    pinnedCount: conversation.pinnedCount,
    unreadCount: reading.unreadCount,
    lastReadMessageId: reading.lastReadMessageId,
    firstUnreadMessageId: reading.firstUnreadMessageId,
    can: conversationCan(actor, ruled(seen)),
  };
}

function readPositionBody(position: ReadPosition): ChatReadPosition {
  return {
    memberId: position.memberId,
    messageId: position.messageId,
    readAt: position.updatedAt.toISOString(),
  };
}

function messageBody(
  actor: Actor,
  seen: SeenConversation,
  message: ShownMessage,
  links: LinkOf,
): ChatMessage {
  return {
    id: message.id,
    conversationId: message.conversationId,
    authorId: message.authorId,
    text: message.text,
    files: message.files.map(fileBody),
    link: links(message.link),
    createdAt: message.createdAt.toISOString(),
    editedAt: message.editedAt?.toISOString() ?? null,
    deletedAt: message.deletedAt?.toISOString() ?? null,
    replyTo:
      message.replyTo === null ? null : { ...message.replyTo, link: links(message.replyTo.link) },
    mentionIds: [...message.mentionIds],
    reactions: message.reactions.map(({ emoji, memberIds }) => ({
      emoji,
      memberIds: [...memberIds],
    })),
    pinned:
      message.pinned === null
        ? null
        : { by: message.pinned.by, at: message.pinned.at.toISOString() },
    poll: message.poll === null ? null : pollBody(actor, seen, message, message.poll),
    can: messageCan(actor, ruled(seen), message),
  };
}

function pollBody(
  actor: Actor,
  seen: SeenConversation,
  message: ShownMessage,
  poll: Poll,
): ChatPoll {
  return {
    kind: poll.kind,
    several: poll.several,
    options: poll.options.map(({ id, value, memberIds }) => ({
      id,
      value,
      memberIds: [...memberIds],
    })),
    closed: poll.closed === null ? null : { by: poll.closed.by, at: poll.closed.at.toISOString() },
    can: pollCan(actor, ruled(seen), message, poll),
  };
}

function fileBody(file: MessageFile): ChatMessageFile {
  return {
    id: file.id,
    name: file.name,
    mediaType: file.mediaType,
    size: file.size,
    kind: fileKindOf(file),
    url: chatFilePath(file.id),
    thumbnailUrl: chatCopyPath(file, "thumbnail"),
    displayUrl: chatCopyPath(file, "display"),
    width: file.copies?.width ?? null,
    height: file.copies?.height ?? null,
  };
}

function foundFileBody({ file, authorId, postedAt }: PostedFile): ChatFoundFile {
  return {
    file: fileBody(file),
    messageId: file.messageId,
    authorId,
    createdAt: postedAt.toISOString(),
  };
}

function seenMessageBody(
  actor: Actor,
  { seen, message }: ShownSeenMessage,
  links: LinkOf,
): ChatMessage {
  return messageBody(actor, seen, message, links);
}

function pinBody(
  actor: Actor,
  seen: SeenConversation,
  message: ShownMessage,
  links: LinkOf,
): ChatPin {
  if (message.pinned === null) throw new Error("A pinned message has its pin");
  return {
    message: messageBody(actor, seen, message, links),
    pinnedBy: message.pinned.by,
    pinnedAt: message.pinned.at.toISOString(),
  };
}

/**
 * The caller's resolutions of the links one answer shows, each item resolved once: never the
 * stored module key and item id, which another reader may see differently.
 */
function resolvedLinksFor(linkedItems: LinkResolver, caller: Actor): LinkOf {
  const resolved = new Map<string, ResolvedLink>();
  return (link) => {
    if (link === null) return null;
    const key = `${link.module}:${link.itemId}`;
    let answer = resolved.get(key);
    if (answer === undefined) {
      answer = linkedItems.resolve(caller, link);
      resolved.set(key, answer);
    }
    return answer;
  };
}
