import type { FoundItem, ModuleSearch, SearchContext } from "../../../platform/modules/index.ts";
import { conversationPath } from "../domain/conversation-path.ts";
import type { Members } from "../ports/members.ts";
import { actorOf } from "./actor.ts";
import type { AssistantMessages } from "./assistant-messages.ts";

/** Chat in the search across modules: messages of General and family rooms, newest first. */
export class ChatSearch implements ModuleSearch {
  readonly #messages: AssistantMessages;
  readonly #members: Pick<Members, "permissionOf">;

  constructor(messages: AssistantMessages, members: Pick<Members, "permissionOf">) {
    this.#messages = messages;
    this.#members = members;
  }

  find({ familyId, member, query, limit }: SearchContext): readonly FoundItem[] {
    const actor = actorOf({ familyId, ...member }, this.#members);
    return this.#messages.search(actor, query, limit).map(({ conversation, message }) => ({
      kind: "message",
      itemId: message.id,
      title: conversation.name,
      path: conversationPath(conversation.id),
      text: message.text,
      writer: { kind: "member", memberId: message.authorId },
    }));
  }
}
