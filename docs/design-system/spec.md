# Design system spec

NotHomeAlone's design system: a one-time copy of not-unreachable's, with its
Ember accent, a warm tone, phone-first layout, touch sizes, member colours and
a bottom bar, plain-text [comments](#comments) with @mentions, and its own
[logo](#logo).

## Package

- A **one-time copy** of not-unreachable's `packages/design-system`, itself a
  rebranded copy of NotNullSoft Admin's. It is never synced again
  ([0005](decisions/0005-package-and-prefix.md)).
- Named **`@nothomealone/design-system`**, in `packages/design-system`.
- **Renamed with the prefix `nha-`:** lint rules `nha-design-system/*`,
  custom properties `--nha-*`, and the theme key `nha-theme`.
- **Brand check:** `scripts/check-brand.ts` fails on not-unreachable's and
  NotNullSoft's names under `apps/`, `packages/` and `deploy/`.
- Everything else carries over as the
  [inventory](research/not-unreachable-design-system.md) describes: tokens,
  semantic aliases, the lint rules, the CSP and no-CDN tests, and the
  branding seam in `src/brand/`.

## Colours

Screens use only the semantic aliases. The accent is Ember, and every other
colour is not-unreachable's, unchanged
([0001](decisions/0001-ember-accent.md)).

| Alias | Light | Dark | Use |
|---|---|---|---|
| `--accent` | `#f23d0f` (ember-500) | `#f23d0f` | focus ring, active tab, selection |
| `--accent-fill` | `#cc2f07` (ember-600) | `#cc2f07` | filled buttons, own chat bubble, today in the calendar |
| `--fg-on-accent` | `#ffffff` | `#ffffff` | text on the accent fill (5.28:1) |
| `--accent-subtle` | `#fff2ed` (ember-50) | `rgba(242, 61, 15, 0.16)` | selected chip, active tab pill |
| `--accent-subtle-fg` | `#9e2406` (ember-700) | `#ff9370` (ember-300) | text on the subtle accent |
| `--bg` | `#f4f4f2` | `#0f0f0e` | page |
| `--surface` | `#ffffff` | `#181817` | cards, bars, lists |
| `--fg-1` / `--fg-2` / `--fg-3` | `#0f0f0e` / `#50504c` / `#6b6b66` | `#f4f4f2` / `#b1b1ab` / `#8a8a84` | text |
| `--border` / `--border-control` | `#dededa` / `#8a8a84` | `#262624` / `#6b6b66` | dividers / inputs (3:1) |
| `--primary` / `--primary-fg` | `#181817` / `#ffffff` | `#f4f4f2` / `#0f0f0e` | the main button |

- The status colours (success, warning, danger, info) and the full ramps are
  not-unreachable's `tokens.css`, unchanged
  ([inventory](research/not-unreachable-design-system.md#tokens)).
- Every text and control colour above passes WCAG AA on its background;
  `--border` is a decorative hairline, never a control's only edge. The
  ratios are in the [brand preview](research/brand-preview.html#palettes),
  palette A.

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
- **Corners:** `--radius-control` 12px, `--radius-card` 14px; sheets and
  dialogs on phones 20px at the top.
- **Font:** Geist and Geist Mono, self-hosted.

## Layout

- **Mobile-first:** base styles are the phone's, and wider layouts are added
  with `min-width` breakpoints only
  ([0003](decisions/0003-mobile-first.md)).

| Width | Layout |
|---|---|
| under 768px | phone: bottom bar, 16px page padding, safe areas respected |
| from 768px (`md`) | side bar instead of the bottom bar |
| from 1024px (`lg`) | wider content, up to `--content-max` |

- Every screen is designed and tested at **360px** wide first; end-to-end
  tests run at a phone viewport as well as a desktop one.

## Sizes

- **Touch target:** at least 44 × 44px for every control and tappable row,
  on every screen. An icon smaller than that gets a 44px hit area
  ([0006](decisions/0006-touch-and-text-sizes.md)).
- **Body text 16px; no text under 14px**, bottom bar labels included.
- So the `--control-*` and `--row-*` tokens start at 44px, the body size
  behind `--text-body` (not-unreachable's `--text-md`, 14px) becomes 16px, and
  no text token is under 14px.

## Member colours

- Eight colours. A new member gets the first one no member uses (repeating
  past eight); the member, or their parent, changes it in the profile
  ([0007](decisions/0007-member-colours.md)).
- Shown on the avatar (initials in the text tone on the tint, and a ring in
  the strong tone, around a photo too), on calendar events (tint, text tone
  and a strong bar), on task assignees and in the member filter. Never on
  chat bubbles.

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

- Tokens: `--member-<colour>`, `--member-<colour>-subtle` and
  `--member-<colour>-fg`. The text is at least 4.5:1 on its tint, and the
  strong tone at least 3:1 on the surface, in both themes
  ([brand preview](research/brand-preview.html#members)).

## Navigation

- **Phone:** a bottom bar with **Today, Shopping, Calendar, Chat, More**.
  More opens a bottom sheet with **Tasks, Notes, Settings**
  ([0008](decisions/0008-phone-navigation.md)).
- Switched-off modules leave the bar and the sheet. With four or fewer
  modules on, the bar holds Today and every module, More goes, and Settings
  opens from the avatar menu.
- Each tab has an icon and a label; the active tab is in the accent; unread
  counts show as a badge, "99+" above 99, as the bell's.
- **From 768px:** a side bar with every destination.

## Header

- For a signed-in member, the notifications bell sits in the header before the
  avatar menu: an `IconButton` with the `bell` icon, linking to
  `/notifications`.
- An accent `Badge` shows the unread count, "99+" above 99, and nothing at zero.
- The accessible name carries the count, such as "Notifications, 3 unread".

## Family name screens

- **Header:** the logo, then the family name, or "NotHomeAlone" without one,
  and the member's avatar on the right
  ([0010](decisions/0010-family-name-screens.md),
  [product 0016](../product/decisions/0016-family-name.md)).
- **Today:** the date, a greeting to the member by display name, then the
  day's cards.
- **Settings › Family** (admins): one page with Family name (optional) and
  Time zone, and "Save changes".
- **Set-up:** one "Your family" step with both fields; the time zone is taken
  from the device, to be checked.

## Libraries

- **Calendar views:** FullCalendar 7, standard MIT packages only, through
  `@fullcalendar/react`. It is restyled to the tokens and wrapped in
  `CalendarView`; screens never import it directly, which the adherence lint
  enforces ([0011](decisions/0011-fullcalendar-views.md), as built in
  [calendar 0009](../calendar/decisions/0009-calendar-views-as-built.md)).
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

## Chat

- **`MessageBubble`:** one chat message, plain text with line breaks kept.
  - The member's own on the right, in `--accent-fill` with `--fg-on-accent`
    text.
  - Another's on the left, on `--surface` with a `--border` outline, so it
    stands out on the page, with their `Avatar`, name and
    time. Only the avatar carries the member colour; the bubble and name stay
    neutral ([0007](decisions/0007-member-colours.md)).
  - The time in mono, and "edited" beside it for an edited message.
  - A deleted message shows "Message deleted", muted in a dashed outline,
    with no text and no "edited".
  - An actions slot beside the bubble, usually a `Menu` of the message's
    actions.
  - Optional `quote` (a `MessageQuote`), `reactions` (`ReactionChips`),
    `pinned` (a pin mark by the time) and `highlighted` (a ring, briefly, on a message jumped to).
- **`MessageQuote`:** the message a reply answers: its author and the start of
  its text, or "Message deleted". Mentions in it show as `@Name`.
- **`ReactionChips`:** one chip per emoji with its count; the caller's own are
  marked, and a tap toggles it.
- **`ReactionPicker`:** the six quick emoji first, then the rest in groups
  (smileys, hearts, hands, celebration, everyday), drawn by the device's emoji
  font ([0009](decisions/0009-emoji.md)). A popover from 768 px wide, a
  `Drawer` below.
- **`AvatarStack`:** small overlapping `Avatar`s, at most four, then "+N";
  read as one image named by its label, such as "Seen by Ola, Jan". Under a
  message, the members who read up to it.
- **New messages:** a rule in the accent with "New messages" in its middle,
  above the first message unread when the conversation opened, which it
  scrolls to. It stays until the member leaves the conversation.
- **Unread conversations:** the name in semibold, the others in medium, and an
  accent `Badge` with the count, "99+" above 99.
- **`MentionText`** shows text with its mentions as accent-tinted `@Name`
  marks, the viewer's own stronger, never in a member colour.
  **`MentionTextarea`** is the textarea that offers members after `@`;
  `MentionInput` is built on it, and the chat composer uses it.
- **Composer:** a `Textarea` limited to 4,000 characters and a send
  `IconButton` with the `send` icon. Enter sends; Shift+Enter starts a new
  line. It is hidden for a member who may not post. A closed direct message
  shows an `Alert` in its place, saying why it takes no new messages.
  Opening a conversation, and the member's own post, scroll the composer
  into view; on a phone `scroll-mb-safe-bottom-bar` keeps it clear of the
  bottom bar.
- **`MessageAttachment`:** a file in a bubble's `attachments` slot. Props:
  `name`, `url`, `size`, `mediaType`, `kind` (`image`, `video`, `audio` or
  `file`), `thumbnailUrl`, `displayUrl`, `width`, `height`, `onOpen` and
  `labels`.
  - **Image:** with a `thumbnailUrl` and `onOpen`, the thumbnail inline as a
    button named "Open <name>", lazy-loaded, its `width` and `height` keeping
    its box's shape before it loads, at most `max-h-80`; a press calls
    `onOpen`. Without a thumbnail it is a file chip.
  - **File chip** (`file`, and an image without a thumbnail): the type's icon,
    the name truncated in the middle so the extension stays, the size, and a
    link that downloads it by its name.
  - **Video:** a `<video controls preload="metadata" playsInline>` no wider than
    the bubble, with the name and a Download link under it; its `displayUrl`,
    the poster frame the server made, is the `poster`.
  - **Audio:** an `<audio controls preload="metadata">` with the same Download
    link.
  - **Fallback:** a video or audio file that fails to play becomes a file chip
    saying "This file can't play here. Download it instead."
  - A bubble with files and no text shows no empty text line.
- **`ImageViewer`:** a chat image shown large in a modal `Dialog` titled by
  the file's name: the display copy scaled to fit, with the name as its `alt`,
  a secondary "Download original" `ButtonLink` that saves the original by its
  name, and the Dialog's close button. Escape and the backdrop close it, and
  focus returns to the thumbnail. Props: `open`, `name`, `src`,
  `originalUrl`, `onClose` and `labels`.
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
  and `pin-off` were already there.

## Logo

- **Not alone:** a roof over two dots, a grown-up and a child, in Ember on a
  rounded square, and the name "NotHomeAlone" in Geist SemiBold
  ([0013](decisions/0013-not-alone-logo.md)).
- The files are in [`logo/`](logo/). When the package is built, they are
  copied into its `src/brand/`, where the static icons are made from them.

| File | Shows | Use |
|---|---|---|
| [`logo-mark-light.svg`](logo/logo-mark-light.svg) | the mark on a `#f4f4f2` square | the header in the light theme; the PWA and app icons, as not-unreachable's |
| [`logo-mark-dark.svg`](logo/logo-mark-dark.svg) | the mark on a `#0f0f0e` square | the header in the dark theme |
| [`logo-full-light.svg`](logo/logo-full-light.svg) | the mark and the name in `#0f0f0e` | sign-in, set-up and docs on a light background |
| [`logo-full-dark.svg`](logo/logo-full-dark.svg) | the mark and the name in `#f4f4f2` | the same, on a dark background |

- **The header** shows the mark at 32px, then the family name as live text
  ([Family name screens](#family-name-screens)), not the full logo file.
- **Favicon:** one `favicon.svg` made from both marks, which switches its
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
- The name in the full logo files is drawn as outlines of Geist SemiBold
  (SIL Open Font License 1.1), so the files need no font.
