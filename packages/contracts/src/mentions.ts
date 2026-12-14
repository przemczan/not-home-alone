import { z } from "zod";

/**
 * Comments with @mentions (docs/design-system/decisions/0014-comments-and-mentions.md): a comment
 * is plain text, and a mention is stored as the token `<@memberId>`, never as the name, so a
 * renamed member shows their new name. Tasks, Calendar and Chat all parse tokens through these
 * helpers.
 */

export const COMMENT_BODY_MAX_LENGTH = 2000;

/** A run of a comment's text: plain text, or a mention of a member by id. */
export type CommentSegment =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "mention"; readonly memberId: string };

const UUID_PATTERN = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";

/** A fresh global regex each call, as a shared one keeps its `lastIndex` between callers. */
function mentionTokenPattern(): RegExp {
  return new RegExp(`<@(${UUID_PATTERN})>`, "g");
}

/** The token a comment's body stores for a mention of the member. */
export function mentionToken(memberId: string): string {
  return `<@${memberId}>`;
}

/**
 * Splits a comment's body into text and mention segments, in order. Neighbouring text is never
 * split, and only a token holding a well-formed id is a mention; anything else stays text.
 */
export function parseCommentBody(body: string): CommentSegment[] {
  const segments: CommentSegment[] = [];
  let textStart = 0;
  for (const match of body.matchAll(mentionTokenPattern())) {
    if (match.index > textStart) {
      segments.push({ kind: "text", text: body.slice(textStart, match.index) });
    }
    segments.push({ kind: "mention", memberId: match[1]!.toLowerCase() });
    textStart = match.index + match[0].length;
  }
  if (textStart < body.length) segments.push({ kind: "text", text: body.slice(textStart) });
  return segments;
}

/** Joins segments into a comment's body, each mention as its token. */
export function serializeCommentBody(segments: readonly CommentSegment[]): string {
  return segments
    .map((segment) => (segment.kind === "text" ? segment.text : mentionToken(segment.memberId)))
    .join("");
}

/** The ids of the members a comment's body mentions, each once, in the order first mentioned. */
export function mentionedMemberIds(body: string): string[] {
  const memberIds = parseCommentBody(body).flatMap((segment) =>
    segment.kind === "mention" ? [segment.memberId] : [],
  );
  return [...new Set(memberIds)];
}

export const commentBodySchema = z
  .string()
  .trim()
  .min(1)
  .max(COMMENT_BODY_MAX_LENGTH)
  .describe(
    "The comment's plain text, 1–2000 characters once trimmed; a mention is the token `<@memberId>`.",
  );
