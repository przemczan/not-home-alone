# Compose Unstyled for the mobile app

What Compose Unstyled offers, how it maps onto the web design system's 53
components, and whether its styled siblings are usable. Checked 2026-12-15.

## How to read this

- Facts come from the GitHub repo and API, its docs (`docs/pages/*.md`), Maven
  Central and composables.com, read on 2026-12-15. Anything not confirmed is
  marked **unverified**.
- "Our component" is a folder in `packages/design-system/src/components/`.
- Our rules that matter here (`docs/design-system/spec.md` and the design system
  README): controls and tappable rows at least 44 × 44, body text 16, nothing
  under 14, light and dark, Ember focus ring, Lucide icons at stroke 1.75,
  motion off under reduced motion.

## The library today

| Item | Value |
|---|---|
| Repo | `github.com/composablehorizons/compose-unstyled` |
| Latest release | 2.11.0, 2026-12-11 (`com.composables:composeunstyled`) |
| Licence | MIT |
| Targets | Android (minSdk 23), iOS (arm64, simulator arm64), JVM desktop, JS, Wasm |
| Built on | Compose Foundation 1.12.0, Kotlin 2.4.0 (its own build) |
| Material | no dependency; a few behaviours copy Material source, no styling |
| Stars, forks, open issues | 1,284, 62, 13; created 2024-04 |

- **Cadence:** 15 releases from 2.2.0 (2026-05-18) to 2.11.0, about two a month;
  2.0 landed in spring 2026 with a migration guide.
- **Health:** one maintainer. Alex Styl has 1,228 commits; the next human has 3.
  The README accepts bug reports and feature requests only. Active (pushed
  2026-12-12), bus factor of 1.
- **Modular:** each component is its own artifact (`composeunstyled-dialog`,
  `-drawer`, ...); the umbrella `composeunstyled` pulls them all. Each is one
  Kotlin file, so it can be copied into our code if the project stops.
- **Changing API:** 2.11.0 deprecates Bottom Sheet, Modal Bottom Sheet (use
  Drawer) and `defaultComponentInteractiveSize`, all removed in 3.0.
- **Open issues worth noting:** Drawer dismissed by Back with the keyboard open
  on Android 14+; Dialog back handler; text selection with HeliBoard in an email
  field; requests for Toast and Combobox.

### Components

| Unstyled primitive | What it gives |
|---|---|
| Button | clickable with semantics, focus, indication |
| Checkbox, TriStateCheckbox | toggle semantics, mixed state |
| RadioGroup | grouped radios, arrow keys |
| ToggleSwitch | switch semantics and thumb |
| TextField | state-based input, placeholder, transformations |
| Slider | value, steps, keyboard |
| Dialog, Modal | modal focus, outside-click, Back and Escape dismiss, `paneTitle` |
| Drawer | edge panel, snap points (closed, peek, expanded), modal or in place; replaces Bottom Sheet |
| DropdownMenu | anchored menu, arrow keys, Home, End, Escape |
| TabGroup | tab list and panels, automatic or manual activation |
| Disclosure | expand and collapse |
| Tooltip | focus, hover and long-press triggers; announced to screen readers |
| Progress | determinate and indeterminate indicator |
| Scrollbars, Separators, Icon, Avatar (painter plus fallback) | small helpers |
| Portal, Stack, Outline, FocusRing, ColoredIndication, EscapeHandler | building blocks |
| Window breakpoints, container size | responsive layout helpers |

No Toast, Combobox, Select, date or time picker, list or table, chip or
segmented control.

### Theming

- `buildThemeV2 { }` returns a composable that wraps the app. It has no built-in
  colours, type or shapes: the theme holds only what we put in.
- Two ways to add values: **Theme Properties** (named tokens, can animate) and
  **Strongly Typed Themes** (`provide(AppColors(...))`, read with
  `Theme.get<AppColors>()`; new in 2.11.0, experimental).
- `colorScheme(ColorScheme.Light) { }` and `Dark` follow the system by default,
  fitting our Auto / Light / Dark rule.
- Content defaults: text colour and style, indication (hover, press, focus),
  text selection colours.
- `packages/design-system/tokens/tokens.json` could generate a Kotlin data class
  per group (colours, member colours, radii, spacing), as `pnpm tokens`
  generates CSS today.

## Accessibility

- The docs say semantics follow the WAI-ARIA patterns and were tested with
  TalkBack; keyboard support is built in (menus, tabs, radios, slider, dialog
  focus). iOS VoiceOver is not claimed: some targets are "less mature".
  **Unverified** on iOS.
- Ours: labels (`accessibilityLabel`, `contentDescription`, `paneTitle`), the 44
  × 44 minimum (the library's helper is deprecated; we write a modifier), font
  scaling, contrast, reduced motion and the focus ring look (`FocusRing` helps).

## Our components against it

"Unstyled" = build on that primitive. "Foundation" = build from Compose
Foundation ourselves. "Library" = needs a third-party library or a lot of work.
"Web only" = probably not needed on a phone, or done another way.

| Our component | Compose Unstyled | Note |
|---|---|---|
| Avatar | Avatar | Unstyled; image loading needs a library (Coil 3 is the usual KMP pick, **unverified**) |
| AvatarStack | none | Foundation over our Avatar |
| Alert (a row with icon and text), Badge, Card, DescriptionList, EmptyState, MessageBubble, PageHeader, ReactionChips, Tag, Timeline, Topbar | none | Foundation |
| Breadcrumbs, Pagination | none | Web only: phones use the back stack and load more on scroll |
| Button, IconButton | Button | Unstyled |
| CalendarView | none | Library: month and week grids (e.g. kizitonwose Calendar, KMP support **unverified**) or our own |
| Checkbox | Checkbox, TriStateCheckbox | Unstyled |
| CodeInput | TextField | Unstyled TextField plus our cell layout |
| Combobox | none | Foundation: TextField plus an anchored list (DropdownMenu does not filter) |
| CommentList, MentionText | none | Foundation: a lazy list; annotated text |
| CopyField | TextField | Unstyled plus the clipboard API |
| DataTable | none | Foundation; on phones rows become list items |
| Dialog, Disclosure | Dialog, Disclosure | Unstyled |
| Drawer | Drawer | Unstyled; also the bottom sheet |
| DropZone | none | Web only: the system photo and file pickers instead |
| Field | none | Foundation: label, hint, error around a control |
| Icon | Icon | Unstyled plus Lucide as vectors (Composables ships `icons-lucide`, **unverified**) |
| ImageViewer | none | Library: zoom, pan, swipe (e.g. Telephoto, KMP support **unverified**) |
| Input, Textarea | TextField | Unstyled |
| MarkdownEditor | none | Library or our own: KMP Markdown renderers exist; no mature editor found |
| MentionInput, MentionTextarea | TextField | Unstyled plus our own suggestion popup and ranges; the textarea is multi-line |
| Menu | DropdownMenu | Unstyled |
| MessageAttachment | none | Foundation plus image loading |
| PasswordInput | TextField | Unstyled with an output transformation |
| ProgressBar | Progress | Unstyled |
| QrCodePanel | none | Library for QR drawing, if 2FA setup is on the phone at all |
| Radio | RadioGroup | Unstyled |
| ReactionPicker | DropdownMenu or Drawer | Unstyled panel, our own grid |
| SegmentedControl | RadioGroup or TabGroup | Unstyled semantics, our look |
| Select, SelectMenu | DropdownMenu | Unstyled; a phone may show options in a Drawer; type-ahead is ours |
| Sidebar | Drawer | Unstyled; on phones a bottom bar is Foundation |
| Switch, Tabs | ToggleSwitch, TabGroup | Unstyled |
| Toast | none | Foundation: our own host and queue (an open issue asks for it) |
| Tooltip | Tooltip | Unstyled; long-press on touch |
| UploadQueue | Progress | Unstyled Progress in our own rows |

Count: 27 build on an Unstyled primitive, 19 are Foundation work, 4 need a
library or a large build (CalendarView, ImageViewer, MarkdownEditor,
QrCodePanel) and 3 are web only (Breadcrumbs, DropZone, Pagination).

## Composables UI and the paid kits

| Product | What | Licence | Status |
|---|---|---|---|
| Composables UI | styled components on Unstyled, Gradle dependency or copy-paste | MIT | 0.2.0 (2026-07-05), started 2026-05, 132 stars |
| Composables One | earlier styled kit sold as a zip (2025-09) | paid | `/ui-kit` now shows Composables UI; still sold is **unverified** |
| Templates, screens, "Pro" components on composables.com | app templates, a calendar, chat bubble, etc. | source-available, paid for commercial use (terms dated 2026-10-31) | not open source |

- Composables UI has about 20 components: AlertDialog, BottomSheet, Button,
  Checkbox, Disclosure, DropdownMenu, Icon, NavigationBar, Progress, RadioGroup,
  Scrollbars, Separators, Slider, Switch, Tabs, Text, TextField, Toolbar,
  Tooltip, TriStateCheckbox.
- **Not as they are.** Its look is its own ("intentionally boring"), not ours
  (Ember, 44 px controls, our radii, Geist, member colours), and it is 0.x.
  Restyling it costs about as much as styling Unstyled.
- **As reading material, yes.** MIT lets us copy a file and change it, keeping
  the notice. Read NavigationBar and Toolbar before we write our bottom bar and
  Topbar.
- **The paid materials: no.** Their licence is not free software, so they are
  out of an F-Droid build (see [f-droid.md](f-droid.md)) and a public repo, and
  redistribution as a kit is forbidden.

## Alternatives

| Option | For | Against |
|---|---|---|
| Material 3, restyled | most complete set (date picker, snackbar, search, chips); best tested | fights our look at every turn: ripples, sizes, shapes, colour roles; theming covers colour and type, not structure |
| Foundation only | no third-party UI dependency; full control | we write menus, dialogs, sheets, focus and semantics ourselves: the hard, easy-to-get-wrong parts |
| Compose Unstyled | behaviour and semantics done, look is ours, KMP, MIT | one maintainer, API still moving, fewer components than Material |
| Material 3 on Unstyled (`material-3-compose-unstyled`, same author, MIT) | Material on the Unstyled base | Material look; last pushed 2026-05 |

No other headless Compose Multiplatform library of similar scope turned up in
one search on 2026-12-15 (**unverified** beyond that). We can mix: Material 3's
date and time pickers, restyled, could sit next to Unstyled.

## What this means for NotHomeAlone

- **Recommendation:** build the mobile design system on Compose Unstyled 2.11.x,
  with our own theme from `tokens.json`, and Compose Foundation for the rest:
  our look on behaviour we did not have to write, as on the web.
- Use the Strongly Typed theme (`provide()` with data classes) generated from
  our tokens; keep light and dark in `colorScheme { }`.
- Write our own 44 × 44 modifier; use Drawer, not Bottom Sheet; pin the version
  and read each changelog, as 3.0 will remove things.
- Hedge the single maintainer: if the project stalls we copy the files we use
  into our repo (MIT).
- Do not use Composables UI as it is, nor paid composables.com material; read
  its source for ideas.
- Plan libraries (licence and KMP checked first) for the calendar grid, image
  viewer, Markdown rendering, image loading and QR drawing; the Markdown editor
  is likely our own.
- Check VoiceOver on iOS before relying on Unstyled there.
- The follow-up design Task starts from the table above, with the three web-only
  rows replaced by phone patterns (back stack, system pickers, load more).
