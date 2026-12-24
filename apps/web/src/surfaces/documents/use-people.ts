import {
  shownMemberColour,
  type DocumentSummary,
  type FamilyDocument,
} from "@nothomealone/contracts";
import type { AvatarStackMember } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { useDocumentMembers } from "../../api/documents.ts";
import { useMembers } from "../../api/members.ts";
import { useSession } from "../../api/session.ts";
import { memberName } from "../../shell/member-name.ts";

/** A member as Documents shows them, ready for an `AvatarStack`. */
export interface Person extends AvatarStackMember {
  /** The signed-in member, whom the screens call "You". */
  readonly isYou: boolean;
  /** Removed from the family since, their name marked so. */
  readonly removed: boolean;
  /** Has view or edit on Documents now; true until the server has said who does. */
  readonly hasAccess: boolean;
}

/** The members, as Documents names them, and who of them sees a document. */
export interface People {
  readonly person: (memberId: string) => Person;
  /** Everyone with view or edit on Documents, by display name. */
  readonly everyone: readonly Person[];
  /** True once the server has said who has view or edit on Documents. */
  readonly accessKnown: boolean;
  /** Who sees the document now, its owner first; one without access doesn't. */
  readonly seers: (
    document: Pick<DocumentSummary, "ownerId" | "sharing" | "chosenMemberIds">,
  ) => readonly Person[];
}

/** Undefined until the members load, as a name not found before then isn't one who left. */
export function usePeople(): People | undefined {
  const { t } = useTranslation("documents");
  const session = useSession();
  const members = useMembers().data?.members;
  const withAccess = useDocumentMembers().data?.members;
  // Its data, not its success: a failed refetch would close a dialog and drop what was picked.
  if (members === undefined) return undefined;
  const ownId = session.data?.signedIn === true ? session.data.member.id : undefined;

  const person = (memberId: string): Person => {
    const member = members.find((candidate) => candidate.id === memberId);
    return {
      id: memberId,
      name: member === undefined ? t("sees.unknownMember") : memberName(member, t),
      ...(member === undefined ? {} : { color: shownMemberColour(member) }),
      ...(member === undefined || member.avatarUrl === null ? {} : { src: member.avatarUrl }),
      isYou: memberId === ownId,
      removed: member === undefined || member.state === "removed",
      hasAccess: withAccess?.some((candidate) => candidate.memberId === memberId) ?? true,
    };
  };
  const everyone = (withAccess ?? []).map((candidate) => person(candidate.memberId));

  return {
    person,
    everyone,
    accessKnown: withAccess !== undefined,
    seers: ({ ownerId, sharing, chosenMemberIds }) => {
      const owner = person(ownerId);
      const others =
        sharing === "family"
          ? everyone.filter((candidate) => candidate.id !== ownerId)
          : chosenMemberIds.map(person).filter((candidate) => candidate.hasAccess);
      return owner.removed || !owner.hasAccess ? others : [owner, ...others];
    },
  };
}

/**
 * The name of the other member who last saved or renewed a document, for a form that finds it
 * changed; undefined when it was the signed-in member, on another device, or isn't known.
 */
export function useOtherEditor({ updatedBy }: Pick<FamilyDocument, "updatedBy">) {
  const people = usePeople();
  if (updatedBy === null) return undefined;
  const editor = people?.person(updatedBy);
  return editor === undefined || editor.isYou ? undefined : editor.name;
}
