import { useTranslation } from "react-i18next";
import { useMembers } from "../../api/members.ts";
import { memberName } from "../../shell/member-name.ts";

/**
 * Names a member by their id: marked removed once they left, or "someone no longer in the family".
 * Undefined until the members load, as a name not found before then isn't one who left.
 */
export function useMemberName(): ((memberId: string) => string) | undefined {
  const { t } = useTranslation("notes");
  const members = useMembers();
  if (!members.isSuccess) return undefined;
  return (memberId) => {
    const member = members.data.members.find((candidate) => candidate.id === memberId);
    return member === undefined ? t("note.unknownMember") : memberName(member, t);
  };
}
