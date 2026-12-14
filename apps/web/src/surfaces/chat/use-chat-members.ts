import type { ChatConversation, Member } from "@nothomealone/contracts";
import { useTranslation } from "react-i18next";
import { useMembers } from "../../api/members.ts";
import { useSession } from "../../api/session.ts";
import { memberName } from "../../shell/member-name.ts";

export interface ChatMembers {
  /** Whether the members and the session are loaded: a member not found before then isn't one who left. */
  readonly ready: boolean;
  /** The member signed in. */
  readonly viewerId: string | undefined;
  readonly memberOf: (memberId: string) => Member | undefined;
  /** Their name, marked removed once they left, or "someone no longer in the family". */
  readonly nameOf: (memberId: string) => string;
  /** The members the viewer may add to a conversation or write to: every active one but them. */
  readonly others: readonly Member[];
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
  const nameOf = (memberId: string) => {
    const member = memberOf(memberId);
    return member === undefined ? t("unknownMember") : memberName(member, t);
  };
  return {
    ready: members.isSuccess && viewerId !== undefined,
    viewerId,
    memberOf,
    nameOf,
    others: all.filter((member) => member.state === "active" && member.id !== viewerId),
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
