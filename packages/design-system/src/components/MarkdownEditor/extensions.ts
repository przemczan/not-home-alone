import type { AnyExtension } from "@tiptap/core";
import { Markdown } from "@tiptap/markdown";
import { StarterKit } from "@tiptap/starter-kit";

const allowedSchemes = new Set(["http", "https", "mailto"]);
const schemePattern = /^([a-z][a-z\d+.-]*):/i;

/** The address without the ASCII whitespace and control characters a browser ignores in a URL. */
function compactAddress(address: string): string {
  let compact = "";
  for (const character of address) {
    if (character > " " && character !== "\u007f") compact += character;
  }
  return compact;
}

/**
 * True for the link addresses Markdown text may hold: `http:`, `https:`, `mailto:` and relative
 * addresses. Anything else, such as `javascript:` or `data:`, is refused. Characters a browser
 * skips are removed first, so `java\tscript:` is caught too.
 */
export function isAllowedLinkAddress(address: string): boolean {
  const compact = compactAddress(address);
  if (compact === "") return false;
  const scheme = schemePattern.exec(compact)?.[1];
  return scheme === undefined || allowedSchemes.has(scheme.toLowerCase());
}

/**
 * The address a member typed, as a link stores it: trimmed, and with `https://` added to a bare
 * domain such as `example.com`. Relative addresses (`/…`, `./…`, `../…`, `#…`, `?…`) stay as they are.
 */
export function normaliseLinkAddress(address: string): string {
  const trimmed = address.trim();
  if (trimmed === "" || schemePattern.test(trimmed) || /^(?:\/|\.\.?\/|[#?])/.test(trimmed)) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

/**
 * The one extension set of MarkdownEditor and MarkdownView: only what Markdown stores (headings 1–3,
 * bold, italic, both list kinds, quotes, links and line breaks), so the value round-trips. Code,
 * strike, underline and rules are left out, and the drop and gap cursors too, as they write inline
 * styles. The trailing node is left out because it adds an empty paragraph the Markdown never had.
 * A new set is made for each editor, as an extension holds its editor's state.
 */
export function markdownExtensions(): AnyExtension[] {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      code: false,
      codeBlock: false,
      strike: false,
      underline: false,
      horizontalRule: false,
      dropcursor: false,
      gapcursor: false,
      trailingNode: false,
      link: {
        // Links open natively in MarkdownView; while editing, a tap places the cursor instead.
        openOnClick: false,
        autolink: true,
        isAllowedUri: (address) => isAllowedLinkAddress(address),
        HTMLAttributes: { rel: "noopener noreferrer nofollow" },
      },
    }),
    Markdown,
  ];
}
