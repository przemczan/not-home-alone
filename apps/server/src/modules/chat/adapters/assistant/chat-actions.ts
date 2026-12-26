import type {
  AssistantContext,
  ModuleAssistantActions,
} from "../../../../platform/modules/index.ts";
import { actorOf, type Actor } from "../../application/actor.ts";
import type { AssistantMessages, MessageInContext } from "../../application/assistant-messages.ts";
import type { ShownMessage } from "../../application/shown-message.ts";
import { conversationPath } from "../../domain/conversation-path.ts";
import { MessageNotFound } from "../../domain/errors.ts";
import type { Members } from "../../ports/members.ts";

export interface ChatAssistantServices {
  readonly messages: AssistantMessages;
  readonly members: Pick<Members, "permissionOf">;
}

/** What assistants may do with chat: read alone (docs/integrations/assistants.md#actions). */
export function chatAssistantActions(services: ChatAssistantServices): ModuleAssistantActions {
  return {
    actions: [],
    readers: {
      message: (context, messageId) => {
        const actor = actorOf({ familyId: context.familyId, ...context.member }, services.members);
        const found = reachedMessage(services.messages, actor, messageId);
        if (found === undefined) return undefined;
        const { conversation, messages } = found;
        const { id, name, createdBy } = conversation;
        return {
          fields: {
            conversation: {
              name,
              ...(createdBy === null
                ? {}
                : context.writtenBy({ kind: "member", memberId: createdBy })),
            },
            link: context.link(conversationPath(id)),
          },
          items: messages.map((message) => ({
            ...messageOf(context, message),
            ...(message.id === messageId ? { askedFor: true } : {}),
          })),
        };
      },
    },
  };
}

function reachedMessage(
  messages: AssistantMessages,
  actor: Actor,
  messageId: string,
): MessageInContext | undefined {
  try {
    return messages.read(actor, messageId);
  } catch (error) {
    if (error instanceof MessageNotFound) return undefined;
    throw error;
  }
}

function messageOf(context: AssistantContext, message: ShownMessage): Record<string, unknown> {
  const { id, authorId, createdAt, text, files, poll, link } = message;
  return {
    id,
    author: authorId,
    sentAt: createdAt.toISOString(),
    text,
    ...(files.length === 0 ? {} : { files: files.map(({ name }) => name) }),
    // The poll's question is the message's text.
    ...(poll === null ? {} : { poll: poll.closed === null ? "open" : "closed" }),
    // Which item stays out: its module may not be ticked.
    ...(link === null ? {} : { linksToAnItem: true }),
    ...context.writtenBy({ kind: "member", memberId: authorId }),
  };
}
