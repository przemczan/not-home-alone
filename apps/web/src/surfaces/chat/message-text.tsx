import { parseCommentBody } from "@nothomealone/contracts";
import { MentionText } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import type { ChatMembers } from "./use-chat-members.ts";

/**
 * A message's stored text as it shows: each mention token as `@Name`, marked removed once they
 * left, the viewer's own stronger.
 */
export function MessageText({
  text,
  members,
}: {
  readonly text: string;
  readonly members: ChatMembers;
}) {
  const { t } = useTranslation("chat");
  return (
    <MentionText
      segments={parseCommentBody(text)}
      resolveMention={members.mentionName}
      unknownMentionLabel={t("unknownMember")}
      {...(members.viewerId === undefined ? {} : { selfMemberId: members.viewerId })}
    />
  );
}
