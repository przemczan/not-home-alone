import { cva } from "class-variance-authority";
import type * as React from "react";
import { cn } from "../../lib/cn.ts";
import { Icon } from "../Icon/index.ts";

const bubbleVariants = cva(
  "m-0 min-w-0 rounded-lg px-3 py-2 type-body break-words whitespace-pre-wrap wrap-anywhere transition-shadow duration-slow ease-out",
  {
    variants: {
      tone: {
        // The one brand fill behind text (spec › Colours): brand-foreground reads on it.
        own: "bg-brand text-brand-foreground",
        other: "border border-solid border-border bg-card text-foreground",
        deleted: "border border-dashed border-border-strong bg-transparent text-subtle-foreground",
      },
      // A brief ring when the caller brings the message into view (a quote's original, a pin).
      highlighted: {
        true: "ring-2 ring-ring ring-offset-2 ring-offset-background",
        false: "",
      },
    },
    defaultVariants: { tone: "other", highlighted: false },
  },
);

/** Whether the bubble has text to show: anything but nothing, `false` or an empty string. */
function hasText(children: React.ReactNode): boolean {
  return children !== undefined && children !== null && children !== false && children !== "";
}

export interface MessageBubbleProps extends Omit<
  React.HTMLAttributes<HTMLDivElement>,
  "children" | "className"
> {
  /** Whose it is: the viewer's own, on the right in the accent; or another's, on the left, neutral. */
  side: "own" | "other";
  /**
   * Who sent another's message: their name above the bubble, and their avatar beside it, usually
   * an `<Avatar size="md" />`. Left out on the viewer's own, which needs neither.
   */
  sender?: { name: string; avatar?: React.ReactNode };
  /** Pre-formatted time, such as "14:02". */
  time: string;
  /** The machine-readable time (ISO 8601), for the `<time>` element. */
  dateTime: string;
  /** The message's plain text; line breaks are kept, nothing is parsed or linked. */
  children?: React.ReactNode;
  /** The mark beside the time of an edited message, such as "edited"; left out for one never edited. */
  edited?: string;
  /**
   * Shown, muted, in place of the text of a deleted message, such as "Message deleted"; the
   * children are then left out, and so is the edited mark.
   */
  deleted?: string;
  /** Controls beside the bubble, usually a `Menu` of the message's actions. */
  actions?: React.ReactNode;
  /**
   * The message it replies to, inside the bubble above the text, usually a `MessageQuote` (with
   * `tone="on-accent"` on the viewer's own). Left out of a deleted message.
   */
  quote?: React.ReactNode;
  /**
   * The message's files, inside the bubble under the quote and above the text, usually one
   * `MessageAttachment` each. Left out of a deleted message. A message of files alone leaves out
   * `children`, and the bubble then has no empty line of text.
   */
  attachments?: React.ReactNode;
  /** Under the bubble, on its side, usually `ReactionChips`. */
  reactions?: React.ReactNode;
  /**
   * The accessible name of a pin mark beside the time, such as "Pinned"; left out for a message
   * not pinned.
   */
  pinned?: string;
  /**
   * Rings the bubble, such as briefly after scrolling to it from a quote or a pin; the caller turns
   * it off again. Never a member colour.
   * @defaultValue false
   */
  highlighted?: boolean;
  /** Classes for the whole row; other attributes, such as `id`, go on it too. */
  className?: string;
}

/**
 * One chat message: the viewer's own on the right on the accent fill, another's on the left on a
 * neutral fill with the sender's avatar and name, never in their member colour (decision 0007);
 * the time in mono, "edited" and a pin mark beside it, and a deleted message as a muted outline in
 * its place. A reply shows the message it quotes inside the bubble (`quote`, a MessageQuote), its
 * files go under that (`attachments`, MessageAttachment), and the reactions go under the bubble
 * (`reactions`, ReactionChips).
 *
 * @example
 * <MessageBubble side="other" sender={{ name: "Ben", avatar: <Avatar name="Ben" /> }}
 *   time="14:02" dateTime="2026-12-13T14:02:00Z" edited="edited" pinned="Pinned"
 *   quote={<MessageQuote author="Anna" onClick={showOriginal} label="Go to Anna's message">Who's picking up Ola?</MessageQuote>}
 *   reactions={<ReactionChips label="Reactions" chips={chips} onToggle={toggle} />}>
 *   On my way
 * </MessageBubble>
 */
export function MessageBubble({
  side,
  sender,
  time,
  dateTime,
  children,
  edited,
  deleted,
  actions,
  quote,
  attachments,
  reactions,
  pinned,
  highlighted = false,
  className,
  ...rest
}: MessageBubbleProps) {
  const own = side === "own";
  const isDeleted = deleted !== undefined;
  return (
    <div {...rest} className={cn("flex items-end gap-2", own && "flex-row-reverse", className)}>
      {!own && sender?.avatar !== undefined ? (
        <div className="flex-none">{sender.avatar}</div>
      ) : null}
      <div
        className={cn("flex max-w-4/5 min-w-0 flex-col gap-1", own ? "items-end" : "items-start")}
      >
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 type-body-sm">
          {!own && sender !== undefined ? (
            <strong className="min-w-0 font-semibold break-words text-foreground">
              {sender.name}
            </strong>
          ) : null}
          <time dateTime={dateTime} className="whitespace-nowrap type-mono text-subtle-foreground">
            {time}
          </time>
          {edited !== undefined && !isDeleted ? (
            <span className="text-subtle-foreground">{edited}</span>
          ) : null}
          {pinned === undefined ? null : (
            <span
              role="img"
              aria-label={pinned}
              title={pinned}
              className="self-center text-subtle-foreground"
            >
              <Icon name="pin" size={14} />
            </span>
          )}
        </div>
        <div className={cn("flex max-w-full min-w-0 items-start gap-1", own && "flex-row-reverse")}>
          <div
            data-highlighted={highlighted ? "" : undefined}
            className={bubbleVariants({ tone: isDeleted ? "deleted" : side, highlighted })}
          >
            {!isDeleted && quote !== undefined ? (
              <div className="mb-1.5 whitespace-normal">{quote}</div>
            ) : null}
            {!isDeleted && attachments !== undefined ? (
              <div
                className={cn(
                  "flex min-w-0 flex-col gap-1.5 whitespace-normal",
                  hasText(children) && "mb-1.5",
                )}
              >
                {attachments}
              </div>
            ) : null}
            {isDeleted ? deleted : children}
          </div>
          {actions === undefined ? null : <div className="flex-none">{actions}</div>}
        </div>
        {reactions === undefined ? null : <div className="max-w-full">{reactions}</div>}
      </div>
    </div>
  );
}
