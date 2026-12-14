import { cva } from "class-variance-authority";
import type * as React from "react";
import { cn } from "../../lib/cn.ts";

const bubbleVariants = cva(
  "m-0 rounded-card px-3 py-2 type-body break-words whitespace-pre-wrap wrap-anywhere",
  {
    variants: {
      tone: {
        // The one fill of the accent behind text (spec › Colours): fg-on-accent reads on it.
        own: "bg-accent-fill text-fg-on-accent",
        other: "border border-solid border-border bg-surface text-fg-1",
        deleted: "border border-dashed border-border-strong bg-transparent text-fg-3",
      },
    },
    defaultVariants: { tone: "other" },
  },
);

export interface MessageBubbleProps {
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
  className?: string;
}

/**
 * One chat message: the viewer's own on the right on the accent fill, another's on the left on a
 * neutral fill with the sender's avatar and name, never in their member colour (decision 0007);
 * the time in mono, "edited" beside it, and a deleted message as a muted outline in its place.
 *
 * @example
 * <MessageBubble side="other" sender={{ name: "Ben", avatar: <Avatar name="Ben" /> }}
 *   time="14:02" dateTime="2026-12-13T14:02:00Z" edited="edited">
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
  className,
}: MessageBubbleProps) {
  const own = side === "own";
  const isDeleted = deleted !== undefined;
  return (
    <div className={cn("flex items-end gap-2", own && "flex-row-reverse", className)}>
      {!own && sender?.avatar !== undefined ? (
        <div className="flex-none">{sender.avatar}</div>
      ) : null}
      <div
        className={cn("flex max-w-4/5 min-w-0 flex-col gap-1", own ? "items-end" : "items-start")}
      >
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 type-body-sm">
          {!own && sender !== undefined ? (
            <strong className="min-w-0 font-semibold break-words text-fg-1">{sender.name}</strong>
          ) : null}
          <time dateTime={dateTime} className="whitespace-nowrap type-mono text-fg-3">
            {time}
          </time>
          {edited !== undefined && !isDeleted ? <span className="text-fg-3">{edited}</span> : null}
        </div>
        <div className={cn("flex max-w-full min-w-0 items-start gap-1", own && "flex-row-reverse")}>
          <p className={bubbleVariants({ tone: isDeleted ? "deleted" : side })}>
            {isDeleted ? deleted : children}
          </p>
          {actions === undefined ? null : <div className="flex-none">{actions}</div>}
        </div>
      </div>
    </div>
  );
}
