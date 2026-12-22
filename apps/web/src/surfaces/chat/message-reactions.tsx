import {
  QUICK_REACTIONS,
  reactionGroups,
  reactionOf,
  reactions,
  type ChatMessage,
} from "@nothomealone/contracts";
import {
  IconButton,
  ReactionChips,
  ReactionPicker,
  useToast,
  type ReactionChip,
} from "@nothomealone/design-system";
import { useTranslation } from "react-i18next";
import { useReact, useUnreact } from "../../api/chat.ts";
import { commonErrorKey } from "../../shell/errors.ts";
import type { ChatMembers } from "./use-chat-members.ts";

/** The emoji the viewer reacted to the message with. */
function ownEmoji(message: ChatMessage, viewerId: string | undefined): ReadonlySet<string> {
  return new Set(
    message.reactions
      .filter((reaction) => viewerId !== undefined && reaction.memberIds.includes(viewerId))
      .map((reaction) => reaction.emoji),
  );
}

/** Gives the viewer's reaction with the emoji, or takes it back when they already gave it. */
function useToggleReaction(
  conversationId: string,
  message: ChatMessage,
  viewerId: string | undefined,
): (emoji: string) => void {
  const { t } = useTranslation("chat");
  const toast = useToast();
  const react = useReact(conversationId);
  const unreact = useUnreact(conversationId);
  return (emoji) => {
    const reaction = { messageId: message.id, emoji };
    const toggled = ownEmoji(message, viewerId).has(emoji)
      ? unreact.mutateAsync(reaction)
      : react.mutateAsync(reaction);
    // A reaction takes no confirmation, so a failure shows as a toast; mutateAsync, as mutate's
    // callbacks follow only the latest of several reactions in flight.
    void toggled.catch((error: unknown) => {
      toast.show({ tone: "danger", title: t(commonErrorKey(error), { ns: "common" }) });
    });
  };
}

/** An emoji's translated name, such as "Thumbs up"; the emoji itself for one outside the set. */
function useEmojiName(): (emoji: string) => string {
  const { t } = useTranslation("chat");
  return (emoji) => {
    const reaction = reactionOf(emoji);
    return reaction === undefined ? emoji : t(`reactions.names.${reaction.name}`);
  };
}

/**
 * A message's reactions under its content: a chip per emoji with its count, pressed when the viewer
 * gave it, named and with a tooltip by who did ("Thumbs up: Anna and Ben"). A chip toggles the
 * viewer's own where they may react; otherwise the chips are read-only.
 */
export function MessageReactions({
  conversationId,
  message,
  members,
}: {
  readonly conversationId: string;
  readonly message: ChatMessage;
  readonly members: ChatMembers;
}) {
  const { t, i18n } = useTranslation("chat");
  const toggle = useToggleReaction(conversationId, message, members.viewerId);
  const emojiName = useEmojiName();
  const list = new Intl.ListFormat(i18n.language, { type: "conjunction" });

  const chips: ReactionChip[] = message.reactions.map((reaction) => {
    const who = list.format(
      reaction.memberIds.map((memberId) =>
        memberId === members.viewerId ? t("reactions.you") : members.nameOf(memberId),
      ),
    );
    return {
      emoji: reaction.emoji,
      count: reaction.memberIds.length,
      pressed: members.viewerId !== undefined && reaction.memberIds.includes(members.viewerId),
      label: t("reactions.chip", { name: emojiName(reaction.emoji), members: who }),
      tooltip: who,
    };
  });

  return (
    <ReactionChips
      label={t("reactions.label")}
      chips={chips}
      onToggle={toggle}
      disabled={!message.can.react}
    />
  );
}

/**
 * One quick reaction on a message's toolbar, named for its emoji and pressed when the viewer gave
 * it; pressing it again takes it back.
 */
export function QuickReaction({
  conversationId,
  message,
  members,
  emoji,
}: {
  readonly conversationId: string;
  readonly message: ChatMessage;
  readonly members: ChatMembers;
  readonly emoji: string;
}) {
  const toggle = useToggleReaction(conversationId, message, members.viewerId);
  const emojiName = useEmojiName();
  const pressed = ownEmoji(message, members.viewerId).has(emoji);
  return (
    <IconButton
      label={emojiName(emoji)}
      variant="ghost"
      aria-pressed={pressed}
      // Pressed as in the reaction picker: the accent's tint, never a member colour.
      {...(pressed && { className: "border-indicator bg-brand-subtle" })}
      icon={<span className="type-body leading-none">{emoji}</span>}
      onClick={() => {
        toggle(emoji);
      }}
    />
  );
}

/**
 * Add reaction, on a message's toolbar: the six quick reactions, then More reactions with the
 * rest by group, the viewer's own shown pressed; choosing one of theirs takes it back. `inline`
 * shows them in place, in a phone's message sheet, which `onPicked` then closes.
 */
export function ReactionPickerFor({
  conversationId,
  message,
  members,
  inline = false,
  onPicked,
}: {
  readonly conversationId: string;
  readonly message: ChatMessage;
  readonly members: ChatMembers;
  readonly inline?: boolean;
  readonly onPicked?: () => void;
}) {
  const { t } = useTranslation("chat");
  const toggle = useToggleReaction(conversationId, message, members.viewerId);
  const emojiName = useEmojiName();
  const option = (emoji: string) => ({ emoji, name: emojiName(emoji) });

  return (
    <ReactionPicker
      triggerLabel={t("reactions.add")}
      title={t("reactions.title")}
      moreLabel={t("reactions.more")}
      closeLabel={t("dialog.close")}
      quick={QUICK_REACTIONS.map(option)}
      groups={reactionGroups.map((group) => ({
        label: t(`reactions.groups.${group}`),
        options: reactions
          .filter((reaction) => reaction.group === group)
          .map((reaction) => option(reaction.emoji)),
      }))}
      selected={ownEmoji(message, members.viewerId)}
      onPick={(emoji) => {
        toggle(emoji);
        onPicked?.();
      }}
      {...(inline ? { presentation: "inline" as const } : {})}
    />
  );
}
