import type * as React from "react";
import { cn } from "../../lib/cn.ts";
import { Icon } from "../Icon/index.ts";

/** Where a message sits among one sender's messages in a row, shown as one group. */
export type ChatMessageGrouped = "single" | "first" | "middle" | "last";

/** Shown while the pointer is over the message or focus is in it (a tap focuses it). */
const onlyWhileActive =
  "opacity-0 transition-opacity duration-fast ease-out group-hover/message:opacity-100 group-focus-within/message:opacity-100";

/** Where the device can hover: the toolbar floats over the row's top right while it is active. */
const floatingToolbar =
  "[@media(hover:hover)]:pointer-events-none [@media(hover:hover)]:absolute [@media(hover:hover)]:-top-4 [@media(hover:hover)]:right-4 md:[@media(hover:hover)]:right-6 [@media(hover:hover)]:z-10 [@media(hover:hover)]:rounded-lg [@media(hover:hover)]:border [@media(hover:hover)]:border-solid [@media(hover:hover)]:border-border [@media(hover:hover)]:bg-popover [@media(hover:hover)]:p-0.5 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:shadow-md [@media(hover:hover)]:transition-opacity [@media(hover:hover)]:group-focus-within/message:pointer-events-auto [@media(hover:hover)]:group-focus-within/message:opacity-100 [@media(hover:hover)]:group-hover/message:pointer-events-auto [@media(hover:hover)]:group-hover/message:opacity-100";

/** Whether the message has text to show: anything but nothing, `false` or an empty string. */
function hasText(children: React.ReactNode): boolean {
  return children !== undefined && children !== null && children !== false && children !== "";
}

export interface ChatMessageProps extends Omit<
  React.HTMLAttributes<HTMLDivElement>,
  "children" | "className"
> {
  /**
   * Who sent it: their name over the message and their avatar beside it, usually an
   * `<Avatar size="md" />` under 768px and `size="lg"` from it.
   */
  sender: { name: string; avatar?: React.ReactNode };
  /**
   * The viewer's own message: the same row as everyone else's, with the name in Ember.
   * @defaultValue false
   */
  own?: boolean;
  /**
   * Where it sits among the sender's messages shown as one group: the name, the avatar and the
   * time head the `first` (or a `single`) only; the others show their time in the avatar's place
   * while they are pointed at, focused or tapped.
   * @defaultValue "single"
   */
  grouped?: ChatMessageGrouped;
  /** Pre-formatted time, such as "14:02". */
  time: string;
  /** The machine-readable time (ISO 8601), for the `<time>` element. */
  dateTime: string;
  /** The message's plain text; line breaks are kept, nothing is parsed or linked. */
  children?: React.ReactNode;
  /** The mark after the text of an edited message, such as "edited"; left out for one never edited. */
  edited?: string;
  /**
   * Shown, muted, in place of the content of a deleted message, such as "Message deleted"; the
   * children are then left out, and so are the edited mark, the quote, the files and the poll.
   */
  deleted?: string;
  /**
   * The message's toolbar, usually quick reactions, a reaction picker, Reply and a `Menu` of its
   * actions. Where the device can hover it floats over the row's top right while the message is
   * pointed at or focused; on touch it stays under the content.
   */
  actions?: React.ReactNode;
  /** The message it replies to, above the text, usually a `MessageQuote`. Left out of a deleted message. */
  quote?: React.ReactNode;
  /**
   * The message's files, under the quote and above the text, usually one `MessageAttachment` each.
   * Left out of a deleted message. A message of files alone leaves out `children`.
   */
  attachments?: React.ReactNode;
  /**
   * The message's poll, under the text and above the reactions, usually a `Poll`. The text is then
   * its question, in semibold. Left out of a deleted message.
   */
  poll?: React.ReactNode;
  /** Under the content, usually `ReactionChips`. */
  reactions?: React.ReactNode;
  /** A pin mark and its label by the time, such as "Pinned"; left out for a message not pinned. */
  pinned?: string;
  /**
   * The message mentions the viewer: the row takes the soft Ember tint with a bar at its edge, as
   * Slack highlights a mention of you.
   * @defaultValue false
   */
  mentionsViewer?: boolean;
  /**
   * Rings the row, such as briefly after scrolling to it from a quote or a pin; the caller turns
   * it off again. Never a member colour.
   * @defaultValue false
   */
  highlighted?: boolean;
  /** Classes for the whole row; other attributes, such as `id`, go on it too. */
  className?: string;
}

/**
 * One chat message, in one column at every width as in Slack (decision 0017): the sender's avatar,
 * their name and the time, then the content as wide as the pane. The viewer's own looks the same,
 * with their name in Ember; the avatar carries the member's colour, the name and the text never do
 * (decision 0007). One sender's messages in a row form a group (`grouped`) under one header. A
 * deleted message shows "Message deleted" in its place. A reply's quote (`quote`, a MessageQuote)
 * and its files (`attachments`, MessageAttachment) go above the text; a poll (`poll`, a Poll), whose
 * question is the text, and the reactions (`reactions`, ReactionChips) go under it.
 *
 * @example
 * <ChatMessage grouped="first" sender={{ name: "Ben", avatar: <Avatar name="Ben" /> }}
 *   time="14:02" dateTime="2026-12-13T14:02:00Z" edited="edited" pinned="Pinned"
 *   quote={<MessageQuote author="Anna" onClick={showOriginal} label="Go to Anna's message">Who's picking up Ola?</MessageQuote>}
 *   reactions={<ReactionChips label="Reactions" chips={chips} onToggle={toggle} />}>
 *   On my way
 * </ChatMessage>
 */
export function ChatMessage({
  sender,
  own = false,
  grouped = "single",
  time,
  dateTime,
  children,
  edited,
  deleted,
  actions,
  quote,
  attachments,
  poll,
  reactions,
  pinned,
  mentionsViewer = false,
  highlighted = false,
  className,
  ...rest
}: ChatMessageProps) {
  const isDeleted = deleted !== undefined;
  const heads = grouped === "single" || grouped === "first";
  const ends = grouped === "single" || grouped === "last";
  const pin =
    pinned === undefined ? null : (
      <span className="inline-flex items-center gap-1 self-center type-label text-muted-foreground">
        <span className="inline-flex text-indicator">
          <Icon name="pin" size={14} />
        </span>
        {pinned}
      </span>
    );
  return (
    <div
      // Focusable by a tap, so a touch shows the time as a pointer does.
      tabIndex={-1}
      data-highlighted={highlighted ? "" : undefined}
      {...rest}
      className={cn(
        "group/message relative flex gap-x-3 px-4 py-0.5 outline-none transition-colors duration-fast ease-out md:px-6",
        heads && "mt-1.5 pt-2",
        ends && "pb-2",
        mentionsViewer
          ? "bg-brand-subtle before:absolute before:inset-y-0 before:left-0 before:w-0.75 before:bg-indicator"
          : "hover:bg-row-hover focus-within:bg-row-hover",
        highlighted && "ring-2 ring-ring ring-inset",
        className,
      )}
    >
      <div className="flex w-8 shrink-0 justify-end md:w-10">
        {heads ? (
          <span className="mt-0.5 flex">{sender.avatar}</span>
        ) : (
          <time
            dateTime={dateTime}
            className={cn(
              "leading-6 tracking-tight whitespace-nowrap type-mono text-subtle-foreground",
              onlyWhileActive,
            )}
          >
            {time}
          </time>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        {heads || pin !== null ? (
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
            {heads ? (
              <>
                <strong
                  className={cn(
                    "min-w-0 type-body font-semibold break-words",
                    own ? "text-brand-subtle-foreground" : "text-foreground",
                  )}
                >
                  {sender.name}
                </strong>
                <time
                  dateTime={dateTime}
                  className="whitespace-nowrap type-mono text-subtle-foreground"
                >
                  {time}
                </time>
              </>
            ) : null}
            {pin}
          </div>
        ) : null}
        {isDeleted ? (
          <p className="m-0 inline-flex items-center gap-1.5 type-body-sm text-subtle-foreground">
            <Icon name="trash-2" size={16} />
            {deleted}
          </p>
        ) : (
          <>
            {quote === undefined ? null : <div className="mt-0.5 mb-1.5 min-w-0">{quote}</div>}
            {attachments === undefined ? null : (
              <div className={cn("flex min-w-0 flex-col gap-1.5", hasText(children) && "mb-1.5")}>
                {attachments}
              </div>
            )}
            {hasText(children) || edited !== undefined ? (
              <div
                className={cn(
                  "min-w-0 type-body break-words whitespace-pre-wrap wrap-anywhere text-foreground",
                  poll !== undefined && "font-semibold",
                )}
              >
                {children}
                {edited === undefined ? null : (
                  <span className="ml-1.5 type-caption whitespace-nowrap text-subtle-foreground">
                    {edited}
                  </span>
                )}
              </div>
            ) : null}
            {poll === undefined ? null : <div className="mt-1.5 min-w-0">{poll}</div>}
          </>
        )}
        {reactions === undefined ? null : <div className="mt-1.5 max-w-full">{reactions}</div>}
        {actions === undefined ? null : (
          <div className={cn("mt-1 flex justify-end", floatingToolbar)}>{actions}</div>
        )}
      </div>
    </div>
  );
}
