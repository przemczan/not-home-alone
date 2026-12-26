import type { AssistantSignInRefusal, SignedInMember } from "@nothomealone/contracts";
import { useTranslation } from "react-i18next";
import { useMembers } from "../../api/members.ts";
import { memberName } from "../member-name.ts";

/** Why a member can't connect an assistant, and what they can do about it. */
export interface AssistantRefusalWords {
  readonly title: string;
  readonly body: string;
  /** Whether the member can change it themselves, under Settings › Integrations. */
  readonly canChange: boolean;
}

/** Words a refusal for the member reading it, naming the admins to ask. */
export function useAssistantRefusalWords(
  member: SignedInMember,
): (refusal: AssistantSignInRefusal) => AssistantRefusalWords {
  const { t, i18n } = useTranslation("accounts");
  const members = useMembers();
  const admins = (members.data?.members ?? [])
    .filter(({ isAdmin }) => isAdmin)
    .map((admin) => memberName(admin, t));
  const names =
    admins.length === 0
      ? t("assistants.anAdmin")
      : new Intl.ListFormat(i18n.language, { type: "disjunction" }).format(admins);

  return (refusal) => {
    if (refusal === "child") {
      return { title: t("assistants.child"), body: t("assistants.childBody"), canChange: false };
    }
    if (refusal === "not-allowed") {
      return {
        title: t("assistants.notAllowed"),
        body: member.isAdmin
          ? t("assistants.notAllowedAdmin")
          : t("assistants.notAllowedAsk", { names }),
        canChange: member.isAdmin,
      };
    }
    return {
      title: t("assistants.noModules"),
      body: member.isAdmin
        ? t("assistants.noModulesAdmin")
        : t("assistants.noModulesBody", { names }),
      canChange: member.isAdmin,
    };
  };
}
