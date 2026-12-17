import { cva } from "class-variance-authority";
import { useId } from "react";
import type * as React from "react";
import { cn } from "../../lib/cn.ts";
import { interactive as interactiveStates } from "../../lib/interactive.ts";

// The quoted message's edge in a quiet grey, never the author's member colour (decision 0007).
const quoteVariants = cva(
  "flex w-full max-w-140 min-w-0 flex-col rounded-xs border-0 border-l-3 border-solid border-border-strong py-0.5 pr-2 pl-3 text-left type-body-sm text-muted-foreground",
  {
    variants: {
      interactive: {
        true: [
          "relative hit-area transition-colors duration-fast ease-out hover:bg-accent",
          interactiveStates,
        ],
        false: "",
      },
    },
    defaultVariants: { interactive: false },
  },
);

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
  className?: string;
}

/**
 * The message a reply quotes: its sender in bold over two lines of its text at most, behind a grey
 * bar (never the sender's member colour, decision 0007). It goes in a ChatMessage's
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
  className,
}: MessageQuoteProps) {
  const authorId = useId();
  const excerptId = useId();
  const content = (
    <>
      <span id={authorId} className="block min-w-0 truncate font-semibold text-foreground">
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
        <span id={excerptId} className={"block min-w-0 text-subtle-foreground italic"}>
          {deleted}
        </span>
      )}
    </>
  );
  if (onClick === undefined) {
    return <div className={cn(quoteVariants(), className)}>{content}</div>;
  }
  return (
    <button
      type="button"
      aria-label={label}
      aria-describedby={label === undefined ? undefined : `${authorId} ${excerptId}`}
      onClick={onClick}
      className={cn(quoteVariants({ interactive: true }), className)}
    >
      {content}
    </button>
  );
}
