import { z } from "zod";
import {
  STORED_FILE_DOWNLOAD_DESCRIPTION,
  storedFileRequestHeaders,
  storedFileResponses,
} from "../files.ts";
import { resolvedLinkSchema, storedLinkSchema } from "../links.ts";
import { defineRoute, noContent } from "../route.ts";
import { chatPollSchema, newPollSchema, pollVoteSchema } from "./polls.ts";
import { searchCursorSchema, searchPageFields, searchQuerySchema } from "../search.ts";
import { reactions } from "./reactions.ts";

/** The module's key, which its routes, events and translation namespace carry. */
export const CHAT_MODULE_KEY = "chat";

/** docs/chat/spec.md, Conversations: a family or private room's name, trimmed. */
export const ROOM_NAME_MAX_LENGTH = 80;
/** docs/chat/spec.md, Messages: a message's text, trimmed. */
export const MESSAGE_TEXT_MAX_LENGTH = 4000;
/** docs/chat/spec.md, Files: how many files one message carries. */
export const MESSAGE_FILES_MAX = 10;
/** How many messages one page of a conversation holds. */
export const MESSAGES_PAGE_SIZE = 50;
/** How many characters of the message replied to a reply's quote carries, tokens kept. */
export const REPLY_EXCERPT_MAX_LENGTH = 200;
/** How many characters of its first line a conversation's last message carries, tokens kept. */
export const LAST_MESSAGE_TEXT_MAX_LENGTH = 140;

export const conversationIdSchema = z.uuid().describe("The conversation's id.");
export const messageIdSchema = z.uuid().describe("The message's id.");
const memberIdSchema = z.uuid();

/** The four kinds of conversation (docs/chat/decisions/0001-direct-messages-and-private-rooms.md). */
export const conversationKinds = ["general", "family-room", "private-room", "direct"] as const;
export type ConversationKind = (typeof conversationKinds)[number];

export const conversationKindSchema = z
  .enum(conversationKinds)
  .describe(
    "`general`, the family's one conversation; `family-room`, seen by everyone with view; `private-room`, seen by its members only; `direct`, between two members.",
  );

export const roomNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(ROOM_NAME_MAX_LENGTH)
  .describe("The room's name, 1 to 80 characters once trimmed.");

export const messageTextSchema = z
  .string()
  .trim()
  .min(1)
  .max(MESSAGE_TEXT_MAX_LENGTH)
  .describe("The message's plain text, 1 to 4,000 characters once trimmed.");

/** A message's text when it may carry files or a link instead: empty only with one of them. */
export const messageTextOrEmptySchema = z
  .string()
  .trim()
  .max(MESSAGE_TEXT_MAX_LENGTH)
  .describe(
    "The message's plain text, up to 4,000 characters once trimmed; empty only when the message has files or a link.",
  );

export const chatFileIdSchema = z.uuid().describe("The file's id.");

/**
 * How a file shows in a message (docs/chat/decisions/0002-any-file-type.md): an image the server
 * made copies of shows its thumbnail, video and audio play in the page, everything else is a
 * download (docs/chat/decisions/0004-image-copies-without-metadata.md).
 */
export const chatFileKinds = ["image", "video", "audio", "file"] as const;
export type ChatFileKind = (typeof chatFileKinds)[number];

export const chatMessageFileSchema = z
  .strictObject({
    id: chatFileIdSchema,
    name: z.string().describe("The file's name, as its uploader gave it."),
    mediaType: z
      .string()
      .describe(
        "The stored original's media type: the server's for an image or video it stripped, otherwise the one its uploader declared.",
      ),
    size: z.int().min(0).describe("The stored original's size in bytes."),
    kind: z
      .enum(chatFileKinds)
      .describe(
        "`image` shows its thumbnail and opens its display copy; `video` and `audio` play in the page; `file` downloads.",
      ),
    url: z
      .string()
      .describe(
        "Where the original downloads from: `/api/v1/chat/files/<id>`, always as an attachment.",
      ),
    thumbnailUrl: z
      .string()
      .nullable()
      .describe(
        "The WebP thumbnail, at most 400 px on its long side: `/api/v1/chat/files/<id>/thumbnail`, shown inline; null when the server made no copies.",
      ),
    displayUrl: z
      .string()
      .nullable()
      .describe(
        "The WebP display copy, at most 1600 px on its long side: `/api/v1/chat/files/<id>/display`, shown inline; null when the server made no copies. A video's is its poster frame.",
      ),
    width: z
      .int()
      .min(1)
      .nullable()
      .describe(
        "The upright original's width in pixels, or the poster's for a video; null without copies.",
      ),
    height: z
      .int()
      .min(1)
      .nullable()
      .describe(
        "The upright original's height in pixels, or the poster's for a video; null without copies.",
      ),
  })
  .describe("A file attached to a message.");

export type ChatMessageFile = z.infer<typeof chatMessageFileSchema>;

/**
 * A message's link as the caller sees it now (docs/chat/spec.md, Links): resolved for each reader,
 * never the stored module key and item id.
 */
const messageLinkSchema = resolvedLinkSchema
  .nullable()
  .describe("Its link to another module's item, resolved for the caller; null when it has none.");

export const chatConversationSchema = z
  .strictObject({
    id: conversationIdSchema,
    kind: conversationKindSchema,
    name: z
      .string()
      .nullable()
      .describe("The room's name; null for General and a direct message, which clients name."),
    createdBy: memberIdSchema
      .nullable()
      .describe("The member who made the conversation; null for General."),
    createdAt: z.iso.datetime().describe("When the conversation was made."),
    lastMessageAt: z.iso
      .datetime()
      .nullable()
      .describe("When its latest message was posted; null while it has none."),
    lastMessage: z
      .strictObject({
        id: messageIdSchema,
        authorId: memberIdSchema.describe("The member who posted it."),
        text: z
          .string()
          .describe(
            "The message's first line, cut to 140 characters, a `<@memberId>` mention the cut falls in kept whole; empty for a message with files or a link alone.",
          ),
        fileCount: z.int().min(0).describe("How many files the message carries."),
        link: messageLinkSchema,
        createdAt: z.iso.datetime().describe("When it was posted."),
      })
      .nullable()
      .describe("Its newest message that isn't deleted; null while none is left."),
    memberIds: z
      .array(memberIdSchema)
      .describe(
        "A private room's or direct message's members, removed members of a direct message included; empty for General and family rooms, which everyone with view sees.",
      ),
    closed: z
      .boolean()
      .describe(
        "Whether it takes no new messages: a direct message whose other member was removed.",
      ),
    pinnedCount: z.int().min(0).describe("How many of its messages are pinned."),
    unreadCount: z
      .int()
      .min(0)
      .describe(
        "How many messages the caller hasn't read: others' messages, not deleted, after the caller's read position, or after they joined the family or were added to it when they have none.",
      ),
    lastReadMessageId: messageIdSchema
      .nullable()
      .describe("The last message the caller read in it; null while they have read none."),
    firstUnreadMessageId: messageIdSchema
      .nullable()
      .describe("The oldest message the caller hasn't read; null when they have read them all."),
    can: z
      .strictObject({
        post: z.boolean().describe("Whether the caller may post in it now."),
        rename: z.boolean().describe("Whether the caller may rename it."),
        delete: z.boolean().describe("Whether the caller may delete it, with its messages."),
        addMembers: z.boolean().describe("Whether the caller may add members to it."),
        leave: z.boolean().describe("Whether the caller may leave it."),
      })
      .describe("What the caller may do with the conversation, worked out on the server."),
  })
  .describe("A conversation the caller sees.");

export type ChatConversation = z.infer<typeof chatConversationSchema>;

const reactionEmojiSchema = z
  .string()
  .min(1)
  .max(32)
  .describe(
    `One emoji of the fixed set, URL-encoded in a path: ${reactions.map((reaction) => reaction.emoji).join(" ")}. Any other is \`validation-failed\`, with the reason \`unknown-reaction\`.`,
  );

const replyToSchema = z
  .strictObject({
    messageId: messageIdSchema.describe("The message replied to."),
    authorId: memberIdSchema.describe("Who posted the message replied to."),
    text: z
      .string()
      .nullable()
      .describe(
        "The first 200 characters of its text, mention tokens kept; null once it is deleted.",
      ),
    fileCount: z
      .int()
      .min(0)
      .describe(
        "How many files it carries; 0 once it is deleted. A quote of files alone shows them.",
      ),
    firstFileName: z
      .string()
      .nullable()
      .describe("Its first file's name; null when it has none, or once it is deleted."),
    link: messageLinkSchema.describe(
      "Its link, resolved for the caller; null when it has none, or once it is deleted.",
    ),
    deleted: z
      .boolean()
      .describe("Whether the message replied to is deleted, or gone with its data."),
  })
  .describe("The quote of the message a reply answers; it never changes once posted.");

const messageReactionSchema = z
  .strictObject({
    emoji: reactionEmojiSchema.describe("The emoji, one of the fixed set."),
    memberIds: z
      .array(memberIdSchema)
      .min(1)
      .describe("Who reacted with it, in the order they did; a removed member's id stays."),
  })
  .describe("One emoji given to the message, with who gave it.");

export const chatMessageSchema = z
  .strictObject({
    id: messageIdSchema,
    conversationId: conversationIdSchema.describe("The conversation the message is in."),
    authorId: memberIdSchema.describe("The member who posted it; a removed member's id stays."),
    text: z
      .string()
      .describe(
        "The message's plain text; empty once it is deleted, or when it is files or a link alone.",
      ),
    files: z
      .array(chatMessageFileSchema)
      .max(MESSAGE_FILES_MAX)
      .describe("Its files, in the order they were attached; empty once it is deleted."),
    link: messageLinkSchema.describe(
      "Its link to another module's item, resolved for the caller; null when it has none, or once it is deleted.",
    ),
    createdAt: z.iso.datetime().describe("When it was posted."),
    editedAt: z.iso
      .datetime()
      .nullable()
      .describe("When its author last edited it, shown as edited; null if never."),
    deletedAt: z.iso
      .datetime()
      .nullable()
      .describe("When it was deleted, shown as Message deleted; null while it isn't."),
    replyTo: replyToSchema
      .nullable()
      .describe("The quote of the message it answers; null if none."),
    mentionIds: z
      .array(memberIdSchema)
      .describe(
        "The members it mentions who are notified of it: active, in its audience, and not its author.",
      ),
    reactions: z
      .array(messageReactionSchema)
      .describe("Its reactions, one per emoji, in the order each emoji was first given."),
    pinned: z
      .strictObject({
        by: memberIdSchema.describe("Who pinned it."),
        at: z.iso.datetime().describe("When it was pinned."),
      })
      .nullable()
      .describe("Its pin; null while it isn't pinned."),
    poll: chatPollSchema
      .nullable()
      .describe(
        "Its poll, whose question is the message's text; null when it has none, or once it is deleted.",
      ),
    can: z
      .strictObject({
        edit: z.boolean().describe("Whether the caller may edit it; never a poll."),
        delete: z.boolean().describe("Whether the caller may delete it."),
        reply: z.boolean().describe("Whether the caller may reply to it."),
        react: z.boolean().describe("Whether the caller may react to it."),
        pin: z.boolean().describe("Whether the caller may pin or unpin it."),
      })
      .describe("What the caller may do with the message, worked out on the server."),
  })
  .describe("A message of a conversation.");

export type ChatMessage = z.infer<typeof chatMessageSchema>;

const conversationParams = z.strictObject({ conversationId: conversationIdSchema });
const messageParams = z.strictObject({ messageId: messageIdSchema });
const reactionParams = z.strictObject({ messageId: messageIdSchema, emoji: reactionEmojiSchema });

export const chatPinSchema = z
  .strictObject({
    message: chatMessageSchema.describe("The message pinned."),
    pinnedBy: memberIdSchema.describe("Who pinned it."),
    pinnedAt: z.iso.datetime().describe("When it was pinned."),
  })
  .describe("A pinned message.");

export type ChatPin = z.infer<typeof chatPinSchema>;

export const chatReadPositionSchema = z
  .strictObject({
    memberId: memberIdSchema.describe("The member who read it."),
    messageId: messageIdSchema.describe("The last message the member read."),
    readAt: z.iso.datetime().describe("When the member's read position last moved."),
  })
  .describe("A member's read position in a conversation.");

export type ChatReadPosition = z.infer<typeof chatReadPositionSchema>;

const memberIdsSchema = z
  .array(memberIdSchema)
  .min(1)
  .max(100)
  .describe("Members of the family, none removed; repeats count once.");

const cursorSchema = z.string().max(200).describe("Where the page starts, from `nextCursor`.");

const messagesPageSchema = z
  .strictObject({
    messages: z
      .array(chatMessageSchema)
      .describe("Up to 50 messages, newest first, deleted ones included."),
    nextCursor: z
      .string()
      .nullable()
      .describe("Pass as `cursor` for the next, older page; null when this is the last."),
  })
  .describe("One page of a conversation's messages.");

/** The two groups a conversation's files show in (docs/chat/spec.md#search). */
export const chatFileGroups = ["photos-and-videos", "other-files"] as const;
export type ChatFileGroup = (typeof chatFileGroups)[number];

export const chatFileGroupSchema = z
  .enum(chatFileGroups)
  .describe(
    "`photos-and-videos`, the files of kind `image` and `video`; `other-files`, those of kind `audio` and `file`.",
  );

export const chatFoundFileSchema = z
  .strictObject({
    file: chatMessageFileSchema.describe("The file."),
    messageId: messageIdSchema.describe("The message it is attached to."),
    authorId: memberIdSchema.describe("The member who posted it, removed or not."),
    createdAt: z.iso.datetime().describe("When its message was posted."),
  })
  .describe("A file of a conversation, with the message it is attached to.");

export type ChatFoundFile = z.infer<typeof chatFoundFileSchema>;

/** How old a message must be, in days, before "Clear chat history" takes it or its files. */
export const CHAT_HISTORY_CLEARING_AGE_DAYS = 30;

/**
 * What "Clear chat history" takes, from every conversation of the family, private rooms and direct
 * messages included (docs/chat/spec.md#clearing-chat-history):
 * - `old-files`: the files of messages older than 30 days; a message left with no text is deleted.
 * - `old-messages`: messages older than 30 days, with their files; each shows as Message deleted.
 * - `everything`: every conversation, with all its messages and files; General starts empty.
 */
export const chatHistoryClearings = ["old-files", "old-messages", "everything"] as const;
export type ChatHistoryClearing = (typeof chatHistoryClearings)[number];

export const chatHistoryClearingSchema = z
  .enum(chatHistoryClearings)
  .describe(
    "What to clear: `old-files` the files of messages older than 30 days, `old-messages` those messages with their files, `everything` every conversation with all its messages and files.",
  );

export const chatHistoryClearingSizeSchema = z
  .strictObject({
    conversationCount: z
      .int()
      .min(0)
      .describe("The conversations it deletes; 0 unless `everything`."),
    messageCount: z
      .int()
      .min(0)
      .describe("The messages it deletes, not counting those deleted already."),
    fileCount: z
      .int()
      .min(0)
      .describe("The files it deletes; a file's copies are no files of their own."),
    bytes: z.int().min(0).describe("The bytes those files take, their copies included."),
  })
  .describe("How much a clearing of chat history takes.");
export type ChatHistoryClearingSize = z.infer<typeof chatHistoryClearingSizeSchema>;

const conversationResponse = chatConversationSchema.describe("The conversation as it is now.");
const messageResponse = chatMessageSchema.describe("The message as it is now.");

export const chatRoutes = {
  listConversations: defineRoute({
    method: "get",
    path: "/api/v1/chat/conversations",
    operationId: "listChatConversations",
    description:
      "Lists the conversations the caller sees: General first, then the rest by their latest message, or when they were made, newest first. General is made on first use.",
    module: CHAT_MODULE_KEY,
    access: "view",
    responses: {
      200: z
        .strictObject({
          conversations: z
            .array(chatConversationSchema)
            .describe("General first, then by recent activity."),
        })
        .describe("The conversations the caller sees."),
    },
  }),
  getConversation: defineRoute({
    method: "get",
    path: "/api/v1/chat/conversations/:conversationId",
    operationId: "getChatConversation",
    description:
      "Gives a conversation; a private room or direct message the caller isn't a member of is `not-found`, for a Parent or an admin too.",
    module: CHAT_MODULE_KEY,
    access: "view",
    request: { params: conversationParams },
    responses: { 200: chatConversationSchema },
  }),
  createRoom: defineRoute({
    method: "post",
    path: "/api/v1/chat/rooms",
    operationId: "createChatRoom",
    description: "Makes a family room, which everyone with view sees.",
    module: CHAT_MODULE_KEY,
    access: "edit",
    request: {
      body: z.strictObject({ name: roomNameSchema }).describe("The new family room."),
    },
    responses: { 201: chatConversationSchema.describe("The room made.") },
  }),
  createPrivateRoom: defineRoute({
    method: "post",
    path: "/api/v1/chat/private-rooms",
    operationId: "createChatPrivateRoom",
    description:
      "Makes a private room with the caller and the members picked. A member removed or unknown is `validation-failed`, with the reason `member-not-found`.",
    module: CHAT_MODULE_KEY,
    access: "edit",
    request: {
      body: z
        .strictObject({
          name: roomNameSchema,
          memberIds: memberIdsSchema.describe(
            "The members to add besides the caller; at least one other member.",
          ),
        })
        .describe("The new private room."),
    },
    responses: { 201: chatConversationSchema.describe("The room made.") },
  }),
  openDirectMessage: defineRoute({
    method: "post",
    path: "/api/v1/chat/direct-messages",
    operationId: "openChatDirectMessage",
    description:
      "Gives the caller's direct message with the member (200), making it when they have none (201). The caller, a removed member or an unknown one is `validation-failed`.",
    module: CHAT_MODULE_KEY,
    access: "edit",
    request: {
      body: z
        .strictObject({ memberId: memberIdSchema.describe("The other member.") })
        .describe("Whom to talk with."),
    },
    responses: {
      200: chatConversationSchema.describe("The pair's direct message, already there."),
      201: chatConversationSchema.describe("The pair's direct message, just made."),
    },
  }),
  renameConversation: defineRoute({
    method: "patch",
    path: "/api/v1/chat/conversations/:conversationId",
    operationId: "renameChatConversation",
    description:
      "Renames a family room, or a private room by its creator while a member. General and direct messages are `forbidden`.",
    module: CHAT_MODULE_KEY,
    access: "edit",
    request: {
      params: conversationParams,
      body: z.strictObject({ name: roomNameSchema }).describe("The room's new name."),
    },
    responses: { 200: conversationResponse },
  }),
  deleteConversation: defineRoute({
    method: "delete",
    path: "/api/v1/chat/conversations/:conversationId",
    operationId: "deleteChatConversation",
    description:
      "Deletes a room with all its messages: a family room by its creator, a Parent or an admin; a private room by its creator while a member. General and direct messages are `forbidden`.",
    module: CHAT_MODULE_KEY,
    access: "edit",
    request: { params: conversationParams },
    responses: { 204: noContent("The room and its messages are deleted.") },
  }),
  addMembers: defineRoute({
    method: "post",
    path: "/api/v1/chat/conversations/:conversationId/members",
    operationId: "addChatMembers",
    description:
      "Adds members to a private room the caller is a member of; one already in it stays. A member removed or unknown is `validation-failed`; any other kind is `forbidden`.",
    module: CHAT_MODULE_KEY,
    access: "edit",
    request: {
      params: conversationParams,
      body: z
        .strictObject({ memberIds: memberIdsSchema.describe("The members to add.") })
        .describe("Whom to add."),
    },
    responses: { 200: conversationResponse },
  }),
  leaveConversation: defineRoute({
    method: "delete",
    path: "/api/v1/chat/conversations/:conversationId/membership",
    operationId: "leaveChatConversation",
    description:
      "Takes the caller out of a private room; the last member out deletes it, with its messages. Any other kind is `forbidden`.",
    module: CHAT_MODULE_KEY,
    access: "edit",
    request: { params: conversationParams },
    responses: { 204: noContent("The caller left the room.") },
  }),
  listMessages: defineRoute({
    method: "get",
    path: "/api/v1/chat/conversations/:conversationId/messages",
    operationId: "listChatMessages",
    description: "Lists a conversation's messages, newest first, 50 a page.",
    module: CHAT_MODULE_KEY,
    access: "view",
    request: {
      params: conversationParams,
      query: z.strictObject({ cursor: cursorSchema.optional() }).describe("Which page."),
    },
    responses: { 200: messagesPageSchema },
  }),
  searchMessages: defineRoute({
    method: "get",
    path: "/api/v1/chat/messages/search",
    operationId: "searchChatMessages",
    description:
      "Finds messages by their text, newest first, 50 a page: in one conversation, or in every one the caller sees. Deleted messages are never found. A conversation the caller doesn't see is `not-found`.",
    module: CHAT_MODULE_KEY,
    access: "view",
    request: {
      query: z
        .strictObject({
          query: searchQuerySchema,
          conversationId: conversationIdSchema
            .optional()
            .describe("The conversation to search; every one the caller sees when left out."),
          cursor: searchCursorSchema.optional(),
        })
        .describe("What to find, where, and which page."),
    },
    responses: {
      200: z
        .strictObject({
          messages: z
            .array(chatMessageSchema)
            .describe("Up to 50 messages found, newest first, each naming its conversation."),
          ...searchPageFields,
        })
        .describe("One page of the messages found."),
    },
  }),
  listFiles: defineRoute({
    method: "get",
    path: "/api/v1/chat/conversations/:conversationId/files",
    operationId: "listChatFiles",
    description:
      "Lists a conversation's files, or finds them by name, the newest message's first, 50 a page.",
    module: CHAT_MODULE_KEY,
    access: "view",
    request: {
      params: conversationParams,
      query: z
        .strictObject({
          query: searchQuerySchema
            .optional()
            .describe("What to find in the files' names, as in a search; every file without it."),
          group: chatFileGroupSchema.optional().describe("Only this group; both when left out."),
          cursor: searchCursorSchema.optional(),
        })
        .describe("Which files, and which page."),
    },
    responses: {
      200: z
        .strictObject({
          files: z
            .array(chatFoundFileSchema)
            .describe("Up to 50 files, the newest message's first, in their order in a message."),
          ...searchPageFields,
        })
        .describe("One page of a conversation's files."),
    },
  }),
  postMessage: defineRoute({
    method: "post",
    path: "/api/v1/chat/conversations/:conversationId/messages",
    operationId: "postChatMessage",
    description:
      "Posts a message as the caller, with text, files, a link or any of them together, perhaps as a reply; a message needs at least one. Each file is the caller's own finished upload, attached once. The link must resolve as `available` for the caller: an unknown module, one with no link target, a switched-off module, no permission on it, or an item gone or private to someone else is refused. A direct message whose other member was removed is `conversation-closed`; a reply to a message deleted or not in this conversation is `not-found`. `validation-failed` carries the reason `message-empty`, `too-many-files`, `duplicate-file`, `file-not-usable`, `link-not-available` or one of a poll's, and nothing is posted. A poll is refused for its question (`poll-question`), how many options it has (`poll-options`), an option that doesn't fit its kind (`poll-option`), one given twice (`poll-option-twice`), or files, a link or a reply beside it (`poll-alone`).",
    module: CHAT_MODULE_KEY,
    access: "edit",
    request: {
      params: conversationParams,
      body: z
        .strictObject({
          text: messageTextOrEmptySchema.optional(),
          fileIds: z
            .array(chatFileIdSchema)
            .optional()
            .describe(
              `Up to ${String(MESSAGE_FILES_MAX)} distinct files, by the \`Upload-File-Id\` of the caller's finished uploads, in the order they show.`,
            ),
          replyToId: messageIdSchema
            .optional()
            .describe("The message it replies to, in the same conversation and not deleted."),
          link: storedLinkSchema
            .optional()
            .describe(
              "One link to another module's item, by the module's key and the item's id; it never changes once posted.",
            ),
          poll: newPollSchema
            .optional()
            .describe(
              "Makes the message a poll, its question the text: 1 to 120 characters with no mention. A poll has no files and no link, and isn't a reply.",
            ),
        })
        .describe("The new message."),
    },
    responses: { 201: chatMessageSchema.describe("The message posted.") },
  }),
  editMessage: defineRoute({
    method: "patch",
    path: "/api/v1/chat/messages/:messageId",
    operationId: "editChatMessage",
    description:
      "Changes a message's text, which marks it edited; only its author may, and nobody a poll, which is `forbidden`. Its files and its link never change. The text may be cleared only on a message with files or a link, otherwise `validation-failed` with the reason `message-empty`. A deleted message is `not-found`.",
    module: CHAT_MODULE_KEY,
    access: "edit",
    request: {
      params: messageParams,
      body: z.strictObject({ text: messageTextOrEmptySchema }).describe("The message's new text."),
    },
    responses: { 200: messageResponse },
  }),
  deleteMessage: defineRoute({
    method: "delete",
    path: "/api/v1/chat/messages/:messageId",
    operationId: "deleteChatMessage",
    description:
      "Deletes a message, which then shows as Message deleted and keeps none of its text: its author, or in General and family rooms also a Parent or an admin. Deleting it again changes nothing.",
    module: CHAT_MODULE_KEY,
    access: "edit",
    request: { params: messageParams },
    responses: { 204: noContent("The message is deleted.") },
  }),
  addReaction: defineRoute({
    method: "put",
    path: "/api/v1/chat/messages/:messageId/reactions/:emoji",
    operationId: "addChatReaction",
    description:
      "Gives the message the caller's reaction with the emoji; giving it again changes nothing. A deleted message is `not-found`; a closed direct message is `conversation-closed`.",
    module: CHAT_MODULE_KEY,
    access: "edit",
    request: { params: reactionParams },
    responses: { 204: noContent("The caller's reaction is on the message.") },
  }),
  removeReaction: defineRoute({
    method: "delete",
    path: "/api/v1/chat/messages/:messageId/reactions/:emoji",
    operationId: "removeChatReaction",
    description:
      "Takes the caller's reaction with the emoji off the message; one that isn't there changes nothing. A deleted message is `not-found`; a closed direct message is `conversation-closed`.",
    module: CHAT_MODULE_KEY,
    access: "edit",
    request: { params: reactionParams },
    responses: { 204: noContent("The caller's reaction is off the message.") },
  }),
  voteInPoll: defineRoute({
    method: "put",
    path: "/api/v1/chat/messages/:messageId/poll/vote",
    operationId: "voteInChatPoll",
    description:
      "Sets the caller's whole vote in the message's poll, in place of any they gave: the options they choose, or none to take it back. More than one in a poll of one choice, or an option of another poll, is `validation-failed`, with the reason `poll-one-choice` or `poll-option-unknown`. A closed poll is `poll-closed`, a closed direct message `conversation-closed`; a message deleted or with no poll is `not-found`.",
    module: CHAT_MODULE_KEY,
    access: "edit",
    request: { params: messageParams, body: pollVoteSchema },
    responses: { 204: noContent("The caller's vote is as given.") },
  }),
  closePoll: defineRoute({
    method: "post",
    path: "/api/v1/chat/messages/:messageId/poll/close",
    operationId: "closeChatPoll",
    description:
      "Closes the message's poll for good, so it takes no more votes: its author, or in General and family rooms also a Parent or an admin. Closing it again changes nothing. A message deleted or with no poll is `not-found`.",
    module: CHAT_MODULE_KEY,
    access: "edit",
    request: { params: messageParams },
    responses: { 204: noContent("The poll is closed.") },
  }),
  pinMessage: defineRoute({
    method: "put",
    path: "/api/v1/chat/messages/:messageId/pin",
    operationId: "pinChatMessage",
    description:
      "Pins the message for everyone in its conversation; one already pinned stays as it is. A deleted message is `not-found`; a closed direct message is `conversation-closed`.",
    module: CHAT_MODULE_KEY,
    access: "edit",
    request: { params: messageParams },
    responses: { 204: noContent("The message is pinned.") },
  }),
  unpinMessage: defineRoute({
    method: "delete",
    path: "/api/v1/chat/messages/:messageId/pin",
    operationId: "unpinChatMessage",
    description:
      "Unpins the message, whoever pinned it; one that isn't pinned stays as it is. A deleted message is `not-found`; a closed direct message is `conversation-closed`.",
    module: CHAT_MODULE_KEY,
    access: "edit",
    request: { params: messageParams },
    responses: { 204: noContent("The message isn't pinned.") },
  }),
  listPins: defineRoute({
    method: "get",
    path: "/api/v1/chat/conversations/:conversationId/pins",
    operationId: "listChatPins",
    description: "Lists a conversation's pinned messages, the latest pinned first.",
    module: CHAT_MODULE_KEY,
    access: "view",
    request: { params: conversationParams },
    responses: {
      200: z
        .strictObject({
          pins: z.array(chatPinSchema).describe("Every pinned message, the latest pinned first."),
        })
        .describe("The conversation's pinned messages."),
    },
  }),
  sendTyping: defineRoute({
    method: "post",
    path: "/api/v1/chat/conversations/:conversationId/typing",
    operationId: "sendChatTyping",
    description:
      "Tells the conversation's other members the caller is typing, as a live event that is never kept or replayed; a repeat within 2 seconds sends none. A closed direct message is `conversation-closed`.",
    module: CHAT_MODULE_KEY,
    access: "edit",
    request: { params: conversationParams },
    responses: { 204: noContent("The others are told.") },
  }),
  markRead: defineRoute({
    method: "put",
    path: "/api/v1/chat/conversations/:conversationId/read",
    operationId: "markChatConversationRead",
    description:
      "Moves the caller's read position to the message, a deleted one included; a message at or before it changes nothing, as a position only moves forward. A closed direct message may still be read. A message of another conversation is `not-found`. Marks the caller's chat notifications of what they read as read, even when the position stays.",
    module: CHAT_MODULE_KEY,
    access: "view",
    request: {
      params: conversationParams,
      body: z
        .strictObject({
          messageId: messageIdSchema.describe("The newest message the caller read."),
        })
        .describe("The message the caller read up to."),
    },
    responses: {
      200: z
        .strictObject({
          lastReadMessageId: messageIdSchema.describe(
            "The caller's read position now: the message given, or a later one they had read.",
          ),
          unreadCount: z
            .int()
            .min(0)
            .describe("How many messages the caller hasn't read in the conversation now."),
        })
        .describe("The caller's read position in the conversation."),
    },
  }),
  listReadPositions: defineRoute({
    method: "get",
    path: "/api/v1/chat/conversations/:conversationId/read-positions",
    operationId: "listChatReadPositions",
    description:
      "Lists the read positions of the conversation's members: every member not removed for General and family rooms, its members for a private room or direct message. A member who read nothing has none.",
    module: CHAT_MODULE_KEY,
    access: "view",
    request: { params: conversationParams },
    responses: {
      200: z
        .strictObject({
          readPositions: z
            .array(chatReadPositionSchema)
            .describe("One per member who read something, in no particular order."),
        })
        .describe("The conversation's read positions."),
    },
  }),
  unreadCount: defineRoute({
    method: "get",
    path: "/api/v1/chat/unread-count",
    operationId: "getChatUnreadCount",
    description:
      "Counts the messages the caller hasn't read, over every conversation they see, as the Chat navigation entry shows it.",
    module: CHAT_MODULE_KEY,
    access: "view",
    responses: {
      200: z
        .strictObject({
          count: z
            .int()
            .min(0)
            .describe("The caller's unread messages over every conversation they see."),
        })
        .describe("The caller's unread chat messages."),
    },
  }),
  downloadFile: defineRoute({
    method: "get",
    path: "/api/v1/chat/files/:fileId",
    operationId: "downloadChatFile",
    description: `Streams a file attached to a message, always as an attachment, so nothing a member sent opens as a page of the instance (docs/chat/decisions/0002-any-file-type.md). ${STORED_FILE_DOWNLOAD_DESCRIPTION} A file of a conversation the caller doesn't see (Parents and admins included), of a deleted message, or unknown is \`not-found\`.`,
    module: CHAT_MODULE_KEY,
    access: "view",
    request: {
      params: z.strictObject({ fileId: chatFileIdSchema }),
      headers: storedFileRequestHeaders,
    },
    ...storedFileResponses(
      "Always `attachment`, with the file's name as `filename` and RFC 5987 `filename*`.",
    ),
  }),
  downloadFileThumbnail: defineRoute({
    method: "get",
    path: "/api/v1/chat/files/:fileId/thumbnail",
    operationId: "downloadChatFileThumbnail",
    description: `Streams the WebP thumbnail the server made of an image or a video's poster frame, at most 400 px on its long side, inline (docs/chat/decisions/0004-image-copies-without-metadata.md). ${STORED_FILE_DOWNLOAD_DESCRIPTION} A file of a conversation the caller doesn't see (Parents and admins included), of a deleted message, unknown, or with no copies is \`not-found\`.`,
    module: CHAT_MODULE_KEY,
    access: "view",
    request: {
      params: z.strictObject({ fileId: chatFileIdSchema }),
      headers: storedFileRequestHeaders,
    },
    ...storedFileResponses("Always `inline`, as the copy is a WebP the server made."),
  }),
  downloadFileDisplay: defineRoute({
    method: "get",
    path: "/api/v1/chat/files/:fileId/display",
    operationId: "downloadChatFileDisplay",
    description: `Streams the WebP display copy the server made of an image or a video's poster frame, at most 1600 px on its long side, inline (docs/chat/decisions/0004-image-copies-without-metadata.md). ${STORED_FILE_DOWNLOAD_DESCRIPTION} A file of a conversation the caller doesn't see (Parents and admins included), of a deleted message, unknown, or with no copies is \`not-found\`.`,
    module: CHAT_MODULE_KEY,
    access: "view",
    request: {
      params: z.strictObject({ fileId: chatFileIdSchema }),
      headers: storedFileRequestHeaders,
    },
    ...storedFileResponses("Always `inline`, as the copy is a WebP the server made."),
  }),
  measureChatHistoryClearing: defineRoute({
    method: "get",
    path: "/api/v1/chat/history/clearing",
    operationId: "measureChatHistoryClearing",
    description:
      "Counts what clearing chat history would take now, from every conversation of the family, to show before clearing it. Admins only; anyone else is `forbidden`.",
    module: CHAT_MODULE_KEY,
    access: "view",
    request: {
      query: z.strictObject({ clearing: chatHistoryClearingSchema }).describe("What to clear."),
    },
    responses: { 200: chatHistoryClearingSizeSchema },
  }),
  clearChatHistory: defineRoute({
    method: "post",
    path: "/api/v1/chat/history/clearing",
    operationId: "clearChatHistory",
    description:
      "Clears chat history from every conversation of the family, private rooms and direct messages included, for good: the files leave the disk once no snapshot holds them. Admins only, with a recent sign-in; anyone else is `forbidden`.",
    module: CHAT_MODULE_KEY,
    access: "view",
    recentSignIn: true,
    request: {
      body: z.strictObject({ clearing: chatHistoryClearingSchema }).describe("What to clear."),
    },
    responses: { 200: chatHistoryClearingSizeSchema.describe("What it took.") },
  }),
} as const;
