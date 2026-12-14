import { CHAT_MODULE_KEY, chatEvents } from "@nothomealone/contracts";
import {
  noFilesToRemove,
  type ModuleDefinition,
  type ModuleNotificationType,
  type ModulePlatform,
} from "../../platform/modules/index.ts";
import { chatRouteHandlers } from "./adapters/http/chat-handlers.ts";
import { LiveChatChanges } from "./adapters/live-updates/live-chat-changes.ts";
import {
  MENTION,
  PlatformChatNotifications,
  PRIVATE_MESSAGE,
  ROOM_MESSAGE,
} from "./adapters/notifications/platform-chat-notifications.ts";
import { deleteChatData, SqliteChatRepository } from "./adapters/sqlite/sqlite-chat-repository.ts";
import { SqliteTransactionRunner } from "./adapters/sqlite/sqlite-transaction-runner.ts";
import { AddMembers } from "./application/add-members.ts";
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
import { ListMessages } from "./application/list-messages.ts";
import { ListPins } from "./application/list-pins.ts";
import { ListReadPositions } from "./application/list-read-positions.ts";
import { MarkRead } from "./application/mark-read.ts";
import { MessageDeletion } from "./application/message-deletion.ts";
import { NotifiedItems } from "./application/notified-items.ts";
import { OpenDirectMessage } from "./application/open-direct-message.ts";
import { PinMessage } from "./application/pin-message.ts";
import { PostMessage } from "./application/post-message.ts";
import { ReactToMessage } from "./application/react-to-message.ts";
import { RemoveMemberFromChat } from "./application/remove-member.ts";
import { RenameConversation } from "./application/rename-conversation.ts";
import { SendTyping } from "./application/typing.ts";
import type { Members } from "./ports/members.ts";

/**
 * The composition root of chat: General, family rooms, private rooms and direct messages, with
 * plain-text messages its authors may edit and delete, replies, mentions, reactions, pins, the
 * typing line, read positions and notifications (docs/chat/spec.md). Building it touches no table:
 * General is made on first use.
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
  const conversationDeletion = new ConversationDeletion({ chats, changes, notifications });
  const messageDeletion = new MessageDeletion({
    chats,
    members,
    changes,
    notifications,
    readings,
  });
  const notifiedItems = new NotifiedItems(chats);
  const reading = { chats, members };
  const writing = { ...reading, transactions, changes, clock: platform.clock };
  const messageNotificationType = (name: string, keyName: string): ModuleNotificationType => ({
    name,
    titleKey: `notifications.${keyName}.title`,
    bodyKey: `notifications.${keyName}.body`,
    settingsLabelKey: `notifications.${keyName}.settingsLabel`,
    audience: "members",
    itemVisibleTo: (conversationId, member) =>
      notifiedItems.conversationVisibleTo(conversationId, member.memberId),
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
        postMessage: new PostMessage({ ...writing, notifications, readings }),
        editMessage: new EditMessage(writing),
        deleteMessage: new DeleteMessage({ ...writing, messageDeletion }),
        reactToMessage: new ReactToMessage(writing),
        pinMessage: new PinMessage(writing),
        listPins: new ListPins(reading),
        sendTyping: new SendTyping({ ...reading, changes, clock: platform.clock }),
        markRead: new MarkRead({ ...writing, notifications, readings }),
        listReadPositions: new ListReadPositions(reading),
        countUnread: new CountUnread({ chats, readings }),
      },
      members,
      readings,
    ),
    eventTypes: chatEvents,
    // In the app and by web push only, never by email (docs/chat/decisions/0006-no-email.md); a
    // message notification is one a conversation, a mention one a message.
    notificationTypes: [
      messageNotificationType(ROOM_MESSAGE, "roomMessage"),
      messageNotificationType(PRIVATE_MESSAGE, "privateMessage"),
      {
        ...messageNotificationType(MENTION, "mention"),
        itemVisibleTo: (messageId, member) =>
          notifiedItems.mentionVisibleTo(messageId, member.memberId),
      },
    ],
    // A removed member leaves every private room, and one left with nobody goes with its messages;
    // their direct messages keep them, closed, and their messages stay under their name
    // (docs/modules/decisions/0012-removed-member-handler.md), as do their reactions, pins and the
    // mentions of them. Those rows keep pointing at the member, so removal must keep the member's
    // row (marked removed) rather than delete it. Their read positions go; the platform deletes
    // their notifications.
    memberRemoved: ({ tx, familyId, memberId }) => {
      const inRemoval = new SqliteChatRepository(tx);
      const afterCommit = new RemoveMemberFromChat({
        chats: inRemoval,
        changes,
        conversationDeletion: new ConversationDeletion({
          chats: inRemoval,
          changes,
          notifications,
        }),
      }).execute(familyId, memberId, platform.clock.now());
      return { ...noFilesToRemove, afterCommit };
    },
    deleteData: ({ tx, familyId }) => {
      deleteChatData(tx, familyId);
      return noFilesToRemove;
    },
  };
}
