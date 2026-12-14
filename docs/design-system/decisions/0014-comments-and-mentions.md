# 0014: Comments as plain text with @mention tokens

Comments are plain text, typed in a textarea, with @mentions stored as
`<@memberId>` tokens. The design system shows and edits them as neutral
segments, through `CommentList` and `MentionInput`.

- **Status:** agreed, 2026-12-13, in [Tasks: comments with @mentions](/tasks/dda84d1b-f2fe-4119-ba97-d87c83cff9a9).

## Context

Tasks get comments with @mentions now, and Calendar events get the same
later ([product 0009](../../product/decisions/0009-tasks-scope.md)).
The design system has one rich editor, Tiptap 3, for notes, which are
formatted text stored as Markdown ([0012](0012-tiptap-markdown-editor.md)).
A comment has no formatting. A mentioned member may later be renamed or
removed from the family, and the server, the web app, Calendar and, later,
Chat all read the same comments.

## Decision

- **Plain text, not Tiptap.** A comment is typed in a textarea and shown as
  it was typed: line breaks are kept, nothing is read as Markdown, and links
  aren't made clickable.
- **Mentions are tokens.** A mention is stored as `<@memberId>`, never as the
  member's name. A renamed member shows their new name, a removed member
  shows their name marked removed, and an unknown id shows a fallback label.
- **One set of token helpers.** The helpers that make, parse and list tokens
  live in `packages/contracts`, so the server, the web app, Calendar and Chat
  read tokens the same way.
- **The design system stays neutral.** `CommentList` and `MentionInput` work
  on `MentionSegment` (`{ kind: "text", text }` or
  `{ kind: "mention", memberId }`) and import nothing from contracts or a
  module. The web app turns segments into tokens and back, and gives each
  mention's label.
- **No editing.** A comment can only be deleted, never edited.
- **Oldest first, no paging.** All of an item's comments are listed, oldest
  first.

## Reasons

- Comments are short notes between family members; formatting would add a
  toolbar and an editor for nothing.
- Plain text with no links shows exactly what was typed, so nothing in a
  comment can look like part of the app.
- Ids don't change when names do, so a stored comment never goes stale.
- Neutral segments keep the design system free of any module's data, so
  Calendar and Chat use the same components.
- Without editing, a mention notification always matches the comment it
  points to.

## Alternatives rejected

- **Tiptap with a mention extension:** the editor of
  [0012](0012-tiptap-markdown-editor.md) can do mentions, but brings a rich
  editor and its bundle to a text box with no formatting.
- **Mentions stored as `@Name`:** reads well in the database, but breaks on
  a rename and can't tell two members with the same name apart.
- **The components taking tokens:** simpler for the web app, but ties the
  design system to the contracts package.
