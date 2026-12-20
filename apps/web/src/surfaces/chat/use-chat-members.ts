import { shownMemberColour, type ChatConversation, type Member } from "@nothomealone/contracts";
import type { MentionCandidate } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { useMembers } from "../../api/members.ts";
import { useSession } from "../../api/session.ts";
import { memberName } from "../../shell/member-name.ts";

export interface ChatMembers {
  /** Whether the members and the session are loaded: a member not found before then isn't one who left. */
  readonly ready: boolean;
  /** The member signed in. */
  readonly viewerId: string | undefined;
  /** Every member, removed ones included; undefined until they load. */
  readonly members: readonly Member[] | undefined;
  readonly memberOf: (memberId: string) => Member | undefined;
  /** Their name, marked removed once they left, or "someone no longer in the family". */
  readonly nameOf: (memberId: string) => string;
  /** A mention's name: theirs, marked removed once they left; undefined for one nobody knows. */
  readonly mentionName: (memberId: string) => string | undefined;
  /** The members the viewer may add to a conversation or write to: every active one but them. */
  readonly others: readonly Member[];
  /**
   * Whom the viewer may mention in a conversation, by display name with their avatar: those who
   * see it, active and not the viewer. Everyone in General and a family room; a private room's or
   * a direct message's own members.
   */
  readonly mentionCandidates: (conversation: ChatConversation) => MentionCandidate[];
  /**
   * What a conversation is called: General's name, a room's own, and a direct message by the
   * other member's name, marked removed once they left.
   */
  readonly conversationName: (conversation: ChatConversation) => string;
}

/** Finds the members who wrote the messages and who are in the conversations. */
export function useChatMembers(): ChatMembers {
  const { t } = useTranslation("chat");
  const members = useMembers();
  const session = useSession();
  const viewerId = session.data?.signedIn === true ? session.data.member.id : undefined;
  const all = members.data?.members ?? [];
  const memberOf = (memberId: string) => all.find((candidate) => candidate.id === memberId);
  const others = all.filter((member) => member.state === "active" && member.id !== viewerId);
  const mentionName = (memberId: string) => {
    const member = memberOf(memberId);
    return member === undefined ? undefined : memberName(member, t);
  };
  const nameOf = (memberId: string) => mentionName(memberId) ?? t("unknownMember");
  return {
    ready: members.isSuccess && viewerId !== undefined,
    viewerId,
    members: members.data?.members,
    memberOf,
    nameOf,
    mentionName,
    others,
    mentionCandidates: (conversation) =>
      others
        .filter(
          (member) =>
            conversation.kind === "general" ||
            conversation.kind === "family-room" ||
            conversation.memberIds.includes(member.id),
        )
        .map((member) => ({
          memberId: member.id,
          name: member.displayName,
          color: shownMemberColour(member),
          ...(member.avatarUrl === null ? {} : { avatarUrl: member.avatarUrl }),
        })),
    conversationName: (conversation) => {
      switch (conversation.kind) {
        case "general":
          return t("general");
        case "direct": {
          const otherId = conversation.memberIds.find((memberId) => memberId !== viewerId);
          // Named once the members load, so a name not found isn't taken for one who left.
          if (!members.isSuccess) return "";
          return otherId === undefined ? t("unknownMember") : nameOf(otherId);
        }
        default:
          return conversation.name ?? "";
      }
    },
  };
}
