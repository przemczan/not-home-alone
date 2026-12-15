import { cva } from "class-variance-authority";
import { useId } from "react";
import type * as React from "react";
import { cn } from "../../lib/cn.ts";
import { interactive as interactiveStates } from "../../lib/interactive.ts";

const quoteVariants = cva(
  "flex w-full min-w-0 flex-col rounded-sm border-0 border-l-2 border-solid py-1 pr-2 pl-2 text-left type-body-sm",
  {
    variants: {
      tone: {
        // On a neutral bubble or a composer: the accent's edge, never the author's member colour.
        default: "border-indicator bg-muted text-muted-foreground",
        // On the accent fill of an own bubble: a tint of its text colour.
        "on-accent": "border-brand-foreground bg-brand-foreground/15 text-brand-foreground",
      },
      interactive: {
        true: ["relative hit-area transition-colors duration-fast ease-out", interactiveStates],
        false: "",
      },
    },
    compoundVariants: [
      { tone: "default", interactive: true, className: "hover:bg-accent" },
      { tone: "on-accent", interactive: true, className: "hover:bg-brand-foreground/25" },
    ],
    defaultVariants: { tone: "default", interactive: false },
  },
);

const deletedTone = {
  default: "text-subtle-foreground",
  "on-accent": "text-brand-foreground/75",
} as const;

export interface MessageQuoteProps {
  /** The quoted message's sender, such as "Anna". */
  author: string;
  /** The excerpt of the quoted message, often a MentionText; clamped to two lines. */
  children?: React.ReactNode;
  /** Shown, muted, in place of the excerpt when the quoted message was deleted, such as "Message deleted". */
  deleted?: string;
  /** Makes the quote a button, such as to scroll to the original message. */
  onClick?: () => void;
  /**
   * The button's accessible name, such as "Go to Anna's message"; only with `onClick`. The author
   * and excerpt shown describe it, so a screen reader hears them too.
   */
  label?: string;
  /**
   * The tone of the surface it sits on: `on-accent` inside the viewer's own bubble.
   * @defaultValue "default"
   */
  tone?: "default" | "on-accent";
  className?: string;
}

/**
 * The message a reply quotes: its sender in bold over two lines of its text at most, on an edge in
 * the accent (never the sender's member colour, decision 0007). It goes in a MessageBubble's
 * `quote`, or above a composer writing a reply. With `onClick` it is a button, such as one that
 * scrolls to the original.
 *
 * @example
 * <MessageQuote author="Anna" onClick={() => scrollTo("msg_12")} label="Go to Anna's message">
 *   Who's picking up Ola today?
 * </MessageQuote>
 */
export function MessageQuote({
  author,
  children,
  deleted,
  onClick,
  label,
  tone = "default",
  className,
}: MessageQuoteProps) {
  const authorId = useId();
  const excerptId = useId();
  const content = (
    <>
      <span id={authorId} className="block min-w-0 truncate font-semibold">
        {author}
      </span>
      {deleted === undefined ? (
        <span
          id={excerptId}
          className="line-clamp-2 min-w-0 break-words whitespace-pre-wrap wrap-anywhere"
        >
          {children}
        </span>
      ) : (
        <span id={excerptId} className={cn("block min-w-0 italic", deletedTone[tone])}>
          {deleted}
        </span>
      )}
    </>
  );
  if (onClick === undefined) {
    return <div className={cn(quoteVariants({ tone }), className)}>{content}</div>;
  }
  return (
    <button
      type="button"
      aria-label={label}
      aria-describedby={label === undefined ? undefined : `${authorId} ${excerptId}`}
      onClick={onClick}
      className={cn(quoteVariants({ tone, interactive: true }), className)}
    >
      {content}
    </button>
  );
}
