# Calendar views and Markdown editor: take a library or build

Compares libraries for the calendar's month, week, day and list views and for
the notes' Markdown editor, against building each in the design system. Read
on 2026-12-12. Decided: FullCalendar 7, not building the views
([0011](../decisions/0011-fullcalendar-views.md)), and Tiptap 3
([0012](../decisions/0012-tiptap-markdown-editor.md)).

## What they must fit

- **Views needed:** day, week, month and list, with a filter by member and a
  colour per member ([product 0010](../../product/decisions/0010-calendar-scope.md)).
  Repeats are expanded by the server ([tasks 0002](../../tasks/decisions/0002-recurring-tasks.md)
  uses a small part of RRULE), so a view only draws occurrences it is given.
- **Editor needed:** Markdown text notes; checklist items are rows of their
  own, not Markdown ([notes 0003](../../notes/decisions/0003-version-check-on-save.md)).
  So the editor holds prose: headings, bold, lists, links. Voice and drawing
  wait ([product 0007](../../product/decisions/0007-notes-scope.md)).
- **The design system's rules:** screens style only through tokens, no other
  UI kit, no extra `.css` imports, no arbitrary values, nothing from a CDN, and
  the app runs under a strict CSP
  ([inventory](not-unreachable-design-system.md#lint-and-enforcement)). Any
  library's own stylesheet has to be replaced or wrapped to pass them.
- **Phones and children:** touch first, 44px targets, light and dark themes,
  Polish and English with Monday as the first day.

## Calendar views

| | FullCalendar 7 (standard) | Schedule-X | react-big-calendar | Build in the design system |
|---|---|---|---|---|
| Licence | MIT; the scheduler (resource, timeline) is paid and, since 7, AGPLv3 otherwise | MIT core; premium plugins paid (`@sx-premium`) | MIT | ours |
| Views | day, week, month, list | day, week, month grid; month agenda and list are listed with premium features | day, week, work week, month, agenda | the four we need, nothing else |
| Theming | a theme system with CSS variables and dark variants since 7; its own stylesheet and class names | own CSS and variables | own CSS (or SCSS); restyled by overriding its classes | tokens directly |
| Touch | long-press to drag, tap to select | touch supported | built for mouse; drag on touch is weak | designed for it |
| Accessibility | keyboard and ARIA improved in 7 | basic | known gaps (keyboard, screen readers) | ours to do, tested with the rest |
| React | official `@fullcalendar/react` | official `@schedule-x/react` | React-only | — |
| Maintenance | active, company-backed, 15 years | active, small team | slow, community | ours |

- **FullCalendar** is the mature choice: every view, time-zone handling and
  drag and drop. The cost is a second styling system beside the tokens, and a
  month view built for desktop rather than for a phone.
- **Schedule-X** is lighter and modern, but the free core lacks a clear list
  view and its premium line decides what stays free.
- **react-big-calendar** is free and simple, but weakest on touch and
  accessibility, and moves slowly.
- **Building** four views on tokens is bounded work: month and list are
  grids and lists the design system already knows (Timeline's day groups);
  week and day are a time grid with an overlap layout, the one hard part. Dates
  come from `date-fns` (MIT, tree-shaken) until `Temporal` is in every browser.

**Recommendation: build** the four views in the design system, with
`date-fns`. The calendar is a core screen that must look like the rest on a
phone, follow member colours and pass the same lint and CSP rules; a library
would be restyled almost whole. Drag to move an event is left out at first;
if it is wanted later, FullCalendar is the fallback.

## Markdown editor

| | Tiptap 3 + `@tiptap/markdown` | Milkdown | CodeMirror 6 | Build: textarea + toolbar + preview |
|---|---|---|---|---|
| Licence | MIT core; the Markdown package is new (beta), licence to confirm at build time | MIT | MIT | ours |
| What the member sees | formatted text (WYSIWYG), saved as Markdown | formatted text, Markdown-native | Markdown source, highlighted | Markdown source, then a preview |
| Base | ProseMirror; headless, no stylesheet of its own | ProseMirror + remark; its ready UI ("Crepe") brings its own styling | its own view; styled by a theme object | `<textarea>` |
| Touch and IME | native editing on phones (contenteditable) | as Tiptap; heavier | good touch support; some IME edge cases | native |
| Size | moderate; only the extensions used | larger | small to moderate | smallest |
| Theming | headless: styled with our classes | own theme | theme object from tokens | tokens |
| Maintenance | active, company-backed | active, small team | active, mature | ours |

- A child or grandparent should never see `**` or `#`; that rules out plain
  Markdown source for the default experience (CodeMirror and the textarea).
- **Tiptap** is headless, so it takes the design system's own classes and
  passes the lint rules; it keeps Markdown as the stored format.
- **Milkdown** fits Markdown best in theory, but its ready UI brings its own
  look and a larger bundle.

**Recommendation: Tiptap 3** with the official Markdown extension, limited to
the marks Markdown can store (headings, bold, italic, lists, links, quotes),
with a small toolbar above the phone keyboard. Read notes are rendered by the
same parser (`marked`) and sanitised. Check the Markdown package's licence and
stability when the notes module is built; CodeMirror 6 is the fallback.

## Sources

- FullCalendar: [v7 changelog](https://v7.fullcalendar.io/changelog),
  [licence](https://fullcalendar.io/license), [premium](https://fullcalendar.io/premium),
  [React component](https://fullcalendar.io/docs/react),
  [CSS migration](https://v7.fullcalendar.io/css-migration).
- Schedule-X: [`@schedule-x/react`](https://npmjs.com/package/@schedule-x/react),
  [premium](https://schedule-x.dev/premium).
- react-big-calendar: [README](https://cdn.jsdelivr.net/gh/jquense/react-big-calendar@master/README.md),
  [comparison by Bryntum](https://bryntum.com/blog/react-fullcalendar-vs-big-calendar/).
- Tiptap: [Markdown docs](https://tiptap.dev/docs/editor/markdown),
  [release note](https://tiptap.dev/blog/release-notes/introducing-bidirectional-markdown-support-in-tiptap).
- Milkdown: [repository](https://github.com/Milkdown/milkdown);
  [Strapi's comparison of React Markdown editors](https://strapi.io/blog/top-5-markdown-editors-for-react).
- CodeMirror 6: [Replit on CodeMirror](https://blog.repl.it/codemirror),
  [bundle size thread](https://discuss.codemirror.net/t/minimal-setup-because-by-default-v6-is-50kb-compared-to-v5/4514).
- Bundle sizes are not quoted: they depend on what is imported; measure in the
  web app's build before adopting.
