# Design system spec

NotHomeAlone's design system: a one-time copy of not-unreachable's, with its
Ember accent, a warm tone, phone-first layout, touch sizes, member colours and
a bottom bar, plain-text [comments](#comments) with @mentions, and its own
[logo](#logo).

The redesign rebuilds the components on shadcn/ui and Radix
([0015](decisions/0015-redesign-direction.md)). The
[redesign mockup](research/redesign-direction.html) shows every rule below in
light and dark, at 360px and desktop widths.

## Package

- A **one-time copy** of not-unreachable's `packages/design-system`, itself a
  rebranded copy of NotNullSoft Admin's. It is never synced again
  ([0005](decisions/0005-package-and-prefix.md)).
- Named **`@nothomealone/design-system`**, in `packages/design-system`.
- **Renamed with the prefix `nha-`:** lint rules `nha-design-system/*`,
  every custom property `--nha-*`, the ramps included, and the theme key
  `nha-theme` ([0015](decisions/0015-redesign-direction.md)).
- **Brand check:** `scripts/check-brand.ts` fails on not-unreachable's and
  NotNullSoft's names under `apps/`, `packages/` and `deploy/`.
- Everything else carries over as the
  [inventory](research/not-unreachable-design-system.md) describes: tokens,
  semantic aliases, the lint rules, the CSP and no-CDN tests, and the
  branding seam in `src/brand/`.

## Colours

Screens use only the semantic tokens, named as shadcn/ui names them under
the `nha-` prefix; Tailwind maps them without it, as `bg-primary` or
`ring-ring`. The accent is Ember, and every other colour is
not-unreachable's, unchanged ([0001](decisions/0001-ember-accent.md),
[0015](decisions/0015-redesign-direction.md), which maps the old names).

| Token | Light | Dark | Use |
|---|---|---|---|
| `--nha-background` | `#f4f4f2` | `#0f0f0e` | page |
| `--nha-foreground` | `#0f0f0e` | `#f4f4f2` | text |
| `--nha-card` / `--nha-popover` | `#ffffff` | `#181817` | cards, bars, lists, inputs / menus, dialogs, sheets, toasts |
| `--nha-primary` / `-foreground` | `#181817` / `#ffffff` | `#f4f4f2` / `#0f0f0e` | the main button, one per view |
| `--nha-secondary` | `#e9e9e6` | `#262624` | soft fills: segmented track, icon tiles, skeletons |
| `--nha-muted` | `#f4f4f2` | `#0a0a09` | sunken areas, disabled fields |
| `--nha-muted-foreground` | `#50504c` | `#b1b1ab` | descriptions, tab labels, nav |
| `--nha-subtle-foreground` | `#6b6b66` | `#8a8a84` | help text, placeholders, times |
| `--nha-accent` / `-pressed` | `#f4f4f2` / `#e9e9e6` | `#262624` / `#3a3a37` | hover and pressed fill of ghost and outline buttons, rows, menu items |
| `--nha-destructive` | `#c8102e` | `#c8102e` | delete buttons |
| `--nha-destructive-text` | `#8e0b20` | `#ff8a97` | error text and a field's error edge |
| `--nha-border` | `#dededa` | `#262624` | card edges and dividers |
| `--nha-border-strong` | `#d1d1cc` | `#3a3a37` | outline button and chip edges, a clickable card's hover edge |
| `--nha-input` | `#8a8a84` | `#6b6b66` | field, checkbox and switch edges (3:1) |
| `--nha-ring` | `#f23d0f` (ember-500) | `#f23d0f` | the focus ring |
| `--nha-brand` / `-foreground` | `#cc2f07` (ember-600) / `#ffffff` | the same | sign-in button, checked box, today, count badges (5.28:1) |
| `--nha-brand-subtle` / `-foreground` | `#fff2ed` / `#9e2406` | `rgba(242, 61, 15, 0.16)` / `#ff9370` | selected rows and chips, brand badge |
| `--nha-indicator` | `#f23d0f` | `#f23d0f` | active tab line, active nav icon, switch on, unread dot; never behind text |

- Ember is `brand`, `indicator` and `ring`, never `accent`: shadcn/ui's
  `accent` is the neutral hover fill.
- The status colours (success, warning, info), each with `-subtle` and
  `-foreground`, and the full ramps are not-unreachable's, unchanged
  ([inventory](research/not-unreachable-design-system.md#tokens)).
- Every text and control colour above passes WCAG AA on its background;
  `--nha-border` is a decorative hairline, never a control's only edge. The
  ratios are in the [redesign mockup](research/redesign-direction.html#tokens).

## Tokens

- **Corners:** one scale, `radius-xs` 6, `-sm` 8, `-md` 12, `-lg` 16, `-xl`
  20 and `-full`. Controls 12, rows and menu items 8, cards and toasts 16,
  dialogs and phone sheet tops 20, badges and avatars full. An element
  within 8px of its container's corner takes the container's radius minus the
  gap; one flush with a bordered parent, the radius minus 1px.
- **Elevation:** `shadow-xs` buttons and fields, `shadow-sm` cards,
  `shadow-md` menus, toasts and a clickable card's hover, `shadow-lg` dialogs
  and sheets. The overlay is `--nha-overlay` over the page blurred by
  `--nha-overlay-blur` (8px, `backdrop-blur-overlay`).
- **Motion:** durations `instant` 80, `fast` 120, `base` 200, `slow` 280 and
  `exit` 150ms; easings `ease-out` (entrances), `ease-in` (exits),
  `ease-in-out` and `ease-sheet`; `press-scale` 0.97. Motion's springs:
  `snappy` (stiffness 520, damping 36) for indicators and knobs, `gentle`
  (320, 32) for lists making room.
- **Sizes:** control and row 44, relaxed row 52, app bar 56, tab bar 48,
  bottom bar 64, side bar 240; field widths `field-xs` 112, `-sm` 144,
  `-md` 176, `-lg` 272; `form-max` 560, `content-narrow` 720,
  `content-max` 1440.

## Themes

- Light and dark. Each device follows the system setting until someone picks
  **Auto / Light / Dark** on it, kept in `localStorage` under `nha-theme`
  ([0004](decisions/0004-light-and-dark-themes.md)).
- not-unreachable's `useTheme` and `applyInitialTheme()` carry over, so
  there is no flash before the first render.

## Tone and look

- **Warm and plain:** friendly, full sentences that say what happened and
  what to do next. Sentence case, verb + object buttons, confirm titles as
  questions, past-tense toasts
  ([0002](decisions/0002-warm-plain-tone.md)).
- **No exclamation marks**, except the "Done!" a child sees on finishing a
  task.
- **Emoji:** members use them anywhere they write. Chat reactions are emoji:
  six quick ones plus a fuller set, drawn by the device's own emoji font.
  The app's own text and labels carry none
  ([0009](decisions/0009-emoji.md)).
- **Corners:** soft, on one scale ([Tokens](#tokens)): controls 12px, cards
  16px, dialogs and phone sheets 20px at the top, badges as pills
  ([0015](decisions/0015-redesign-direction.md)).
- **Font:** Geist and Geist Mono, self-hosted, as the whole files of the `geist`
  npm package: a cut-down copy lacks the Polish letters.

## Layout

- **Mobile-first:** base styles are the phone's, and wider layouts are added
  with `min-width` breakpoints only
  ([0003](decisions/0003-mobile-first.md)).

| Width | Layout |
|---|---|
| under 768px | phone: bottom bar, 16px page padding, safe areas respected |
| from 768px (`md`) | side bar instead of the bottom bar |
| from 1024px (`lg`) | wider content, up to `--nha-content-max` |

- Every screen is designed and tested at **360px** wide first; end-to-end
  tests run at a phone viewport as well as a desktop one.

## Page layout

Every screen uses one layout, and its header never moves
([0015](decisions/0015-redesign-direction.md),
[mockup](research/redesign-direction.html#layout)).

- **Phone, under 768px:** the 56px app bar sticks at the top
  ([Header](#header)). Under it, a 44px title row that scrolls away, with
  the page's actions on its right, then the 48px tab bar, which sticks under
  the app bar. The bottom bar is 64px plus the safe area. Page padding 16px.
- **From 768px:** the 240px side bar and no top bar. The page header (title
  row and tab bar) is the first thing in the content and sticks as it
  scrolls. Page padding 32px.
- **Title:** one line, truncated, never wrapped. A description sits under it
  only on a page without tabs.
- **Tabs:** a fixed 48px bar. A tab's title and description open its content
  as a section intro, under the tabs, so no description moves them. Labels are
  weight 500, the selected one 600.
- **Tabs that don't fit:** the bar never scrolls sideways. It shows the tabs
  that fit, in order, and ends with **More**, a menu of the rest under the
  button at every width. When the current tab is inside, the button shows its
  name, cut at 160px, with the `indicator` line, and the menu ticks it
  ([0019](decisions/0019-tabs-that-do-not-fit.md),
  [mockup](research/tabs-overflow.html)).
- **Content:** grouped in cards (16px radius, a 1px border, `shadow-sm`) or
  titled sections, 16px apart. No card in a card: a hairline divides it
  instead. Forms and settings are 720px wide at most; lists and calendars go
  up to `--nha-content-max`.
- **Empty, loading and error** sit where the content would be, in the same
  card, so nothing jumps when data arrives:
  - Empty: an icon, a title, one sentence and the action that fills it.
  - Loading: skeletons the size of the rows to come; after 10 seconds, a line
    saying it is taking longer.
  - Error: an `Alert` saying what failed and what to do, and "Try again".
- **Components:**
  - `PageLayout` frames every page: its `header` and the content groups,
    16px apart. `wide` (`content-max`), the default, for every page and
    its forms ([0016](decisions/0016-one-page-width.md)), `width="narrow"`
    (`content-narrow`, 720px) only for a short message page such as an
    error or "not allowed", and `fill` for split views such as Chat: the
    height left, with panes that scroll on their own. Under 1024px it runs
    edge to edge, without the page padding; from 1024px it keeps the page
    padding and its `width` like any page, and the split view is framed as
    a Card (`rounded-lg`, `border`, `shadow-sm`), its panes rounding their
    own corners so nothing that overflows them, such as the @mentions list,
    is cut off ([research](research/chat-width.html)). A page about one thing,
    such as a task, may put its facts in a side column from 1024px:
    `lg:grid-cols-with-aside`, the content beside a `--nha-aside-width`
    (328px) aside, one column below in reading order.
  - `PageHeader` is the title row (`title`, `actions`, and `back`, a 44px
    icon-only back link named by where it leads, at the start of the row so
    the `h1` sits on the same line on every page) and the 48px tab bar, fed
    by its `children`. With tabs its
    `description` renders under the tab bar. A page about one person or
    thing puts its picture in `leading` (beside the title) and who it is in
    `details` (under the title, above the tabs), the same on every tab.
  - `Section` is a titled group: an `h2`, an optional description and
    actions. A Section that follows another sits 32px from it, so titled
    groups read as separate. `Card` is the box; a Card inside a Card draws a
    hairline.
  - `EmptyState`, `LoadingState` (`rows` of skeletons, a `slowMessage` after
    10 seconds) and `ErrorState` (`onRetry` with `retryLabel`) fill the
    content card's slot.

## Interaction states

Every control has rest, hover, focus-visible, pressed, disabled and, where it
applies, selected states, shown side by side in the
[mockup](research/redesign-direction.html#states).

- **Pointer:** `cursor: pointer` on everything clickable, rows, cards, chips
  and tabs included; `not-allowed` and 50% opacity when disabled.
- **Hover** (only under `@media (hover: hover)`, so phones keep no stuck
  hover): the `accent` fill on ghost and outline buttons, rows, menu items and
  chips; solid buttons step to their `-hover` token; a field's edge darkens to
  `muted-foreground`; a clickable card gets `border-strong` and `shadow-md`.
  Colour changes take `duration-fast` with `ease-out`.
- **Focus-visible:** a 2px solid `ring` outline, 2px outside the element;
  inset by 2px on tabs, and where a scroll container would clip it (rows, nav). A
  field being typed in has the Ember edge and a 3px `ring-halo`. Focus
  rings are never removed, and focusable things never sit in
  `overflow: hidden`.
- **Pressed:** buttons and chips scale to `press-scale` in
  `duration-instant`; fills step to `-pressed`. Long rows and cards take the
  pressed fill or 0.99, not 0.97.
- **Selected:** tabs in `foreground` with a 2px `indicator` line; rows and
  chips on `brand-subtle` with a tick or a line, never colour alone.
- **Subtle text on a state fill** steps up to `muted-foreground`, since
  `subtle-foreground` falls under 4.5:1 there in dark.
- **Micro-interactions:**

| Interaction | What moves | Timing | Built with |
|---|---|---|---|
| Tab change | the indicator slides | spring `snappy` | Motion `layoutId` |
| Switch, checkbox | knob slides, tick fades | `base`, `fast`, `ease-out` | CSS |
| List item enter | fades in from 8px below; the list makes room | `base`, `ease-out` | Motion `AnimatePresence` and `layout` |
| List item exit | fades, height to 0 | `exit`, `ease-in` | Motion `AnimatePresence` |
| Dialog | overlay fades; panel scales 0.96 → 1 | `base` in, `exit` out | Radix Dialog, CSS `data-state` |
| Sheet | slides up; drag to close | `slow` in, `base` out, `ease-sheet` | Vaul |
| Menu, popover | fades and scales 0.98 → 1 from the trigger | `fast` | Radix, CSS `data-state` |
| Toast | rises 16px and fades; swipe to dismiss | `slow` in, `exit` out | Sonner |

- **Reduced motion:** everything that moves becomes a `fast` fade, and nothing
  scales.

## Forms

One pattern for every form
([mockup](research/redesign-direction.html#forms), the event form).

- **Where a form opens:**
  - A **Dialog** from 768px, `form-max` (560px) wide, centred.
  - A **Vaul bottom sheet** under 768px, up to 92% of the height, closed by a
    drag or ✕.
  - **Inline** only for frequent, one-field actions: adding a shopping item,
    sending a chat message or a comment. Enter submits and the field stays
    focused.
  - **Its own page** for settings, where each card saves on its own.
  - **A full page** only for a note's editor, new or edited, since the
    Markdown editor needs the room. Its actions sit in a sticky footer at
    the page's foot: Cancel and the primary on the right, what isn't saved
    on the left. Under 768px the footer takes the bottom bar's place while
    something new is made. Leaving with changes asks first.
- **Fields:** the label above (14px, medium), "(optional)" instead of
  asterisks, help under the field (14px), which an error replaces.
- **Widths** follow the content: number `field-xs`, time `field-sm`, date and
  short selects `field-md`, long selects `field-lg`, free text full width up
  to `form-max`. Date and time share a row, at 360px too.
- **Groups:** a `fieldset` with a 16px legend (such as When, Details, Who),
  24px apart with a hairline above each; 16px between fields, 8px between
  fields on one row. A switch that changes its group comes first in it.
- **Validation:** a field is checked when it loses focus, once changed; a
  shown error clears as soon as the value is right. Submit checks everything
  and moves focus to the first error. A server error is an `Alert` above the
  actions. Errors say what to do: "The event can't end before it starts."
- **Actions:** the primary on the right, Cancel to its left, a destructive
  action on the far left. A dialog's footer sits under a hairline and stays
  in view while the body scrolls; a sheet's footer is sticky, above the
  keyboard and home indicator, with the primary wider. The primary says what
  happens ("Add event", "Save changes", never "Make the event"); while saving
  it shows a spinner and the form is read-only.
- **Components:**
  - `FormDialog` opens a form: a Dialog from 768px, a Vaul sheet below. It
    holds one `<form>`, takes `primary` ({label, loading, variant}),
    `cancelLabel`, `destructive`, `error` and `onSubmit`, moves focus to the
    first `aria-invalid` field after a submit, and is read-only while saving.
    `variant: "danger"` is for a form whose submit is itself the destructive
    answer, such as "Turn down".
  - `Field` takes `width` (`xs`, `sm`, `md`, `lg`, `full`) and an `optional`
    marker.
  - `FieldGroup` is a `fieldset` with its legend; `FieldRow` puts fields side
    by side, 8px apart, on one row at 360px too.
  - `FormActions` lays out the actions: the server-error `Alert` above, the
    destructive action on the far left, Cancel, then the primary.

## Feedback

- **Toasts (Sonner):** bottom right from 768px; bottom centre on phones,
  above the bottom bar. Three at most, newest on top, dismissed by a swipe
  or ✕. They last 5 seconds, 8 with an action, and pause on hover and focus.
- **Wording:** past tense, naming the thing: "Milk removed from Groceries."
  A form's errors stay in the form; a toast reports only what happened in
  the background.
- **Undo over confirm:** anything that can be undone (a shopping item, a
  message) happens at once and toasts with Undo.
- **Confirm dialog** only for what can't be undone: a centred alert dialog at
  every width, the title as a question ("Delete Swimming lessons?"), the
  consequence in one plain sentence, then Cancel and the destructive verb +
  object ("Delete the event"). Focus starts on Cancel; Escape closes it.

## Sizes

- **Touch target:** at least 44 × 44px for every control and tappable row,
  on every screen. An icon smaller than that gets a 44px hit area
  ([0006](decisions/0006-touch-and-text-sizes.md)).
- **Body text 16px; no text under 14px**, bottom bar labels included.
- So the `--nha-control-*` and `--nha-row-*` size tokens start at 44px, the
  body size `--nha-text-md` (not-unreachable's `--text-md`, 14px) becomes
  16px, and no text token is under 14px.

## Member colours

- Eight colours. A new member gets the first one no member uses (repeating
  past eight); the member, or their parent, changes it in the profile
  ([0007](decisions/0007-member-colours.md)).
- **Custom:** the member may instead pick any colour with a colour picker,
  stored as `#rrggbb` in lowercase beside the member's one of the eight,
  which an older app shows instead ([0007](decisions/0007-member-colours.md)). It is the strong tone; its tint and text
  tone are mixed from it in the sRGB space, the same on the web and the app:

  | Custom colour | Light | Dark |
  |---|---|---|
  | Strong | the picked colour | the picked colour |
  | Tint | 12% picked on `--nha-card` | 25% picked on `--nha-card` |
  | Text | 40% picked on black | 40% picked on white |

  A picked colour is the member's own choice, so it carries no contrast
  guarantee; the mix keeps the initials readable on their tint for most
  colours.
- Shown on the avatar (initials in the text tone on the tint, and a ring in
  the strong tone, around a photo too), on calendar events (tint, text tone
  and a strong bar), on task assignees and in the member filter. Never on
  chat messages.

| Colour | Light: strong / tint / text | Dark: strong / tint / text |
|---|---|---|
| Red | `#d63a3a` / `#fdecec` / `#9e1f1f` | `#f06b6b` / `#432928` / `#ffb3b3` |
| Orange | `#d15a06` / `#fff0e3` / `#8f3c00` | `#f58a3d` / `#442f1f` / `#ffc196` |
| Yellow | `#a77c00` / `#fff6d6` / `#6e5200` | `#e8b43a` / `#42371e` / `#f6d88a` |
| Green | `#2b9149` / `#e6f6ea` / `#1b6331` | `#4cc472` / `#223a29` / `#a3e6b6` |
| Teal | `#0f8a7e` / `#e1f5f2` / `#0a5c55` | `#33bfb0` / `#1d3936` / `#94e2d9` |
| Blue | `#2f6bdb` / `#e8effc` / `#1d4699` | `#6a9bf0` / `#283242` / `#b5cdf8` |
| Violet | `#7c5cd6` / `#f0ebfc` / `#5032a6` | `#a48cf0` / `#342f42` / `#d2c5f8` |
| Pink | `#cc3d88` / `#fcebf4` / `#951d5d` | `#ef75b4` / `#432b36` / `#f9bcdc` |

- Tokens: `--nha-member-<colour>`, `--nha-member-<colour>-subtle` and
  `--nha-member-<colour>-foreground`. The text is at least 4.5:1 on its tint, and the
  strong tone at least 3:1 on the surface, in both themes
  ([brand preview](research/brand-preview.html#members)).

## Navigation

- **Phone:** a bottom bar with **Today, Shopping, Calendar, Chat, More**.
  More opens a bottom sheet with **Tasks, Rewards, Notes, Location, Documents,
  Members, Settings**
  ([0008](decisions/0008-phone-navigation.md)).
- Switched-off modules leave the bar and the sheet. The bar holds Today and
  the first three modules on; More is always there, as Members (and Settings,
  for an admin) are only in its sheet on a phone.
- The avatar menu holds the member's own pages (Profile, Sign-in methods,
  Notifications, Sign-ins, Sessions), the theme and Sign out; never Members
  or Settings.
- Each tab has an icon and a label; the active tab is in Ember (`--nha-indicator`); unread
  counts show as a badge, "99+" above 99, as the bell's.
- **From 768px:** a side bar with Today, every module and Members. Settings, for
  an admin, stays at its bottom, just above the avatar menu, whose button is
  as wide as the side bar's items.

## Header

- **Under 768px:** the app bar holds the mark and the family name, or the
  [full logo](#logo) without one, the bell and the avatar menu. **From 768px**
  there is no top bar: the same logo or name and the bell top the side bar,
  and the avatar menu sits at its foot
  ([0015](decisions/0015-redesign-direction.md)). Signed-out pages keep the
  app bar at every width and have no side bar.
- For a signed-in member, the notifications bell sits before the avatar menu:
  an `IconButton` with the `bell` icon, linking to `/notifications`.
- An accent `Badge` shows the unread count, "99+" above 99, and nothing at zero.
- The accessible name carries the count, such as "Notifications, 3 unread".

## Family name screens

- **Header:** the mark, then the family name, or the full logo without one,
  and the member's avatar on the right
  ([0010](decisions/0010-family-name-screens.md),
  [product 0016](../product/decisions/0016-family-name.md)).
- **Today:** the date, a greeting to the member by display name, then the
  modules' Today cards in navigation order, in a grid of one column and two
  from `lg`, then a link card for each visible module without a card. A card
  is a Card with padding none: a header that links to the module, with the
  module's icon, then rows styled like the calendar's day and birthday rows,
  and loading, empty and error states
  ([modules](../modules/spec.md#today-cards)).
- **Settings › Family** (admins): one page with Family name (optional) and
  Time zone, and "Save changes".
- **Set-up:** one "Your family" step with both fields; the time zone is taken
  from the device, to be checked.

## Libraries

- **Components:** [shadcn/ui](https://ui.shadcn.com) components copied into
  `packages/design-system` and restyled to the `--nha-*` tokens, on
  **Radix** primitives for behaviour and accessibility. Screens import the
  package's components, never Radix directly
  ([0015](decisions/0015-redesign-direction.md)).
- **Motion** for tab indicators, list enter and exit, and layout changes, with
  the package's springs; CSS transitions for colour and press.
- **Sonner** for toasts, through the package's `Toaster` and `toast` helpers.
- **Vaul** for phone bottom sheets, under the package's `Drawer`; from 768px
  the same forms open in Radix's Dialog.
- **Calendar views:** FullCalendar 7, standard MIT packages only, through
  `@fullcalendar/react`. It is restyled to the tokens and wrapped in
  `CalendarView`; screens never import it directly, which the adherence lint
  enforces ([0011](decisions/0011-fullcalendar-views.md), as built in
  [calendar 0009](../calendar/decisions/0009-calendar-views-as-built.md)).
  An event with an `outsideCalendar` is outlined instead of filled, with the
  `rss` icon and that calendar's name; the compact month marks it with a hollow
  square instead of a dot.
- **Shown or hidden:** `Tag` with `kind="visibility"` is a chip that shows or
  hides something: a hollow square in its colour while shown, a dashed edge and
  a crossed-out eye while hidden. The ink-filled look stays for picked chips.
- **Licence check (2026-12-14):** `@fullcalendar/react` 7.1.5, its
  `@fullcalendar/core` and `@full-ui/headless-calendar`, and the peer
  `temporal-polyfill` 1.0.9 are all MIT. Only the `/daygrid`, `/timegrid`,
  `/list` and `/interaction` plugins are used, with no theme, locale file or
  scheduler package.
- **Markdown editor:** Tiptap 3 with `@tiptap/markdown`, wrapped in
  `MarkdownEditor` (editing) and `MarkdownView` (reading). Members see
  formatted text, the value is Markdown, and only what Markdown can store is
  offered: headings, bold, italic, lists, quotes and links. Screens never
  import Tiptap, ProseMirror or marked directly
  ([0012](decisions/0012-tiptap-markdown-editor.md)).
- **Licence and stability check (2026-12-13):** `@tiptap/markdown` 3.35.2 is
  MIT and a stable release (`latest`, no longer beta), as are the other
  `@tiptap/*` packages used.
- The comparison is in
  [calendar-and-editor-libraries.md](research/calendar-and-editor-libraries.md).

## Comments

- **Plain text, not the notes editor:** a comment is typed in a textarea and
  shown as typed, line breaks kept, with no Markdown and no clickable links
  ([0014](decisions/0014-comments-and-mentions.md)).
- **Mentions** are stored as `<@memberId>` tokens, never names, through the
  helpers in `packages/contracts`. A renamed member shows their new name, a
  removed one their name marked removed, an unknown id a fallback label.
- **Components:** `CommentList` (the comments oldest first, each with the
  author's avatar in their member colour, their name, the time, the text and
  mentions as accent-tinted `@Name` marks, and a delete button where allowed) and
  `MentionInput` (a textarea that offers members after `@`, by the
  Combobox's ARIA pattern, and sends with a button or Ctrl/Cmd+Enter). Both
  work on neutral `MentionSegment`s; the web app turns them into tokens and
  back. Tasks and Calendar use them.
- Comments are never edited, only deleted, and are listed with no paging.

## Links between modules

- **`ItemLink`:** a link to another module's item
  ([modules 0017](../modules/decisions/0017-links-as-built.md)). Props:
  `state` (`available`, `switched-off` or `not-available`), `title`,
  `moduleName`, `href`, `icon` (`link` by default), `renderLink` and
  `labels`.
  - **Available:** a chip like `MessageAttachment`'s file chip: an icon tile,
    the title, or "Untitled" when it has none, the module's name as a caption
    under it, and a chevron. The whole chip is one focusable link;
    `renderLink` hands it to the router's link, as `Tabs` does.
  - **Switched off:** the `power` icon and "*Module* is switched off".
  - **Not available:** the `lock` icon and "Not available".
  - The last two are muted plain text in a dashed border, with no title and
    no link, and can't be focused.
- On the web, `ModuleLink` (`apps/web/src/shell/module-link.tsx`) turns a
  resolved link into an `ItemLink` with translated texts and the router's
  `Link`; `useModuleLinkLabel` gives the same link as one line, for reply quotes
  and the pin bar.

## Chat

- **Layout:** the conversation list beside the open conversation from 768px,
  a `PageLayout` with `fill`. From 1024px the split view sits within the
  common width (`content-max`), framed as a Card under the PageHeader;
  between 768px and 1024px it runs edge to edge. On a phone the list and a
  conversation each take the whole screen.
- **`ChatMessage`:** one chat message, in one column at every width as in
  Slack ([0017](decisions/0017-chat-messages-in-one-column.md)), plain text
  with line breaks kept. The message area of a conversation sits on
  `--nha-card`.
  - Every message, the member's own included, shows the sender's `Avatar`
    (`md`, 32px, under 768px; `lg`, 40px, from it), their name in semibold and
    the time in mono, then the content as wide as the pane. No bubble.
  - The member's own name is in `--nha-brand-subtle-foreground`; everyone
    else's in `--nha-foreground`. Only the avatar carries the member colour
    ([0007](decisions/0007-member-colours.md)).
  - One member's messages within 5 minutes share one header (`grouped`); the
    others show their time in the avatar's place on hover, focus or a tap.
  - A message that mentions the member (`mentionsViewer`) takes
    `--nha-brand-subtle` across the row, with a 3px `--nha-indicator` bar at
    its edge.
  - On hover or focus the row takes `--nha-row-hover`, and its toolbar floats
    over its top right: three quick reactions (the member's own marked as in
    the `ReactionPicker`), More reactions, Reply and the message's menu. On a
    phone a long press opens them in a sheet.
  - "edited" after the text; "Pinned" with a pin mark by the time; a deleted
    message shows "Message deleted", muted, with no text and no "edited".
  - Optional `quote` (a `MessageQuote`), `attachments`, `poll` (a `Poll`),
    `reactions` (`ReactionChips`) and `highlighted` (a ring, briefly, on a message jumped
    to).
- **`MessageQuote`:** the message a reply answers: its author and the start of
  its text, or "Message deleted", behind a 3px `--nha-border-strong` bar.
  Mentions in it show as `@Name`.
- **`Poll`:** the card of a poll, in a message's `poll` slot between the text
  and the reactions. The message's text is the question, in semibold, and names
  the card's group. At most 480px wide, `rounded-lg`, a 1px `--nha-border` and
  `shadow-xs`. It holds no data: the caller gives it every text, and an
  `action` for its foot.
  - **Head:** `chart-bar-decreasing` and the kind of poll, or `lock` and
    "Poll closed".
  - **Option:** a full-width row at least 52px tall: its text, which wraps,
    who voted as an `AvatarStack` (up to three, or two and "+N"), the count,
    and a `md` `ProgressBar` of its share of the members who voted. Options
    never change places.
  - **Voting:** with `onToggle` each row is a button with `aria-pressed` and a
    circle, or a box when several can be chosen. It isn't a radio, since a
    second tap takes the vote back. The member's own has its control and bar in
    `--nha-indicator`; the other bars are neutral. The focus ring is inside
    the row.
  - **Read only:** without `onToggle`, and once closed, the rows aren't
    buttons, and have no control and no hover. Screen readers read each row's
    full name ("Pizza, 2 votes: Oskar, Zosia"), never the bar.
  - **Closed:** each winner takes `--nha-success-subtle`, a `circle-check`,
    semibold text and a success bar. The member's own votes are no longer in
    Ember. With no winner there are no ticks.
  - **Foot:** how many voted, a button when `onShowVoters` is given, then the
    `action`.
- **`ReactionChips`:** one chip per emoji with its count; the caller's own are
  marked, and a tap toggles it.
- **`ReactionPicker`:** the six quick emoji first, then the rest in groups
  (smileys, hearts, hands, celebration, everyday), drawn by the device's emoji
  font ([0009](decisions/0009-emoji.md)). A popover from 768 px wide, a
  `Drawer` below.
- **`AvatarStack`:** small overlapping `Avatar`s, at most four, then "+N";
  read as one image named by its label, such as "Seen by Ola, Jan". Under a
  message, the members who read up to it; in a `Poll`, who voted. On a
  winner's row `surface="success"` matches its rings to the row.
- **Days:** the day's name in a pill on a rule. The pill sticks to the top while
  its day scrolls; the rule stays where the day starts, so it never crosses a
  message.
- **New messages:** a rule in `--nha-indicator` with "New messages" at its end,
  above the first message unread when the conversation opened, which it
  scrolls to. It stays until the member leaves the conversation.
- **Unread conversations:** the name in semibold, the others in medium, and an
  accent `Badge` with the count, "99+" above 99.
- **`MentionText`** shows text with its mentions as accent-tinted `@Name`
  marks, the viewer's own stronger, never in a member colour.
  **`MentionTextarea`** is the textarea that offers members after `@`;
  `MentionInput` is built on it, and the chat composer uses it. Its list opens
  under the field by default; `listPlacement="above"` opens it above, as the
  chat composer at the foot of the screen does, so the page never scrolls to
  show it. Comments in Tasks and Calendar keep it under.
- **Composer:** a `Textarea` limited to 4,000 characters and a send
  `IconButton` with the `send` icon, grey (`--nha-secondary`) until there is
  something to send. The reply being written shows inside its card. Enter sends; Shift+Enter starts a new
  line. It is hidden for a member who may not post. A closed direct message
  shows an `Alert` in its place, saying why it takes no new messages.
  Opening a conversation, and the member's own post, scroll the composer
  into view; on a phone `scroll-mb-safe-bottom-bar` keeps it clear of the
  bottom bar.
- **`MessageAttachment`:** a file in a message's `attachments` slot. Props:
  `name`, `url`, `size`, `mediaType`, `kind` (`image`, `video`, `audio` or
  `file`), `thumbnailUrl`, `displayUrl`, `width`, `height`, `onOpen` and
  `labels`.
  - **Image:** with a `thumbnailUrl` and `onOpen`, the thumbnail inline as a
    button named "Open <name>", lazy-loaded. Its `width` and `height` size its
    box to the image's shape before it loads: at most 320px tall, so no wider
    than 320px × width ÷ height nor than its own width, and a narrower message
    shrinks it whole (`max-w-full`), never letterboxed. An image of unknown
    size is capped at `max-h-80`. A press calls `onOpen`. Without a thumbnail
    it is a file chip.
  - **File chip** (`file`, and an image without a thumbnail): the type's icon,
    the name truncated in the middle so the extension stays, the size, and a
    link that downloads it by its name.
  - **Video:** a `<video controls preload="metadata" playsInline>` no wider than
    the message, with the name and a Download link under it; its `displayUrl`,
    the poster frame the server made, is the `poster`.
  - **Audio:** an `<audio controls preload="metadata">` with the same Download
    link.
  - **Fallback:** a video or audio file that fails to play becomes a file chip
    saying "This file can't play here. Download it instead."
  - A message with files and no text shows no empty text line.
- **`ImageViewer`:** a chat image shown large in a modal `Dialog` titled by
  the file's name: the display copy scaled to fit, with the name as its `alt`,
  a secondary "Download original" `ButtonLink` that saves the original by its
  name, and the Dialog's close button. Escape and the backdrop close it, and
  focus returns to the thumbnail. Props: `open`, `name`, `src`,
  `originalUrl`, `onClose`, `labels` and the optional `navigation`, which moves
  among several pictures: previous and next `IconButton`s and the position
  ("2 of 2", announced politely) at the footer's left, and the Left and Right
  arrow keys. The button with nowhere to go is `aria-disabled`, so it keeps
  focus.
- **Attaching:** a `paperclip` `IconButton`, "Attach files", opens a file
  picker for several files; on desktop the page is also a `DropZone`. Chosen
  files upload at once, two at a time, in an `UploadQueue` above the textarea
  with progress, Cancel or Remove, and Retry. A message takes 10 files; the
  rest are dropped with a note. Each failure shows next to its file: the limit
  for 413, "storage nearly full" for 507, else "Upload failed". Send is enabled
  with text or a finished file, and waits for every file to finish or be
  removed.
- **Icons:** `send`, Lucide's `Send`, added to the curated set for the
  composer, `paperclip` for attaching files; `reply` and `smile-plus` for replying and adding a reaction. `pin`
  and `pin-off` were already there. `chart-bar-decreasing` marks a poll.

## Logo

- **Not alone:** a roof over two dots, a grown-up and a child, in Ember on a
  rounded square ([0013](decisions/0013-not-alone-logo.md)), and the name in
  lowercase, "not" in Ember and "homealone" in the text colour
  ([0018](decisions/0018-two-tone-logo.md)).
- The files are in [`logo/`](logo/). `pnpm brand-icons` copies them into the
  package's `src/brand/`.

| File | Shows | Use |
|---|---|---|
| [`nothomealone-logo-light.svg`](logo/nothomealone-logo-light.svg) | the mark and the name, "homealone" in `#0F0F0E` | the full logo on a light background |
| [`nothomealone-logo-dark.svg`](logo/nothomealone-logo-dark.svg) | the mark and the name, "homealone" in `#F4F4F2` | the full logo on a dark background |
| [`nothomealone-icon-light.svg`](logo/nothomealone-icon-light.svg) | the mark on a `#F4F4F2` square | the mark on a light background; the PWA and app icons |
| [`nothomealone-icon-dark.svg`](logo/nothomealone-icon-dark.svg) | the mark on a `#0A0A09` square | the mark on a dark background |

- **The mobile app** keeps the earlier logo for now: `logo-mark-light.svg`,
  `logo-mark-dark.svg`, `logo-full-light.svg` and `logo-full-dark.svg`, with
  the name "NotHomeAlone" in one colour and a `#0f0f0e` dark square. Its
  drawables are made from them, and the mark an iPhone's app switcher shows
  while the app lock is on; nothing else uses them.
- **The web app** draws the logo inline with `<Logo />`, in the files' outlines
  and the tokens' colours (`--nha-muted`, `--nha-indicator`,
  `--nha-foreground`), so it follows the theme picked in the app.
- **The header** shows the full logo when there is no family name, 32px high
  and smaller in proportion where the bar is narrow; with one, the mark at
  32px, then the family name as live text
  ([Family name screens](#family-name-screens)).
- **Favicon:** one `favicon.svg` with both icons' colours, which switches its
  square to the dark colour through `prefers-color-scheme`, as
  not-unreachable's. A browser tab follows the system setting, not the theme
  picked in the app.
- **App icons:** the mark's square fills the icon, and the roof and dots are
  scaled to 75% so they stay inside the launcher's safe zone when it is cut
  to a circle or a squircle.
- **Minimum size:** the mark at 16px (favicon); the full logo at 24px high.
- **Clear space:** a quarter of the mark's height on every side (8px around a
  32px mark), free of text and other shapes.
- **Colours:** only those in the files. Don't recolour, stretch, outline or
  shadow the logo, or set the name in another font.
- The name in the full logo files is drawn as outlines, so the files need no
  font. In the mobile app's files they are outlines of Geist SemiBold (SIL Open
  Font License 1.1).
