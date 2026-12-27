import { CHAT_MODULE_KEY, chatEvents, chatRoutes, SEARCH_PAGE_SIZE } from "@nothomealone/contracts";
import {
  type ModuleDefinition,
  type ModuleNotificationType,
  type ModulePlatform,
} from "../../platform/modules/index.ts";
import { chatAssistantActions } from "./adapters/assistant/chat-actions.ts";
import { PlatformChatAudit } from "./adapters/audit/platform-chat-audit.ts";
import { chatRouteHandlers } from "./adapters/http/chat-handlers.ts";
import { PlatformLinkedItems } from "./adapters/links/platform-linked-items.ts";
import { LiveChatChanges } from "./adapters/live-updates/live-chat-changes.ts";
import {
  MENTION,
  PlatformChatNotifications,
  POLL_CLOSED,
  PRIVATE_MESSAGE,
  ROOM_MESSAGE,
} from "./adapters/notifications/platform-chat-notifications.ts";
import { deleteChatData, SqliteChatRepository } from "./adapters/sqlite/sqlite-chat-repository.ts";
import { SqliteTransactionRunner } from "./adapters/sqlite/sqlite-transaction-runner.ts";
import {
  CollectedFileRemoval,
  PlatformFileProcessing,
  PlatformFileRemoval,
  PlatformUploadClaims,
} from "./adapters/storage/platform-chat-files.ts";
import { PlatformConversationNames } from "./adapters/translations/platform-conversation-names.ts";
import { AddMembers } from "./application/add-members.ts";
import { AssistantMessages } from "./application/assistant-messages.ts";
import { ChatSearch } from "./application/chat-search.ts";
import { ClearChatHistory } from "./application/clear-chat-history.ts";
import { ClosePoll } from "./application/close-poll.ts";
import { ConversationDeletion } from "./application/conversation-deletion.ts";
import { ConversationReadings } from "./application/conversation-reading.ts";
import { CountUnread } from "./application/count-unread.ts";
import { CreatePrivateRoom } from "./application/create-private-room.ts";
import { CreateRoom } from "./application/create-room.ts";
import { DeleteConversation } from "./application/delete-conversation.ts";
import { DeleteMessage } from "./application/delete-message.ts";
import { EditMessage } from "./application/edit-message.ts";
import { GetConversation } from "./application/get-conversation.ts";
import { LeaveConversation } from "./application/leave-conversation.ts";
import { ListConversations } from "./application/list-conversations.ts";
import { ListFiles } from "./application/list-files.ts";
import { ListMessages } from "./application/list-messages.ts";
import { ListPins } from "./application/list-pins.ts";
import { ListReadPositions } from "./application/list-read-positions.ts";
import { MarkRead } from "./application/mark-read.ts";
import { MessageDeletion } from "./application/message-deletion.ts";
import { NotifiedItems } from "./application/notified-items.ts";
import { OpenDirectMessage } from "./application/open-direct-message.ts";
import { PinMessage } from "./application/pin-message.ts";
import { PostMessage } from "./application/post-message.ts";
import { PostToGeneral } from "./application/post-to-general.ts";
import { PrepareFiles } from "./application/prepare-files.ts";
import { ReactToMessage } from "./application/react-to-message.ts";
import { ReadChatFile } from "./application/read-chat-file.ts";
import { RemoveMemberFromChat } from "./application/remove-member.ts";
import { RenameConversation } from "./application/rename-conversation.ts";
import { SearchMessages } from "./application/search-messages.ts";
import { SendTyping } from "./application/typing.ts";
import { VoteInPoll } from "./application/vote-in-poll.ts";
import type { Members } from "./ports/members.ts";

/**
 * The composition root of chat: General, family rooms, private rooms and direct messages, with
 * plain-text messages with files and a link to another module's item its authors may edit and
 * delete, replies, polls, mentions, reactions, pins, the typing line, read positions and
 * notifications, and an admin's clearing of chat history (docs/chat/spec.md). Building it touches
 * no table: General is made on first use.
 */
export function createChatModule(platform: ModulePlatform): ModuleDefinition {
  const chats = new SqliteChatRepository(platform.database.db);
  const transactions = new SqliteTransactionRunner(platform.database.sqlite);
  const changes = new LiveChatChanges(platform.liveEvents);
  const notifications = new PlatformChatNotifications(platform.notifications);
  const members: Members = {
    find: (memberId) => platform.members.find(memberId),
    list: () => platform.members.list(),
    permissionOf: (member) => platform.members.permissionFor(member, CHAT_MODULE_KEY),
  };
  const readings = new ConversationReadings({ chats, members });
  const linkedItems = new PlatformLinkedItems(platform.links);
  // The chats' rows and the storage port's share the connection, so a post's claim and a
  // deletion's file rows run in the change's own transaction.
  const fileRemoval = new PlatformFileRemoval(platform.files, platform.database.db);
  const filePreparer = new PrepareFiles({
    uploads: new PlatformUploadClaims(platform.uploads, platform.database.db),
    processing: new PlatformFileProcessing(platform.media, platform.files),
    removal: fileRemoval,
    transactions,
  });
  const conversationDeletion = new ConversationDeletion({
    chats,
    changes,
    notifications,
    files: fileRemoval,
  });
  const messageDeletion = new MessageDeletion({
    chats,
    members,
    changes,
    notifications,
    readings,
    files: fileRemoval,
  });
  const notifiedItems = new NotifiedItems(chats);
  const reading = { chats, members };
  const writing = { ...reading, transactions, changes, clock: platform.clock };
  const postMessage = new PostMessage({
    ...writing,
    notifications,
    readings,
    files: filePreparer,
    linkedItems,
  });
  const assistantMessages = new AssistantMessages({
    ...reading,
    names: new PlatformConversationNames(platform.members),
  });
  const postToGeneral = new PostToGeneral({ ...writing, postMessage });
  const messageNotificationType = (name: string, keyName: string): ModuleNotificationType => ({
    name,
    titleKey: `notifications.${keyName}.title`,
    bodyKey: `notifications.${keyName}.body`,
    settingsLabelKey: `notifications.${keyName}.settingsLabel`,
    audience: "members",
    offersEmail: false,
    itemVisibleTo: (conversationId, member) =>
      notifiedItems.conversationVisibleTo(conversationId, member.memberId),
  });
  /** The type with a message as its item, in place of a conversation. */
  const ofMessage = (type: ModuleNotificationType): ModuleNotificationType => ({
    ...type,
    itemVisibleTo: (messageId, member) =>
      notifiedItems.messageVisibleTo(messageId, member.memberId),
  });

  return {
    key: CHAT_MODULE_KEY,
    nameKey: "name",
    // docs/chat/spec.md, Who may do what: a Parent and a Child both start with edit.
    roleDefaults: { parent: "edit", child: "edit" },
    routes: chatRouteHandlers(
      {
        listConversations: new ListConversations(writing),
        getConversation: new GetConversation(reading),
        createRoom: new CreateRoom(writing),
        createPrivateRoom: new CreatePrivateRoom(writing),
        openDirectMessage: new OpenDirectMessage(writing),
        renameConversation: new RenameConversation(writing),
        deleteConversation: new DeleteConversation({ ...writing, conversationDeletion }),
        addMembers: new AddMembers(writing),
        leaveConversation: new LeaveConversation({
          ...writing,
          notifications,
          conversationDeletion,
        }),
        listMessages: new ListMessages(reading),
        searchMessages: new SearchMessages(reading, SEARCH_PAGE_SIZE),
        listFiles: new ListFiles(reading, SEARCH_PAGE_SIZE),
        postMessage,
        editMessage: new EditMessage(writing),
        deleteMessage: new DeleteMessage({ ...writing, messageDeletion }),
        reactToMessage: new ReactToMessage(writing),
        voteInPoll: new VoteInPoll(writing),
        closePoll: new ClosePoll({ ...writing, notifications }),
        pinMessage: new PinMessage(writing),
        listPins: new ListPins(reading),
        sendTyping: new SendTyping({ ...reading, changes, clock: platform.clock }),
        markRead: new MarkRead({ ...writing, notifications, readings }),
        listReadPositions: new ListReadPositions(reading),
        countUnread: new CountUnread({ chats, readings }),
        readChatFile: new ReadChatFile(reading),
        clearChatHistory: new ClearChatHistory({
          ...writing,
          messageDeletion,
          conversationDeletion,
          files: fileRemoval,
          audit: new PlatformChatAudit(platform.audit),
        }),
      },
      members,
      readings,
      linkedItems,
      platform.files,
    ),
    eventTypes: chatEvents,
    // Other modules' posts to the family, such as Location's check-ins, go to General, as their
    // author, who needs edit as for a post of their own.
    familyPost: {
      needs: "edit",
      post: ({ familyId, author, postedByModule, text, link }) =>
        postToGeneral.execute(
          { familyId, ...author },
          { text, link: link ?? null, postedByModule },
        ),
    },
    // In the app and by web push only, never by email (docs/chat/decisions/0006-no-email.md); a
    // message notification is one a conversation, a mention and a closed poll one a message.
    notificationTypes: [
      messageNotificationType(ROOM_MESSAGE, "roomMessage"),
      messageNotificationType(PRIVATE_MESSAGE, "privateMessage"),
      ofMessage(messageNotificationType(MENTION, "mention")),
      ofMessage(messageNotificationType(POLL_CLOSED, "pollClosed")),
    ],
    // The conversations with unread messages (docs/chat/spec.md#today-card).
    todayCards: [{ key: "unread", reads: [chatRoutes.listConversations] }],
    search: new ChatSearch(assistantMessages, members),
    assistant: chatAssistantActions({ messages: assistantMessages, members }),
    // A removed member leaves every private room, and one left with nobody goes with its messages;
    // their direct messages keep them, closed, and their messages stay under their name
    // (docs/modules/decisions/0012-removed-member-handler.md), as do their reactions, pins, votes
    // and the mentions of them, and their messages' files. Those rows keep pointing at the member,
    // so removal must keep the member's row (marked removed) rather than delete it. Their read
    // positions go; the platform deletes their notifications.
    memberRemoved: ({ tx, familyId, memberId }) => {
      const inRemoval = new SqliteChatRepository(tx);
      // The files of the rooms deleted as left empty; the platform deletes them in its transaction.
      const removedFiles = new CollectedFileRemoval();
      const afterCommit = new RemoveMemberFromChat({
        chats: inRemoval,
        changes,
        conversationDeletion: new ConversationDeletion({
          chats: inRemoval,
          changes,
          notifications,
          files: removedFiles,
        }),
      }).execute(familyId, memberId, platform.clock.now());
      return { filesToRemove: removedFiles.fileIds, afterCommit };
    },
    deleteData: ({ tx, familyId }) => ({ filesToRemove: deleteChatData(tx, familyId) }),
    // Chat's files and their copies download only through its own routes, to the conversation's
    // members.
    files: {
      owns: ({ tx, familyId }, fileId) => new SqliteChatRepository(tx).holdsFile(familyId, fileId),
      storageUse: ({ tx, familyId }) => new SqliteChatRepository(tx).storageUse(familyId),
    },
  };
}
