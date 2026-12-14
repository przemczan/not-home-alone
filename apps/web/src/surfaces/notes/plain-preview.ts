/** Marks at a line's start: headings, quotes, list bullets and numbers, task boxes. */
const LINE_MARKS = /^\s*(?:#{1,6}\s+|>\s?|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)*/;
const LINK = /!?\[([^\]]*)\]\([^)]*\)/g;
const EMPHASIS = /(\*\*|\*|~~|`)(\S(?:.*?\S)?)\1/g;
// Underscores inside a word, as in snake_case, aren't emphasis in Markdown.
const UNDERSCORE_EMPHASIS = /(?<!\w)(__|_)(\S(?:.*?\S)?)\1(?!\w)/g;

/**
 * A note's preview as plain text: the server cuts the first characters of its Markdown, so the list
 * drops the syntax (headings, bullets, emphasis, link addresses) and joins the lines.
 */
export function plainPreview(markdown: string): string {
  return markdown
    .split("\n")
    .map((line) =>
      line
        .replace(LINE_MARKS, "")
        .replace(LINK, "$1")
        .replace(EMPHASIS, "$2")
        .replace(UNDERSCORE_EMPHASIS, "$2"),
    )
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .join(" ");
}
