import { cva } from "class-variance-authority";
import type * as React from "react";
import { cn } from "../../lib/cn.ts";
import { Icon } from "../Icon/index.ts";

/** Where a message sits among one sender's messages in a row, shown as one group. */
export type MessageBubbleGrouped = "single" | "first" | "middle" | "last";

const bubbleVariants = cva(
  "m-0 max-w-full min-w-0 rounded-lg px-3 py-2 type-body break-words whitespace-pre-wrap wrap-anywhere transition-shadow duration-slow ease-out",
  {
    variants: {
      tone: {
        // The one brand fill behind text (spec › Colours): brand-foreground reads on it.
        own: "bg-brand text-brand-foreground",
        other: "border border-solid border-border bg-card text-foreground",
        deleted:
          "border border-dashed border-border-strong bg-transparent type-body-sm text-subtle-foreground",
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

/** The corners joined to the bubble above and below, on the sender's side (6px). */
const joinedCorners = {
  own: {
    single: "",
    first: "rounded-br-xs",
    middle: "rounded-r-xs",
    last: "rounded-tr-xs",
  },
  other: {
    single: "",
    first: "rounded-bl-xs",
    middle: "rounded-l-xs",
    last: "rounded-tl-xs",
  },
} as const satisfies Record<"own" | "other", Record<MessageBubbleGrouped, string>>;

/** Shown while the pointer is over the message or focus is in it (a tap focuses it). */
const onlyWhileActive =
  "opacity-0 transition-opacity duration-fast ease-out group-hover/message:opacity-100 group-focus-within/message:opacity-100";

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
  /**
   * Where it sits among the sender's messages shown as one group: the name and avatar go on the
   * `first` (or a `single`) only, the others keep their place, and the corners between the
   * bubbles join.
   * @defaultValue "single"
   */
  grouped?: MessageBubbleGrouped;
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
  /**
   * The message's toolbar, usually a reaction picker and a `Menu` of its actions. Where the device
   * can hover it floats over the bubble's corner while the message is pointed at or focused; on
   * touch it stays beside the bubble.
   */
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
 * neutral fill with the sender's avatar and name, never in their member colour (decision 0007).
 * One sender's messages in a row form a group (`grouped`): the name, the avatar and the time head
 * its first; the time of the others shows beside the bubble while it is pointed at, focused or
 * tapped, with "edited" and a pin mark. A deleted message is a muted outline in its place. A reply
 * shows the message it quotes inside the bubble (`quote`, a MessageQuote), its files go under that
 * (`attachments`, MessageAttachment), and the reactions go under the bubble (`reactions`,
 * ReactionChips).
 *
 * @example
 * <MessageBubble side="other" grouped="first" sender={{ name: "Ben", avatar: <Avatar name="Ben" /> }}
 *   time="14:02" dateTime="2026-12-13T14:02:00Z" edited="edited" pinned="Pinned"
 *   quote={<MessageQuote author="Anna" onClick={showOriginal} label="Go to Anna's message">Who's picking up Ola?</MessageQuote>}
 *   reactions={<ReactionChips label="Reactions" chips={chips} onToggle={toggle} />}>
 *   On my way
 * </MessageBubble>
 */
export function MessageBubble({
  side,
  sender,
  grouped = "single",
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
  const heads = grouped === "single" || grouped === "first";
  const named = !own && heads && sender !== undefined;
  const timeElement = (
    <time dateTime={dateTime} className="whitespace-nowrap type-mono text-subtle-foreground">
      {time}
    </time>
  );
  return (
    <div
      // Focusable by a tap, so a touch shows the time as a pointer does.
      tabIndex={-1}
      {...rest}
      className={cn(
        "group/message flex items-start gap-3 outline-none",
        own && "flex-row-reverse",
        className,
      )}
    >
      {own ? null : (
        // The avatar's place stays under the first message, so the group's bubbles line up.
        <div className="mt-0.5 w-8 flex-none">{heads ? sender?.avatar : null}</div>
      )}
      <div
        className={cn(
          "flex max-w-5/6 min-w-0 flex-col gap-1 lg:max-w-3/4",
          own ? "items-end" : "items-start",
        )}
      >
        {named ? (
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 type-body-sm">
            <strong className="min-w-0 font-semibold break-words text-foreground">
              {sender.name}
            </strong>
            {timeElement}
          </div>
        ) : null}
        <div
          className={cn(
            "relative flex max-w-full min-w-0 items-start gap-2",
            own && "flex-row-reverse",
          )}
        >
          <div
            data-highlighted={highlighted ? "" : undefined}
            className={cn(
              bubbleVariants({ tone: isDeleted ? "deleted" : side, highlighted }),
              joinedCorners[side][grouped],
            )}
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
          <div
            className={cn(
              "flex flex-none items-center gap-1.5 pt-2.5 type-body-sm whitespace-nowrap text-subtle-foreground",
              own && "flex-row-reverse",
            )}
          >
            {pinned === undefined ? null : (
              <span role="img" aria-label={pinned} title={pinned} className="text-indicator">
                <Icon name="pin" size={14} />
              </span>
            )}
            {named ? null : <span className={onlyWhileActive}>{timeElement}</span>}
            {edited !== undefined && !isDeleted ? (
              <span className="type-caption">{edited}</span>
            ) : null}
          </div>
          {actions === undefined ? null : (
            <div
              className={cn(
                "flex-none",
                "[@media(hover:hover)]:pointer-events-none [@media(hover:hover)]:absolute [@media(hover:hover)]:-top-9 [@media(hover:hover)]:z-10 [@media(hover:hover)]:rounded-lg [@media(hover:hover)]:border [@media(hover:hover)]:border-solid [@media(hover:hover)]:border-border [@media(hover:hover)]:bg-popover [@media(hover:hover)]:p-0.5 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:shadow-md [@media(hover:hover)]:transition-opacity [@media(hover:hover)]:group-focus-within/message:pointer-events-auto [@media(hover:hover)]:group-focus-within/message:opacity-100 [@media(hover:hover)]:group-hover/message:pointer-events-auto [@media(hover:hover)]:group-hover/message:opacity-100",
                own ? "[@media(hover:hover)]:left-0" : "[@media(hover:hover)]:right-0",
              )}
            >
              {actions}
            </div>
          )}
        </div>
        {reactions === undefined ? null : <div className="max-w-full">{reactions}</div>}
      </div>
    </div>
  );
}
