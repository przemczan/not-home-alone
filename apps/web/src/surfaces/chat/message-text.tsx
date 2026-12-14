import { parseCommentBody } from "@nothomealone/contracts";
import { MentionText } from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import type { ChatMembers } from "./use-chat-members.ts";

/**
 * A message's stored text as it shows: each mention token as `@Name`, marked removed once they
 * left, the viewer's own stronger; `on-accent` in the viewer's own bubble.
 */
export function MessageText({
  text,
  members,
  tone = "default",
}: {
  readonly text: string;
  readonly members: ChatMembers;
  readonly tone?: "default" | "on-accent";
}) {
  const { t } = useTranslation("chat");
  return (
    <MentionText
      segments={parseCommentBody(text)}
      resolveMention={members.mentionName}
      unknownMentionLabel={t("unknownMember")}
      tone={tone}
      {...(members.viewerId === undefined ? {} : { selfMemberId: members.viewerId })}
    />
  );
}
