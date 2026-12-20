import { cn } from "../../lib/cn.ts";
import type { MemberColour } from "../../lib/memberColour.ts";
import { Avatar } from "../Avatar/index.ts";
import { Icon } from "../Icon/index.ts";
import { IconButton } from "../IconButton/index.ts";
import type { MentionSegment } from "../MentionInput/index.ts";
import { MentionText } from "../MentionText/index.ts";

/** One comment, as the list shows it. */
export interface CommentListItem {
  /** The comment's id: the React key, and what `onDelete` is called with. */
  id: string;
  /** Who wrote it: their avatar shows their photo, or their initials in their member colour. */
  author: { name: string; color?: MemberColour; avatarUrl?: string };
  /** Pre-formatted time, such as "14:02" or "2h ago". */
  time: string;
  /** The machine-readable time (ISO 8601), for the `<time>` element. */
  dateTime: string;
  /** The text and its mentions, in order; line breaks in the text are kept. */
  segments: readonly MentionSegment[];
  /** Shows the delete button: the viewer wrote the comment, or may remove others'. */
  canDelete: boolean;
}

export interface CommentListProps {
  /** The comments, in the order shown: oldest first (decision 0014). */
  items: readonly CommentListItem[];
  /**
   * A mention's label, after the `@`: the member's name now, or their name marked removed.
   * `undefined` for an id nobody knows, which shows `unknownMentionLabel`.
   */
  resolveMention: (memberId: string) => string | undefined;
  /** The label of a mention `resolveMention` doesn't know, such as "Unknown member". */
  unknownMentionLabel: string;
  /** Called with the comment's id when its delete button is pressed; confirming is the caller's. */
  onDelete: (id: string) => void;
  /**
   * The delete button's accessible name (`aria-label`) and tooltip, the same on every comment,
   * such as "Delete comment"; the comment's list item tells them apart.
   */
  deleteLabel: string;
  /** Shown in place of the list when there are no comments, such as "No comments yet." */
  emptyText: string;
  className?: string;
}

function CommentBody({
  segments,
  resolveMention,
  unknownMentionLabel,
}: {
  readonly segments: readonly MentionSegment[];
  readonly resolveMention: (memberId: string) => string | undefined;
  readonly unknownMentionLabel: string;
}) {
  return (
    // Plain text: line breaks kept, nothing parsed as Markdown or turned into links.
    <p className="m-0 mt-0.5 type-body break-words whitespace-pre-wrap text-foreground">
      <MentionText
        segments={segments}
        resolveMention={resolveMention}
        unknownMentionLabel={unknownMentionLabel}
      />
    </p>
  );
}

/**
 * The comments on a task (and later an event), oldest first: the author's avatar in their member
 * colour, their name in bold, the time in mono, then the comment as plain text with line breaks
 * kept and each mention as an `@Name` mark (MentionText). A comment the viewer may delete has a delete button;
 * comments are never edited (decision 0014).
 *
 * @example
 * <CommentList
 *   items={[{ id: "c_1", author: { name: "Marta Kowalska", color: "teal" }, time: "14:02",
 *     dateTime: "2026-12-13T14:02:00Z", canDelete: true,
 *     segments: [{ kind: "mention", memberId: "m_2" }, { kind: "text", text: " can you take this?" }] }]}
 *   resolveMention={(id) => members.get(id)?.name}
 *   unknownMentionLabel="Unknown member"
 *   onDelete={deleteComment}
 *   deleteLabel="Delete comment"
 *   emptyText="No comments yet."
 * />
 */
export function CommentList({
  items,
  resolveMention,
  unknownMentionLabel,
  onDelete,
  deleteLabel,
  emptyText,
  className,
}: CommentListProps) {
  if (items.length === 0) {
    return <p className={cn("m-0 type-body-sm text-subtle-foreground", className)}>{emptyText}</p>;
  }
  return (
    <ol className={cn("m-0 flex list-none flex-col gap-4 p-0", className)}>
      {items.map((item) => (
        <li key={item.id} className="flex gap-3">
          <Avatar
            name={item.author.name}
            size="md"
            {...(item.author.color === undefined ? {} : { color: item.author.color })}
            {...(item.author.avatarUrl === undefined ? {} : { src: item.author.avatarUrl })}
          />
          <div className="min-w-0 flex-1">
            <div className="flex min-h-8 items-center justify-between gap-3">
              {/* Wraps the time under the name on a narrow screen, so neither is cut. */}
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 type-body">
                <strong className="min-w-0 font-semibold break-words text-foreground">
                  {item.author.name}
                </strong>
                <time
                  dateTime={item.dateTime}
                  className="whitespace-nowrap type-mono text-subtle-foreground"
                >
                  {item.time}
                </time>
              </div>
              {item.canDelete && (
                <IconButton
                  label={deleteLabel}
                  icon={<Icon name="trash-2" />}
                  onClick={() => onDelete(item.id)}
                />
              )}
            </div>
            <CommentBody
              segments={item.segments}
              resolveMention={resolveMention}
              unknownMentionLabel={unknownMentionLabel}
            />
          </div>
        </li>
      ))}
    </ol>
  );
}
