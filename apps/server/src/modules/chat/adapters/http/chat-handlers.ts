import {
  chatRoutes,
  problemTypes,
  type ChatConversation,
  type ChatMessage,
} from "@nothomealone/contracts";
import { HttpProblem } from "../../../../platform/http/problems.ts";
import type { RequestContext } from "../../../../platform/http/request-context.ts";
import { moduleRoute, type ModuleRoute } from "../../../../platform/modules/index.ts";
import { actorOf, type Actor } from "../../application/actor.ts";
import type { AddMembers } from "../../application/add-members.ts";
import type { CreatePrivateRoom } from "../../application/create-private-room.ts";
import type { CreateRoom } from "../../application/create-room.ts";
import type { DeleteConversation } from "../../application/delete-conversation.ts";
import type { DeleteMessage } from "../../application/delete-message.ts";
import type { EditMessage } from "../../application/edit-message.ts";
import type { GetConversation } from "../../application/get-conversation.ts";
import type { LeaveConversation } from "../../application/leave-conversation.ts";
import type { ListConversations } from "../../application/list-conversations.ts";
import type { ListMessages } from "../../application/list-messages.ts";
import type { OpenDirectMessage } from "../../application/open-direct-message.ts";
import type { PostMessage } from "../../application/post-message.ts";
import type { RenameConversation } from "../../application/rename-conversation.ts";
import { ruled, type SeenConversation } from "../../application/seen-conversation.ts";
import type { SeenMessage } from "../../application/seen-message.ts";
import { conversationCan, messageCan } from "../../domain/conversation-rules.ts";
import type { Message } from "../../domain/message.ts";
import type { Members } from "../../ports/members.ts";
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
  readonly postMessage: PostMessage;
  readonly editMessage: EditMessage;
  readonly deleteMessage: DeleteMessage;
}

/**
 * The module's routes, each answered by its application service; every answer carries the caller's
 * `can` flags, worked out from the same rules the services enforce.
 */
export function chatRouteHandlers(services: ChatServices, members: Members): ModuleRoute[] {
  const actor = (context: RequestContext): Actor => actorOf(callerOf(context), members);
  return [
    ...conversationRoutes(services, actor),
    ...membershipRoutes(services, actor),
    ...messageRoutes(services, actor),
  ];
}

type ActorOf = (context: RequestContext) => Actor;

function conversationRoutes(services: ChatServices, actor: ActorOf): ModuleRoute[] {
  return [
    moduleRoute(chatRoutes.listConversations, async (_input, context) =>
      answeringProblems(() => {
        const caller = actor(context);
        return {
          status: 200,
          body: {
            conversations: services.listConversations
              .execute(caller)
              .map((seen) => conversationBody(caller, seen)),
          },
        };
      }),
    ),
    moduleRoute(chatRoutes.getConversation, async ({ params }, context) =>
      answeringProblems(() => {
        const caller = actor(context);
        return {
          status: 200,
          body: conversationBody(
            caller,
            services.getConversation.execute(caller, params.conversationId),
          ),
        };
      }),
    ),
    moduleRoute(chatRoutes.createRoom, async ({ body }, context) =>
      answeringProblems(() => {
        const caller = actor(context);
        return {
          status: 201,
          body: conversationBody(caller, services.createRoom.execute(caller, body.name)),
        };
      }),
    ),
    moduleRoute(chatRoutes.createPrivateRoom, async ({ body }, context) =>
      answeringProblems(() => {
        const caller = actor(context);
        return {
          status: 201,
          body: conversationBody(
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
        return { status: made ? 201 : 200, body: conversationBody(caller, seen) };
      }),
    ),
    moduleRoute(chatRoutes.renameConversation, async ({ params, body }, context) =>
      answeringProblems(() => {
        const caller = actor(context);
        return {
          status: 200,
          body: conversationBody(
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

function membershipRoutes(services: ChatServices, actor: ActorOf): ModuleRoute[] {
  return [
    moduleRoute(chatRoutes.addMembers, async ({ params, body }, context) =>
      answeringProblems(() => {
        const caller = actor(context);
        return {
          status: 200,
          body: conversationBody(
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

function messageRoutes(services: ChatServices, actor: ActorOf): ModuleRoute[] {
  return [
    moduleRoute(chatRoutes.listMessages, async ({ params, query }, context) =>
      answeringProblems(() => {
        const caller = actor(context);
        const page = services.listMessages.execute(caller, params.conversationId, query.cursor);
        return {
          status: 200,
          body: {
            messages: page.messages.map((message) => messageBody(caller, page.seen, message)),
            nextCursor: page.nextCursor,
          },
        };
      }),
    ),
    moduleRoute(chatRoutes.postMessage, async ({ params, body }, context) =>
      answeringProblems(() => {
        const caller = actor(context);
        return {
          status: 201,
          body: seenMessageBody(
            caller,
            services.postMessage.execute(caller, params.conversationId, body.text),
          ),
        };
      }),
    ),
    moduleRoute(chatRoutes.editMessage, async ({ params, body }, context) =>
      answeringProblems(() => {
        const caller = actor(context);
        return {
          status: 200,
          body: seenMessageBody(
            caller,
            services.editMessage.execute(caller, params.messageId, body.text),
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

function callerOf(context: RequestContext): Omit<Actor, "permission"> {
  if (context.caller === null) throw new HttpProblem(401, problemTypes.signInRequired);
  const { familyId, memberId, role, isAdmin } = context.caller;
  return { familyId, memberId, role, isAdmin };
}

function conversationBody(actor: Actor, seen: SeenConversation): ChatConversation {
  const { conversation, closed } = seen;
  return {
    id: conversation.id,
    kind: conversation.kind,
    name: conversation.name,
    createdBy: conversation.createdBy,
    createdAt: conversation.createdAt.toISOString(),
    lastMessageAt: conversation.lastMessageAt?.toISOString() ?? null,
    memberIds: [...conversation.memberIds],
    closed,
    can: conversationCan(actor, ruled(seen)),
  };
}

function messageBody(actor: Actor, seen: SeenConversation, message: Message): ChatMessage {
  return {
    id: message.id,
    conversationId: message.conversationId,
    authorId: message.authorId,
    text: message.text,
    createdAt: message.createdAt.toISOString(),
    editedAt: message.editedAt?.toISOString() ?? null,
    deletedAt: message.deletedAt?.toISOString() ?? null,
    can: messageCan(actor, ruled(seen), message),
  };
}

function seenMessageBody(actor: Actor, { seen, message }: SeenMessage): ChatMessage {
  return messageBody(actor, seen, message);
}
