/** The most a field holds of a text from outside. */
const OUTSIDE_TEXT_MAX_LENGTH = 500;

/**
 * Control and format characters, such as zero-width spaces, direction marks and tag characters,
 * and variation selectors: what a stranger can hide text with. Tabs and line breaks stay.
 */
const INVISIBLE = /(?![\t\n])[\p{Cc}\p{Cf}\p{Co}\p{Cn}\u{FE00}-\u{FE0F}\u{E0100}-\u{E01EF}]/gu;

/** The start of the text, never splitting a character in two. */
export function startOf(text: string, length: number): string {
  const cut = text.slice(0, length);
  return cut.length < text.length && /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut;
}

/** The start of the text, marked with "…" when there is more. */
export function shortened(text: string, length: number): string {
  return text.length <= length ? text : `${startOf(text, length - 1)}…`;
}

/** A stranger's text as an assistant is given it (docs/integrations/assistants.md#text-from-outside). */
export function outsideText(text: string): string {
  return shortened(text.replaceAll(INVISIBLE, ""), OUTSIDE_TEXT_MAX_LENGTH);
}
