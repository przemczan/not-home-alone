import { parseCommentBody, serializeCommentBody } from "@nothomealone/contracts";
import {
  mentionValueFromSegments,
  mentionValueToSegments,
  type MentionValue,
} from "@nothomealone/design-system";

// A message stores a mention as the token `<@memberId>`, never the name, so a renamed member shows
// their new name (design-system 0014). The composer shows names; these turn one into the other.
// A message's text is shown through `parseCommentBody` and MentionText.

/** The text a message stores for what the composer holds: trimmed, each mention as its token. */
export function storedText(value: MentionValue): string {
  return serializeCommentBody(mentionValueToSegments(value));
}

/** A stored text in the composer, to edit it: each token as `@Name`, with `nameOf` naming them. */
export function composerValue(text: string, nameOf: (memberId: string) => string): MentionValue {
  return mentionValueFromSegments(parseCommentBody(text), nameOf);
}
