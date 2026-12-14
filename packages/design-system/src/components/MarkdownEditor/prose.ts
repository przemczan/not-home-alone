/**
 * The look of formatted Markdown text, the same in MarkdownEditor and MarkdownView. ProseMirror's own
 * stylesheet isn't injected (it would be a `<style>` element), so the white-space handling it needs
 * comes from these classes. Links take the theme's base `a` style.
 */
export const proseClasses = [
  "whitespace-pre-wrap break-words type-body text-foreground outline-none",
  "[&>*+*]:mt-2 [&_li+li]:mt-1",
  "[&_h1]:type-section-title [&_h2]:type-section-title [&_h3]:type-card-title",
  "[&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6",
  "[&_blockquote]:border-0 [&_blockquote]:border-l [&_blockquote]:border-solid [&_blockquote]:border-border-strong [&_blockquote]:pl-4 [&_blockquote]:text-muted-foreground",
];

/**
 * Marks the element holding formatted text. The touch-target check skips the inline links inside
 * it, as WCAG 2.5.8 does for links in running text.
 */
export const proseAttribute = "data-nha-prose";
