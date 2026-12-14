import type { Member } from "@nothomealone/contracts";
import { useTranslation } from "react-i18next";
import { useMembers } from "../../api/members.ts";
import { memberName } from "../../shell/member-name.ts";

export interface MemberLookup {
  /** Whether the members are loaded: a member not found before then isn't one who left. */
  readonly ready: boolean;
  readonly memberOf: (memberId: string) => Member | undefined;
  /** Their name, marked removed once they left, or "someone no longer in the family". */
  readonly nameOf: (memberId: string) => string;
}

/** Finds the members who added and bought the items. */
export function useMemberLookup(): MemberLookup {
  const { t } = useTranslation("shopping-list");
  const members = useMembers();
  const memberOf = (memberId: string) =>
    members.data?.members.find((candidate) => candidate.id === memberId);
  return {
    ready: members.isSuccess,
    memberOf,
    nameOf: (memberId) => {
      const member = memberOf(memberId);
      return member === undefined ? t("list.unknownMember") : memberName(member, t);
    },
  };
}
