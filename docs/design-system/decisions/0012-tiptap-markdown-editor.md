# 0012: Tiptap 3 with its Markdown extension for the notes editor

Notes are edited as formatted text in Tiptap 3 and stored as Markdown. The
editor is styled by the design system's classes.

- **Status:** agreed, 2026-12-12, in [Grilling: design system: brand colours, tone, mobile-first and themes](/tasks/fdee8427-0ce5-4e58-9da9-776973b4f1d6).
- **Checked 2026-12-13:** `@tiptap/markdown` 3.35.2 is MIT and a stable release, no longer beta, so Tiptap stays; built as `MarkdownEditor` and `MarkdownView`.

## Context

Notes are Markdown text ([product 0007](../../product/decisions/0007-notes-scope.md)).
Checklist items are rows of their own, not Markdown
([notes 0003](../../notes/decisions/0003-version-check-on-save.md)). The
[library research](../research/calendar-and-editor-libraries.md#markdown-editor)
compared Tiptap 3, Milkdown, CodeMirror 6 and a plain textarea with a
preview.

## Decision

- **Tiptap 3** with the official **`@tiptap/markdown`** extension. Members
  see formatted text, and the note is stored as Markdown.
- **Only what Markdown can store:** headings, bold, italic, lists, links and
  quotes.
- A small **formatting toolbar** sits above the phone keyboard.
- **Headless:** the editor is styled by the design system's classes and
  wrapped in a design system component.
- A note being read is rendered from Markdown by the same parser and
  sanitised.
- **Checked when notes are built:** the Markdown extension's licence and
  stability (it was in beta when researched). CodeMirror 6 is the fallback.

## Reasons

- A child or grandparent never sees `**` or `#`.
- Being headless, it takes the design system's look and passes its lint
  rules, while Markdown stays the stored format.
- It is actively maintained and edits natively on phones.

## Alternatives rejected

- **CodeMirror 6:** small and good on touch, but shows Markdown source.
- **A plain textarea with a toolbar and a preview:** the smallest, but shows
  Markdown source too.
- **Milkdown:** Markdown-native, but its ready UI brings its own look and a
  larger bundle.
