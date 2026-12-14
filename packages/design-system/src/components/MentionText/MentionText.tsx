import { cva } from "class-variance-authority";
import type { MentionSegment } from "../MentionInput/mention-ranges.ts";

const mentionVariants = cva("rounded-xs px-1 box-decoration-clone font-medium break-words", {
  variants: {
    tone: {
      default: "",
      "on-accent": "",
    },
    self: {
      true: "font-semibold",
      false: "",
    },
  },
  compoundVariants: [
    // In the accent, never in a member's colour (decision 0007).
    { tone: "default", self: false, className: "bg-brand-subtle text-brand-subtle-foreground" },
    // The viewer's own name: the brand fill, which brand-foreground reads on.
    { tone: "default", self: true, className: "bg-brand text-brand-foreground" },
    // On the accent fill of an own bubble: a tint of its text colour, or that colour filled.
    { tone: "on-accent", self: false, className: "bg-brand-foreground/20 text-brand-foreground" },
    { tone: "on-accent", self: true, className: "bg-brand-foreground text-brand" },
  ],
  defaultVariants: { tone: "default", self: false },
});

export interface MentionTextProps {
  /** The text and its mentions, in order; line breaks are kept by the block it sits in. */
  segments: readonly MentionSegment[];
  /**
   * A mention's label, after the `@`: the member's name now, or their name marked removed.
   * `undefined` for an id nobody knows, which shows `unknownMentionLabel`.
   */
  resolveMention: (memberId: string) => string | undefined;
  /** The label of a mention `resolveMention` doesn't know, such as "Unknown member". */
  unknownMentionLabel: string;
  /** The viewer's own id: a mention of them is shown stronger, filled. */
  selfMemberId?: string;
  /**
   * The tone of the surface it sits on: `on-accent` on the accent fill of an own chat bubble, so
   * the mentions read there.
   * @defaultValue "default"
   */
  tone?: "default" | "on-accent";
}

/**
 * Plain text with its @mentions (decision 0014): the text as it was typed, nothing parsed or
 * linked, and each mention as an `@Name` mark in the accent, never in the member's colour
 * (decision 0007). A mention of the viewer is filled, so it stands out. It renders inline, with no
 * block of its own: put it in a `<p>` with `whitespace-pre-wrap`, a MessageBubble or a MessageQuote.
 *
 * @example
 * <p className="whitespace-pre-wrap">
 *   <MentionText
 *     segments={[{ kind: "mention", memberId: "m_2" }, { kind: "text", text: " can you take this?" }]}
 *     resolveMention={(id) => members.get(id)?.name}
 *     unknownMentionLabel="Unknown member"
 *     selfMemberId={me.id}
 *   />
 * </p>
 */
export function MentionText({
  segments,
  resolveMention,
  unknownMentionLabel,
  selfMemberId,
  tone = "default",
}: MentionTextProps) {
  return (
    <>
      {segments.map((segment, index) =>
        segment.kind === "text" ? (
          segment.text
        ) : (
          <span
            key={index}
            className={mentionVariants({ tone, self: segment.memberId === selfMemberId })}
          >
            @{resolveMention(segment.memberId) ?? unknownMentionLabel}
          </span>
        ),
      )}
    </>
  );
}
