import {
  serialiseMentions,
  type MentionRange,
  type MentionSegment,
} from "../MentionInput/mention-ranges.ts";

/** The text in a MentionTextarea and the mentions in it: each covers its `@Name` characters. */
export interface MentionValue {
  readonly text: string;
  readonly mentions: readonly MentionRange[];
}

/** An empty MentionTextarea: no text, no mentions. */
export const emptyMentionValue: MentionValue = Object.freeze({
  text: "",
  mentions: Object.freeze([]),
});

/**
 * A value from segments, each mention as `@Name` with `nameOf` giving the name: for editing a
 * stored message in a MentionTextarea.
 */
export function mentionValueFromSegments(
  segments: readonly MentionSegment[],
  nameOf: (memberId: string) => string,
): MentionValue {
  let text = "";
  const mentions: MentionRange[] = [];
  for (const segment of segments) {
    if (segment.kind === "text") {
      text += segment.text;
      continue;
    }
    const label = `@${nameOf(segment.memberId)}`;
    mentions.push({
      start: text.length,
      end: text.length + label.length,
      memberId: segment.memberId,
    });
    text += label;
  }
  return { text, mentions };
}

/**
 * The value as segments, in order, as `serialiseMentions` gives them: none empty, and whitespace
 * around the whole text left out.
 */
export function mentionValueToSegments(value: MentionValue): MentionSegment[] {
  return serialiseMentions(value.text, value.mentions);
}
