# 0016: One page width on the web

Every page on the web uses the full content width, `PageLayout`'s default
`wide` (up to `content-max`, 1440px). The narrow 720px column
(`content-narrow`) is kept only for short message pages, such as an error or
"not allowed".

- **Status:** agreed, 2026-12-17, in [Align web UI](/tasks/20201ab0-eb43-421e-87c7-57c4487d065e).

## Context

The spec gave forms and settings the narrow column and every other page the
wide one. Members, Account, Settings, Notifications, a shopping list, New
note, Category order and Calendar feed settings were narrow; Home, Tasks,
Notes, Calendar, Rewards and the rest were wide. The content's width changed
as you moved between menu entries, and inside a module too: Shopping lists
was wide but one list narrow, and New note narrow but editing a note wide.

## Decision

- **Wide everywhere.** Every page, its subpages and full-page forms use
  `PageLayout` without `width`. Fields keep their own widths (`field-*`), and
  a Settings card's fields stop at `form-max`, as free text does in the spec,
  so a form doesn't stretch with the page.
- **Narrow for a message.** A page that only says something, such as
  `PageMessage` or the "not allowed" page, stays a narrow centred column.
- **The form footer** of a full-page form follows the page: its buttons line
  up with the wide column.

## Consequences

- Nothing jumps as you move around the app.
- This replaces the desktop width in
  [shopping list 0005](../../shopping-list/decisions/0005-condensed-list-screen.md).
