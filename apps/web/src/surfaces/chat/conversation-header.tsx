import type { ChatConversation } from "@nothomealone/contracts";
import { Avatar, Badge, Icon, useMediaQuery } from "@nothomealone/design-system";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { RouterIconButtonLink } from "../../shell/router-button-link.tsx";
import { SIDE_BAR_QUERY } from "../../shell/side-bar-query.ts";
import { ConversationActions } from "./conversation-actions.tsx";
import { conversationIcons } from "./conversation-list.tsx";
import { chatPath } from "./paths.ts";
import type { ChatMembers } from "./use-chat-members.ts";

/** The header's frame: 64px, 56px on a phone, with the back arrow to the list there. */
export function ConversationHeaderFrame({ children }: { readonly children?: ReactNode }) {
  const { t } = useTranslation("chat");
  return (
    <header className="flex h-14 flex-none items-center gap-3 border-0 border-b border-solid border-border bg-card px-2 md:h-16 md:pr-3 md:pl-6">
      <RouterIconButtonLink
        to={chatPath}
        label={t("conversation.backToChat")}
        icon={<Icon name="arrow-left" size={20} />}
        className="md:hidden"
      />
      {children}
    </header>
  );
}

/**
 * A conversation's header: the other member's avatar in a direct message, or the room's kind,
 * its name, what it is or how many are in it, and its actions.
 */
export function ConversationHeader({
  conversation,
  members,
  onShowPins,
}: {
  readonly conversation: ChatConversation;
  readonly members: ChatMembers;
  readonly onShowPins: () => void;
}) {
  const { t } = useTranslation("chat");
  const wide = useMediaQuery(SIDE_BAR_QUERY);
  const direct = conversation.kind === "direct";
  const otherId = direct
    ? conversation.memberIds.find((memberId) => memberId !== members.viewerId)
    : undefined;
  const other = otherId === undefined ? undefined : members.memberOf(otherId);
  // The plain name beside the Removed badge, as the list shows it.
  const name = other?.displayName ?? members.conversationName(conversation);
  const subtitle = direct
    ? t("kind.direct")
    : conversation.memberIds.length > 0
      ? t("members.count", { count: conversation.memberIds.length })
      : t(`kind.${conversation.kind}`);

  return (
    <ConversationHeaderFrame>
      {direct ? (
        <Avatar
          size={wide ? "lg" : "md"}
          name={name}
          {...(other === undefined ? {} : { color: other.colour })}
          {...(other === undefined || other.avatarUrl === null ? {} : { src: other.avatarUrl })}
        />
      ) : (
        <span className="grid size-8 flex-none place-items-center rounded-sm bg-secondary text-muted-foreground md:size-10">
          <Icon name={conversationIcons[conversation.kind]} size={20} />
        </span>
      )}
      <div className="grid min-w-0 flex-1">
        <h2 className="m-0 flex min-w-0 items-center gap-2 type-card-title text-foreground">
          <span className="truncate">{name}</span>
          {other !== undefined && other.state !== "active" ? (
            <Badge>{t("list.removed")}</Badge>
          ) : null}
        </h2>
        <p className="m-0 truncate type-body-sm text-muted-foreground">{subtitle}</p>
      </div>
      <ConversationActions conversation={conversation} onShowPins={onShowPins} />
    </ConversationHeaderFrame>
  );
}
