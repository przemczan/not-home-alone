import { isFamilyWide, type Conversation, type IsActiveMember } from "./conversation.ts";

/** A mention token as the contracts' parser reads it: `<@memberId>`, the id a uuid. */
export const MENTION_TOKEN =
  /<@([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})>/g;

/**
 * The members a message mentions who are told of it, of the ids its text's tokens name (as the
 * contracts' parser reads them, each once, in the order first mentioned): active, not its author,
 * and in the conversation's audience (anyone for General and a family room, its members for a
 * private room or direct message). Any other token stays in the text as it is, never an error
 * (docs/design-system/decisions/0014-comments-and-mentions.md).
 */
export function mentionIdsOf(
  mentionedIds: readonly string[],
  {
    authorId,
    conversation,
    isActiveMember,
  }: {
    readonly authorId: string;
    readonly conversation: Pick<Conversation, "kind" | "memberIds">;
    readonly isActiveMember: IsActiveMember;
  },
): string[] {
  return mentionedIds.filter(
    (memberId) =>
      memberId !== authorId &&
      isActiveMember(memberId) &&
      (isFamilyWide(conversation) || conversation.memberIds.includes(memberId)),
  );
}

/** The text with each mention as the member's name; one of a member not found stays as its token. */
export function withMentionedNames(
  text: string,
  nameOf: (memberId: string) => string | undefined,
): string {
  return text.replaceAll(MENTION_TOKEN, (token, memberId: string) => {
    const name = nameOf(memberId.toLowerCase());
    return name === undefined ? token : `@${name}`;
  });
}
