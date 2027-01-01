# NotHomeAlone Design System

The design system of **NotHomeAlone**'s web app: tokens, components, layouts and writing rules.
Screens style only through these components and the semantic classes of `theme.css`; the lint rules
in `lint/adherence.oxlintrc.json` enforce it. What the system is and why is in
`docs/design-system/spec.md` in the repo.

It started as a one-time copy of another product's design system and is never synced with it again
(`docs/design-system/decisions/0005-package-and-prefix.md`). Its own names carry the prefix `nha-`:
the lint rules `nha-design-system/*`, the custom properties `--nha-*` and the theme key `nha-theme`.
NotHomeAlone's own values replace the copied ones where the spec sets them: the Ember accent, touch
and text sizes, corners, member colours and the logo. `scripts/spec-values.test.ts` checks them
against the spec.

## Using it

```css
/* apps/web/src/main.css, the web app's only CSS file */
@import "@nothomealone/design-system/theme.css";
@source "../../../packages/design-system/src";
```

```tsx
import { AppShell, Button, Field, Input } from "@nothomealone/design-system";
```

Nothing else can be imported from outside the package, apart from the brand's static files
(`@nothomealone/design-system/brand/*`) and, for build tools such as the web app's manifest, the
product's name (`@nothomealone/design-system/brand/product-name`) and the token values
(`@nothomealone/design-system/tokens/source`, which reads them with Node).

Tokens live in `tokens/tokens.json`; after editing it, run `pnpm tokens` here to regenerate `src/tokens.css`, `src/theme.css` and the token reference below.
It also writes the phone's `apps/mobile/shared/src/commonMain/kotlin/com/nothomealone/ui/theme/Tokens.kt` (`scripts/kotlin-mapping.ts` says how each token reaches Kotlin, or why it doesn't) and decodes the Geist fonts to `composeResources/font/geist.ttf` and `geist_mono.ttf` beside it, with `OFL.txt`.
`pnpm tokens:check` fails when any of them drifts.

## CONTENT FUNDAMENTALS

Voice is **a senior engineer talking to a peer**, but in an app most copy is labels, so it is terse.

- **Person:** the UI addresses the user as "you" only when necessary ("You have unsaved changes"). Never "I", never "we" inside the product. System actions are attributed to **System** in logs.
- **Casing:** Sentence case everywhere: page titles, buttons, table headers, menu items. IDs and codes stay as they are, in mono (`usr_8f2k1`, `shr_10482`). Write the product as **NotHomeAlone**.
- **Buttons:** verb + object, 1–3 words. _Invite user, Export CSV, Create share link, Reset password, Save changes._ Destructive confirms repeat the verb ("Revoke link", never "OK" / "Yes").
- **Confirmations:** title as a question naming the object ("Delete 3 files?"), body says the consequence and the way back ("They are removed for everyone. This can't be undone.").
- **Toasts:** past tense, object first: "Link revoked", "Reset link sent", "Settings saved". Add Undo for reversible actions.
- **Empty states:** say why it's empty + what to do. "No files match these filters. Try removing a filter or searching by name."
- **Numbers:** always real units and comparisons: "4.2 / 10 GB", "184 ms", "41 / 50 seats". Thousands separators, tabular figures, right-aligned in tables. Missing value = em dash "—".
- **Time:** relative for recency in lists ("5m ago", "2 days ago"), absolute in details and logs ("20 Oct, 14:02", "14:02 UTC"). State the timezone on audit screens.
- **Banned:** emoji, exclamation marks, "Oops", "Whoops", jokes in errors, "solutions", "seamless".

## VISUAL FOUNDATIONS

- **Colour vibe:** neutral, quiet, high-contrast. ~90% gray/white surfaces, ink text, colour only where it carries meaning (status, data, focus). **Ember `#F23D0F`** is the accent: focus ring, active nav icon, active tab underline, checked controls, selected-row tint, the notification dot. Never for large fills or body text. The one ember-filled moment, the sign-in button, uses `--nha-brand` (ember-600), so its white label reads at 5.3:1. Flare orange is a chart colour only.
- **Status colours:** green success, amber warning, crimson danger, blue info, gray neutral, each with `-subtle` (fill), `-border`, solid, and `-foreground` (text, ≥4.5:1 on subtle). Crimson (`#C8102E`) is deliberately cooler and darker than Ember so errors never read as the accent.
- **Type:** Geist for everything, Geist Mono for IDs, codes, timestamps, keyboard hints and 14px uppercase overlines (sidebar section labels). Page title 24/600, section 18/600, card title 16/600, body 16/400; labels, captions and dense UI 14. **No text under 14px**, and every text input is 16px (`type-body`) so phones don't zoom on focus. Tight tracking (−1.5%) only on titles, metrics and the wordmark. **Tabular numerals** on every number that aligns.
- **Spacing:** 4px base. Inside controls 6–12px, between controls 8px, between cards 16px, page padding 24px, card padding 20px. Controls 44px (`--nha-control-md`, the default) or 48px (`--nha-control-lg`), rows 44px (52 relaxed). There are no smaller sizes.
- **Touch targets:** every control and tappable row is at least 44 × 44px (`docs/design-system/decisions/0006-touch-and-text-sizes.md`). A control drawn smaller (a tag's ×, an icon inside an input) carries the `hit-area` utility on a positioned element: a centred, invisible `::after` at least 44px square. `test/touch-targets.test.tsx` checks every interactive component.
- **Member colours:** eight (`red`, `orange`, `yellow`, `green`, `teal`, `blue`, `violet`, `pink`), each a strong tone `--nha-member-<colour>` (ring, bar; ≥3:1 on the surface), a tint `--nha-member-<colour>-subtle` and a text tone `--nha-member-<colour>-foreground` (≥4.5:1 on the tint), in both themes; or a custom `#rrggbb` the member picked, its tint and text tone mixed from it by the theme's amounts in `src/member-colours.css`. `memberColourTones(colour)` gives either's three tones, to set as the custom properties `--nha-member-strong`, `--nha-member-tint` and `--nha-member-text` in an element's `style`, read by classes such as `bg-(--nha-member-tint) text-(--nha-member-text) ring-(--nha-member-strong)` (`docs/design-system/decisions/0007-member-colours.md`). On avatars, calendar events, assignees and the member filter; never on chat bubbles.
- **Backgrounds:** flat. Page `--nha-background` (gray-50), cards `--nha-card` (white). No gradients, textures, illustrations or imagery in product chrome. The only gradient is the skeleton shimmer.
- **Borders:** 1px hairlines do the structural work: cards, table rows (`--nha-border-subtle`), header dividers. Inputs use `--nha-input` (3:1 against the card) + `shadow-xs`; secondary buttons use `--nha-border-strong`.
- **Cards:** white, 1px border, 16px radius (`rounded-lg`), `shadow-sm`. Title row inside; `padding="none"` for tables puts a divider under the header. No coloured left borders, no tinted card backgrounds.
- **Shadows:** cool-black, low. `shadow-xs` on inputs and buttons, `shadow-sm` on cards, `shadow-md` on menus, popovers and toasts (and a clickable card's hover), `shadow-lg` on dialogs and sheets. In dark mode shadows add a white 1px ring.
- **Radii:** one scale, 6, 8, 12, 16, 20 and full (`rounded-xs` to `rounded-xl`, `rounded-full`): 12 controls (`rounded-md`), 16 cards, menus and toasts (`rounded-lg`), 20 dialogs, the sign-in card and the top of sheets (`rounded-xl`, `rounded-t-xl`), full for badges, filter Tags, Switches, avatars and status dots. An element within 8px of its container's corner takes the container's radius minus the gap, so corners stay concentric; nothing crops a focus ring with `overflow-hidden`.
- **Hover:** background tint, never opacity, only under `@media (hover: hover)` (Tailwind's `hover:`), with a pointer cursor on everything clickable (`clickable` in `src/lib/interactive.ts`); disabled is `not-allowed` at 50% opacity (`disabledState`). Ghost/secondary → `--nha-accent`; primary ink → gray-700; table rows → `--nha-row-hover`; danger-ghost → `--nha-destructive-subtle`.
- **Press:** one step darker, and buttons scale to `--nha-press-scale` (0.97) on Motion's `snappy` spring (`src/lib/motion.ts`).
- **Focus:** a solid 2px `ring` outline, 2px outside the element, on `:focus-visible` only (the base layer draws it; components add nothing); `focus-ring-inset` draws it inside where a scroll container would clip it. Fields show the Ember edge with a 3px halo (`shadow-halo`) while typed in.
- **Selection:** selected rows get `--nha-row-selected` (ember-50). Checked checkbox/radio/switch = ember.
- **Motion:** fast and functional: 120ms hover/colour, 200ms switches, 280ms sheets and toasts, 150ms exits. Menus and popovers fade and scale in from their trigger on `snappy`, dialogs on `gentle`; sheets slide on `--nha-ease-sheet` (Vaul). No decorative animation, and none at all with `prefers-reduced-motion`.
- **Transparency & blur:** sticky topbar (card @88% + blur) and dialog/drawer overlay (`bg-overlay`, gray-950 @45%, over the page blurred by `backdrop-blur-overlay`, the `--nha-overlay-blur` token). Nowhere else.
- **Layout:** fixed 240px sidebar (56px collapsed) + 56px sticky topbar; content max 1440px. Page = PageHeader (title, description, actions, tabs) → filters/toolbar → content cards. Detail pages: 2:1 with a details column on the right. Settings: label-left/controls-right rows.
- **Dark mode:** `data-theme="dark"` on `<html>` remaps every alias. Primary button inverts to light; Ember stays the same hue.
- **Imagery:** none in chrome. An `Avatar` given a member's `color` shows their photo or their initials in the colour's text tone on its tint, with a ring in its strong tone around either; without a `color` the initials take a tint from the name's hash.

## ICONOGRAPHY

- **Set:** [Lucide](https://lucide.dev) through `lucide-react`, bundled with the app and never loaded from a CDN. The `Icon` component renders the curated set in `src/components/Icon/icons.ts` (add an icon there when a screen needs it) at **stroke 1.75**, round caps and joins.
- **Sizes:** 14 in menus, 16 default (nav, buttons), 20 in empty states.
- **Colour:** `currentColor`. Nav icons are `muted-foreground`, the active one Ember. Status colour only inside status contexts (alerts, toasts, timeline nodes).
- **Usage:** icons support labels; icon-only buttons always have a `label` (their accessible name and tooltip). One icon per button at most.
- **No emoji, no icon fonts, no filled/duotone icons.** Unicode only for `×` (tag remove), `…` (truncation), `—` (empty value), `⌘K` hints.

## LINT

`lint/adherence.oxlintrc.json` holds the adherence rules; the repo's `oxlint.config.ts` extends it, so
`pnpm lint` runs them. It is plain JSON, as `oxlint.config.ts` imports it, so its reasons are here:

- The `nha-design-system/*` rules (in `lint/plugin/`, each with a test), `react/no-danger`, the CDN
  globals and the restricted imports apply to `src/components/`, `src/layouts/` and `src/brand/`.
  `apps/web` joins them when its screens move onto the design system.
- The CSS-import rule (screens import CSS only in `apps/web`'s `main.css`) applies only to the
  fixture until then.
- `no-raw-style-values` is off for `src/lib/*Length*.ts`: `toCssLength` turns a measured position
  into a CSS length for popover placement and has to write "px". It is outside the rules' scope
  today and stays off should the scope widen.
- `no-raw-style-values` is off for tests: they assert measured positions and computed styles
  ("240px"), which are not styling.
- `lint/fixtures/bad-screen.tsx` breaks every rule; `lint/fixtures.test.ts` lints it with the
  adherence config alone and expects each rule to fire. The main lint and the typecheck leave
  `lint/fixtures/` out.

## Patches

The server's CSP is `style-src 'self'`: a `<style>` element a library injects at run time is
refused. Each library below ships its CSS in `src/libraries.css` instead (restyled to the tokens),
and where it has no option to stop injecting, a minimal `pnpm patch` (`patches/`, listed under
`patchedDependencies` in `pnpm-workspace.yaml`) stops it:

| Package                   | Patch                             | Why                                                                                                                           |
| ------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `sonner`                  | `__insertCSS` returns at once     | Sonner injects its stylesheet on import, with no option to turn it off; `libraries.css` imports `sonner/dist/styles.css`.     |
| `vaul`                    | `__insertCSS` returns at once     | The same for Vaul; its CSS is copied to `src/vendor/vaul.css`, as the package exports none.                                   |
| `react-remove-scroll-bar` | `RemoveScrollBar` renders nothing | Radix's modal scroll lock writes its rules in a `<style>`; the same rules sit in the base layer (`body[data-scroll-locked]`). |

Inline styles that libraries write through the CSSOM (Radix Popper's position, Motion's
transform and opacity, Vaul's drag) are allowed by `style-src 'self'`; `test/csp-safe.test.tsx`
names each one it exempts. Never use the parts that still inject a `<style>`: Radix Select and
ScrollArea, Motion's `AnimatePresence mode="popLayout"` and its view transitions.

## LOGO

The logo is "Not alone": a roof over two dots, a grown-up and a child, in `indicator` on a rounded square in
`muted`, and the name in lowercase, "not" in `indicator` and "homealone" in `foreground`
([spec](../../docs/design-system/spec.md#logo), [0013](../../docs/design-system/decisions/0013-not-alone-logo.md),
[0018](../../docs/design-system/decisions/0018-two-tone-logo.md)). The mobile app keeps the earlier logo for now.

- `<Logo />` (the mark and the name, 32px high, smaller in proportion where there is less room) where the app shows
  its own name, `<Logo variant="mark" />` (the mark alone) beside the family name. Each is one image named
  "NotHomeAlone". Screens show the brand only through it. `tone="light"` / `"dark"` keep one theme's colours; there
  is no one-colour tone.
- `mark.ts` holds the drawing on the 32-unit grid: the square's corner radius, the roof's path and stroke, the dots.
  `name.ts` holds the name's outlines beside it.
- Static files, served as `@nothomealone/design-system/brand/<file>`:
  - `nothomealone-logo-light.svg`, `nothomealone-logo-dark.svg`, `nothomealone-icon-light.svg`,
    `nothomealone-icon-dark.svg`: copies of `docs/design-system/logo/`, byte for byte; the full logos have the name as
    outlines, so they need no font.
  - `logo-mark-light.svg`, `logo-mark-dark.svg`, `logo-full-light.svg`, `logo-full-dark.svg`: the earlier logo, also
    copies, kept only for the mobile app's drawables and the iPhone app's `LogoMark` (`pnpm mobile-icons`).
  - `favicon.svg`: the mark, its square switched to the dark `muted` by `prefers-color-scheme` (a tab follows the
    system setting, not the app's theme).
  - `app-icon.svg`: a full-bleed light `muted` square with the roof and dots at 75%, inside the launcher's safe zone;
    `apple-touch-icon.png` (180px), `icon-192.png` and `icon-512.png` are drawn from it, and so is the iPhone app's
    icon (1024px), in `apps/mobile/iosApp/App/Assets.xcassets`.
- To regenerate, run `pnpm brand-icons` here: it copies the logo files from `docs/design-system/logo/` and
  draws the favicon, the app icon and the PNGs from `mark.ts` and the `muted` and `indicator` tokens. Tests fail when the
  committed files drift from the docs or the script.
- Don't recolour, stretch, outline or shadow the logo, or set the name in another font. To change it, change the
  files in `docs/design-system/logo/` and `mark.ts` or `name.ts` together, then regenerate.
- `src/brand/NOTICE.md`: the mark and the name's drawing; Geist, in the earlier logo, is under the SIL OFL 1.1.

---

## Index

- `tokens/tokens.json`: every colour (light + dark), type family and style, spacing, radius, shadow, font size, weight, line height, tracking, border width, duration, easing and z-index token.
- `src/tokens.css`: the tokens as CSS custom properties, all prefixed `--nha-`, plus the `--nha-type-*` font shorthands. Generated.
- `src/theme.css`: the Tailwind 4 theme over the tokens, the `type-*` utilities, the fonts and the base element rules. Generated.
- `src/member-colours.css`: the theme's amounts a custom member colour's tint and text tone are mixed by, and `success-subtle` as an opaque colour for avatar rings.
- `src/fonts/`: Geist and Geist Mono (variable woff2), the whole files of the npm package `geist` 1.10.0, SIL OFL (`OFL.txt`).
- `src/components/`: one folder per component, `<Name>.tsx` with its props and usage as TSDoc, `<Name>.test.tsx`, `index.ts`.
- `src/layouts/`: AuthLayout, AppShell.
- `src/brand/`: Logo, the product name, the drawings of the mark and the name, the logo files, favicon and app icons.
- `lint/`: the adherence rules and the `nha-design-system` lint plugin.
- `scripts/`: the token generator and the brand icon renderer.
- `test/`: the CSP, no-CDN and touch-target checks.

## Components

- **core:** Button (+ ButtonLink, a link that looks like one), IconButton (+ IconButtonLink), Badge, Tag, Avatar (+ AvatarStack, small overlapping avatars then "+N"), Card, Icon, Tooltip, Menu
- **forms:** Field, Input, Combobox (an Input with suggestions under it), FolderPathInput (a Combobox for a folder path on the server that lists the subfolders of the folder being typed, Tab completing one folder at a time), MentionInput (a plain-text comment box that offers members after `@` and sends `MentionSegment`s), MentionTextarea (the controlled textarea with the `@` member list MentionInput is built on, with `MentionValue` helpers, for a chat composer), PasswordInput, CodeInput (a one-time code, one box per digit), Textarea, MarkdownEditor (formatted text whose value is Markdown, with a formatting toolbar; + MarkdownView to read it), Select, SelectMenu (a dropdown whose options can have a second line), Checkbox, Radio (+ RadioGroup), Switch, SegmentedControl
- **navigation:** Sidebar, Topbar, PageHeader, Breadcrumbs, Tabs (+ TabPanel; link tabs for routes; the tabs that don't fit in a More menu, [0019](../../docs/design-system/decisions/0019-tabs-that-do-not-fit.md)), Pagination (cursor-based)
- **data:** DataTable, DescriptionList, CopyField (a value with a copy button), QrCodePanel (a QR code with its setup key), Timeline (flat or grouped by day), CommentList (plain-text comments oldest first, mentions as `@Name` badges; [0014](../../docs/design-system/decisions/0014-comments-and-mentions.md)), MentionText (plain text with `@Name` mentions in the accent, the viewer's own filled), ChatMessage (a chat message in one column, as in Slack: the sender's avatar, name and time, then the content, the viewer's own name in Ember, "edited", a pin mark, "Message deleted" and a mention of the viewer tinted, with slots for a quote, files, a poll, reactions and a toolbar; [0007](../../docs/design-system/decisions/0007-member-colours.md), [0017](../../docs/design-system/decisions/0017-chat-messages-in-one-column.md); + MessageQuote, the message a reply quotes), Poll (the card of a poll in a chat message: its options as toggle buttons with who voted, the count and a bar, or as rows to read, the winners marked once it is closed), ReactionChips (a message's emoji reactions as toggle chips with counts), ReactionPicker (six quick emoji and a grouped fuller set, in a popover or a phone's bottom drawer; [0009](../../docs/design-system/decisions/0009-emoji.md)), CalendarView (the day, week, month and list views over FullCalendar 7, events in member colours, a compact phone month of dots; the only place FullCalendar is imported, its skeleton CSS coming in through `theme.css`; [0011](../../docs/design-system/decisions/0011-fullcalendar-views.md))
- **overlays:** Dialog, Drawer (native `<dialog>` + `showModal()`)
- **feedback:** Alert, Toast (+ ToastProvider, `useToast()`), EmptyState, Disclosure (a titled block that folds away, for help a form doesn't always need), ProgressBar
- **uploads:** DropZone, UploadQueue
- **layouts:** AuthLayout, AppShell

A missing component is added here, never styled ad hoc in a screen.

## Token reference

<!-- token-reference:start (generated by scripts/build-tokens.ts) -->

### Colours

| Token                             | Value (light / dark)                            | Usage                                                                                                                                                        | In Tailwind                                                 |
| --------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------- |
| `--nha-ember-50`                  | `#FFF2ED`                                       | Ember accent ramp. Use through the semantic aliases (brand, indicator, ring), never as a large fill or body text.                                            | – A ramp: use it through the semantic aliases.              |
| `--nha-ember-100`                 | `#FFE0D4`                                       | Ember accent ramp. Use through the semantic aliases (brand, indicator, ring), never as a large fill or body text.                                            | – A ramp: use it through the semantic aliases.              |
| `--nha-ember-200`                 | `#FFBDA6`                                       | Ember accent ramp. Use through the semantic aliases (brand, indicator, ring), never as a large fill or body text.                                            | – A ramp: use it through the semantic aliases.              |
| `--nha-ember-300`                 | `#FF9370`                                       | Ember accent ramp. Use through the semantic aliases (brand, indicator, ring), never as a large fill or body text.                                            | – A ramp: use it through the semantic aliases.              |
| `--nha-ember-400`                 | `#FF6638`                                       | Ember accent ramp. Use through the semantic aliases (brand, indicator, ring), never as a large fill or body text.                                            | – A ramp: use it through the semantic aliases.              |
| `--nha-ember-500`                 | `#F23D0F`                                       | Ember accent ramp. Use through the semantic aliases (brand, indicator, ring), never as a large fill or body text.                                            | – A ramp: use it through the semantic aliases.              |
| `--nha-ember-600`                 | `#CC2F07`                                       | Ember accent ramp. Use through the semantic aliases (brand, indicator, ring), never as a large fill or body text.                                            | – A ramp: use it through the semantic aliases.              |
| `--nha-ember-700`                 | `#9E2406`                                       | Ember accent ramp. Use through the semantic aliases (brand, indicator, ring), never as a large fill or body text.                                            | – A ramp: use it through the semantic aliases.              |
| `--nha-ember-800`                 | `#6E1906`                                       | Ember accent ramp. Use through the semantic aliases (brand, indicator, ring), never as a large fill or body text.                                            | – A ramp: use it through the semantic aliases.              |
| `--nha-ember-900`                 | `#3D0E04`                                       | Ember accent ramp. Use through the semantic aliases (brand, indicator, ring), never as a large fill or body text.                                            | – A ramp: use it through the semantic aliases.              |
| `--nha-flare-100`                 | `#FFE9C7`                                       | Flare orange ramp. A chart colour only (chart-4); flare-300 is the dark-theme warning text.                                                                  | – A ramp: use it through the semantic aliases.              |
| `--nha-flare-300`                 | `#FFC266`                                       | Flare orange ramp. A chart colour only (chart-4); flare-300 is the dark-theme warning text.                                                                  | – A ramp: use it through the semantic aliases.              |
| `--nha-flare-500`                 | `#FF9A1F`                                       | Flare orange ramp. A chart colour only (chart-4); flare-300 is the dark-theme warning text.                                                                  | – A ramp: use it through the semantic aliases.              |
| `--nha-flare-700`                 | `#B86505`                                       | Flare orange ramp. A chart colour only (chart-4); flare-300 is the dark-theme warning text.                                                                  | – A ramp: use it through the semantic aliases.              |
| `--nha-white`                     | `#FFFFFF`                                       | Pure white: light-theme cards, sidebar and text on ink or ember fills.                                                                                       | – A ramp: use it through the semantic aliases.              |
| `--nha-gray-25`                   | `#FAFAF9`                                       | Near-neutral gray ramp, a whisper warm, tuned for legibility. Use through the semantic aliases.                                                              | – A ramp: use it through the semantic aliases.              |
| `--nha-gray-50`                   | `#F4F4F2`                                       | Near-neutral gray ramp, a whisper warm, tuned for legibility. Use through the semantic aliases.                                                              | – A ramp: use it through the semantic aliases.              |
| `--nha-gray-100`                  | `#E9E9E6`                                       | Near-neutral gray ramp, a whisper warm, tuned for legibility. Use through the semantic aliases.                                                              | – A ramp: use it through the semantic aliases.              |
| `--nha-gray-150`                  | `#DEDEDA`                                       | Near-neutral gray ramp, a whisper warm, tuned for legibility. Use through the semantic aliases.                                                              | – A ramp: use it through the semantic aliases.              |
| `--nha-gray-200`                  | `#D1D1CC`                                       | Near-neutral gray ramp, a whisper warm, tuned for legibility. Use through the semantic aliases.                                                              | – A ramp: use it through the semantic aliases.              |
| `--nha-gray-300`                  | `#B1B1AB`                                       | Near-neutral gray ramp, a whisper warm, tuned for legibility. Use through the semantic aliases.                                                              | – A ramp: use it through the semantic aliases.              |
| `--nha-gray-400`                  | `#8A8A84`                                       | Near-neutral gray ramp, a whisper warm, tuned for legibility. Use through the semantic aliases.                                                              | – A ramp: use it through the semantic aliases.              |
| `--nha-gray-500`                  | `#6B6B66`                                       | Near-neutral gray ramp, a whisper warm, tuned for legibility. Use through the semantic aliases.                                                              | – A ramp: use it through the semantic aliases.              |
| `--nha-gray-600`                  | `#50504C`                                       | Near-neutral gray ramp, a whisper warm, tuned for legibility. Use through the semantic aliases.                                                              | – A ramp: use it through the semantic aliases.              |
| `--nha-gray-700`                  | `#3A3A37`                                       | Near-neutral gray ramp, a whisper warm, tuned for legibility. Use through the semantic aliases.                                                              | – A ramp: use it through the semantic aliases.              |
| `--nha-gray-800`                  | `#262624`                                       | Near-neutral gray ramp, a whisper warm, tuned for legibility. Use through the semantic aliases.                                                              | – A ramp: use it through the semantic aliases.              |
| `--nha-gray-900`                  | `#181817`                                       | Near-neutral gray ramp, a whisper warm, tuned for legibility. Use through the semantic aliases.                                                              | – A ramp: use it through the semantic aliases.              |
| `--nha-gray-950`                  | `#0F0F0E`                                       | Near-neutral gray ramp, a whisper warm, tuned for legibility. Use through the semantic aliases.                                                              | – A ramp: use it through the semantic aliases.              |
| `--nha-green-50`                  | `#EDF8F1`                                       | Green status ramp, behind success and positive.                                                                                                              | – A ramp: use it through the semantic aliases.              |
| `--nha-green-100`                 | `#D5F0DF`                                       | Green status ramp, behind success and positive.                                                                                                              | – A ramp: use it through the semantic aliases.              |
| `--nha-green-500`                 | `#1E9E57`                                       | Green status ramp, behind success and positive.                                                                                                              | – A ramp: use it through the semantic aliases.              |
| `--nha-green-600`                 | `#17834A`                                       | Green status ramp, behind success and positive.                                                                                                              | – A ramp: use it through the semantic aliases.              |
| `--nha-green-700`                 | `#106A3B`                                       | Green status ramp, behind success and positive.                                                                                                              | – A ramp: use it through the semantic aliases.              |
| `--nha-amber-50`                  | `#FFF8E6`                                       | Amber status ramp, behind warning.                                                                                                                           | – A ramp: use it through the semantic aliases.              |
| `--nha-amber-100`                 | `#FFEDC2`                                       | Amber status ramp, behind warning.                                                                                                                           | – A ramp: use it through the semantic aliases.              |
| `--nha-amber-500`                 | `#E5A00D`                                       | Amber status ramp, behind warning.                                                                                                                           | – A ramp: use it through the semantic aliases.              |
| `--nha-amber-600`                 | `#B57C06`                                       | Amber status ramp, behind warning.                                                                                                                           | – A ramp: use it through the semantic aliases.              |
| `--nha-amber-700`                 | `#865B05`                                       | Amber status ramp, behind warning.                                                                                                                           | – A ramp: use it through the semantic aliases.              |
| `--nha-red-50`                    | `#FDEEF0`                                       | Crimson status ramp, behind destructive and negative; deliberately cooler and darker than Ember so errors never read as the brand.                           | – A ramp: use it through the semantic aliases.              |
| `--nha-red-100`                   | `#FAD9DD`                                       | Crimson status ramp, behind destructive and negative; deliberately cooler and darker than Ember so errors never read as the brand.                           | – A ramp: use it through the semantic aliases.              |
| `--nha-red-500`                   | `#C8102E`                                       | Crimson status ramp, behind destructive and negative; deliberately cooler and darker than Ember so errors never read as the brand.                           | – A ramp: use it through the semantic aliases.              |
| `--nha-red-600`                   | `#AA0D27`                                       | Crimson status ramp, behind destructive and negative; deliberately cooler and darker than Ember so errors never read as the brand.                           | – A ramp: use it through the semantic aliases.              |
| `--nha-red-700`                   | `#8E0B20`                                       | Crimson status ramp, behind destructive and negative; deliberately cooler and darker than Ember so errors never read as the brand.                           | – A ramp: use it through the semantic aliases.              |
| `--nha-blue-50`                   | `#EEF3FD`                                       | Blue status ramp, behind info and chart-2.                                                                                                                   | – A ramp: use it through the semantic aliases.              |
| `--nha-blue-100`                  | `#DAE5FA`                                       | Blue status ramp, behind info and chart-2.                                                                                                                   | – A ramp: use it through the semantic aliases.              |
| `--nha-blue-500`                  | `#2F6BDB`                                       | Blue status ramp, behind info and chart-2.                                                                                                                   | – A ramp: use it through the semantic aliases.              |
| `--nha-blue-600`                  | `#2358BD`                                       | Blue status ramp, behind info and chart-2.                                                                                                                   | – A ramp: use it through the semantic aliases.              |
| `--nha-blue-700`                  | `#1D4699`                                       | Blue status ramp, behind info and chart-2.                                                                                                                   | – A ramp: use it through the semantic aliases.              |
| `--nha-teal-500`                  | `#14A38B`                                       | Chart series 3 only.                                                                                                                                         | – A ramp: use it through the semantic aliases.              |
| `--nha-violet-500`                | `#7C5CD6`                                       | Chart series 5 only.                                                                                                                                         | – A ramp: use it through the semantic aliases.              |
| `--nha-background`                | `{nha-gray-50}` / `{nha-gray-950}`              | Page background (gray-50 light, gray-950 dark). Behind cards; never inside them.                                                                             | `--color-background`                                        |
| `--nha-card`                      | `{nha-white}` / `{nha-gray-900}`                | Cards, tables, inputs, dialogs and drawers.                                                                                                                  | `--color-card`                                              |
| `--nha-popover`                   | `{nha-white}` / `{nha-gray-900}`                | Menus, popovers, dialogs and sheets: the card's colour, lifted by a border and a shadow.                                                                     | `--color-popover`                                           |
| `--nha-muted`                     | `{nha-gray-50}` / `#0A0A09`                     | Sunken insets and table headers.                                                                                                                             | `--color-muted`                                             |
| `--nha-page`                      | `{nha-white}` / `{nha-gray-950}`                | Phone only: the page, card in light and background in dark.                                                                                                  | – Phone only: the web has no dock to draw with it.          |
| `--nha-fill`                      | `{nha-gray-50}` / `#1C1C1A`                     | Phone only: fields, chips, tiles and grey buttons on the page.                                                                                               | – Phone only: the web has no dock to draw with it.          |
| `--nha-fill-dock`                 | `{nha-gray-50}` / `#2B2B28`                     | Phone only: the same as fill, on the dock and the panel that opens from it.                                                                                  | – Phone only: the web has no dock to draw with it.          |
| `--nha-dock`                      | `rgba(255,255,255,0.9)` / `rgba(30,30,28,0.92)` | Phone only: the dock's surface over the list. Its open panel is popover.                                                                                     | – Phone only: the web has no dock to draw with it.          |
| `--nha-dock-border`               | `rgba(15,15,14,0.08)` / `rgba(255,255,255,0.1)` | Phone only: the hairline around the dock.                                                                                                                    | – Phone only: the web has no dock to draw with it.          |
| `--nha-stage`                     | `#000000` / `#000000`                           | Phone only: behind a picture that fills the screen, black in both themes.                                                                                    | – Phone only: the web has no dock to draw with it.          |
| `--nha-row-hover`                 | `{nha-gray-25}` / `#1E1E1C`                     | Table row hover.                                                                                                                                             | `--color-row-hover`                                         |
| `--nha-row-selected`              | `{nha-ember-50}` / `#301F1A`                    | Selected table rows (ember-50 tint). Dark value is ember-500 mixed 12% into gray-900 in oklab.                                                               | `--color-row-selected`                                      |
| `--nha-inverse`                   | `{nha-gray-900}` / `{nha-gray-50}`              | Inverted surfaces such as tooltips; text on it is inverse-foreground.                                                                                        | `--color-inverse`                                           |
| `--nha-sidebar`                   | `{nha-white}` / `{nha-gray-950}`                | Sidebar background.                                                                                                                                          | `--color-sidebar`                                           |
| `--nha-sidebar-foreground`        | `{nha-gray-600}` / `{nha-gray-300}`             | Sidebar item text and icons on sidebar (8.1:1 light, 8.9:1 dark).                                                                                            | `--color-sidebar-foreground`                                |
| `--nha-sidebar-accent`            | `{nha-gray-50}` / `{nha-gray-800}`              | Active sidebar item fill.                                                                                                                                    | `--color-sidebar-accent`                                    |
| `--nha-sidebar-accent-foreground` | `{nha-gray-950}` / `{nha-white}`                | Active sidebar item text on sidebar-accent (17.4:1 light, 15.2:1 dark); its icon is ember.                                                                   | `--color-sidebar-accent-foreground`                         |
| `--nha-foreground`                | `{nha-gray-950}` / `#F4F4F2`                    | Primary text, titles and values on background, card, popover and row-selected (14.3:1 or more in both themes).                                               | `--color-foreground`                                        |
| `--nha-muted-foreground`          | `{nha-gray-600}` / `{nha-gray-300}`             | Secondary text, descriptions and nav icons on background, card and popover (7.0:1 or more).                                                                  | `--color-muted-foreground`                                  |
| `--nha-subtle-foreground`         | `{nha-gray-500}` / `{nha-gray-400}`             | Tertiary text: captions, axis labels, placeholders, timestamps on card and background (4.9:1 light on background, 5.1:1 or more elsewhere).                  | `--color-subtle-foreground`                                 |
| `--nha-disabled-foreground`       | `{nha-gray-400}` / `{nha-gray-600}`             | Disabled labels only (3.5:1 light, 2.2:1 dark on card: below 4.5:1, which WCAG exempts for disabled controls).                                               | `--color-disabled-foreground`                               |
| `--nha-inverse-foreground`        | `{nha-white}` / `{nha-gray-950}`                | Text on inverse.                                                                                                                                             | `--color-inverse-foreground`                                |
| `--nha-brand-foreground`          | `{nha-white}`                                   | Text and icons on brand fills (5.3:1 or more). Never on indicator itself: white on ember-500 is 3.85:1.                                                      | `--color-brand-foreground`                                  |
| `--nha-border`                    | `{nha-gray-150}` / `{nha-gray-800}`             | Default 1px hairline: cards, header dividers.                                                                                                                | `--color-border`                                            |
| `--nha-border-subtle`             | `{nha-gray-100}` / `#1E1E1C`                    | Table row dividers and the lightest separators.                                                                                                              | `--color-border-subtle`                                     |
| `--nha-border-strong`             | `{nha-gray-200}` / `{nha-gray-700}`             | Secondary-button borders (with shadow-xs) and link underlines. 1.5:1 on card, so never the only boundary of an input: use input there.                       | `--color-border-strong`                                     |
| `--nha-input`                     | `{nha-gray-400}` / `{nha-gray-500}`             | Borders of inputs, selects, textareas, checkboxes, radios and switches (3:1 or more on card, WCAG 1.4.11).                                                   | `--color-input`                                             |
| `--nha-ring`                      | `{nha-ember-500}`                               | Focused control edge and focus ring (3.9:1 light, 4.6:1 dark on card, 3:1 or more on background).                                                            | `--color-ring`                                              |
| `--nha-ring-halo`                 | `rgba(242,61,15,0.3)`                           | The 3px halo around a field being typed in, outside its ring edge.                                                                                           | `--color-ring-halo`                                         |
| `--nha-indicator`                 | `{nha-ember-500}`                               | Ember marks: active nav icon, active tab underline, checked controls, notification dot. Never large fills, body text or a fill behind text: use brand there. | `--color-indicator`                                         |
| `--nha-indicator-hover`           | `{nha-ember-600}` / `{nha-ember-400}`           | Hover state of indicator marks; also link hover (link-hover).                                                                                                | `--color-indicator-hover`                                   |
| `--nha-indicator-pressed`         | `{nha-ember-700}` / `{nha-ember-600}`           | Pressed state of indicator marks.                                                                                                                            | `--color-indicator-pressed`                                 |
| `--nha-brand`                     | `{nha-ember-600}`                               | Fill of the brand button behind brand-foreground (5.3:1), the sign-in button.                                                                                | `--color-brand`                                             |
| `--nha-brand-hover`               | `{nha-ember-700}`                               | Brand button hover.                                                                                                                                          | `--color-brand-hover`                                       |
| `--nha-brand-pressed`             | `{nha-ember-800}`                               | Brand button pressed.                                                                                                                                        | `--color-brand-pressed`                                     |
| `--nha-brand-subtle`              | `{nha-ember-50}` / `rgba(242,61,15,0.16)`       | Tinted ember fill behind brand-subtle-foreground (brand Badge).                                                                                              | `--color-brand-subtle`                                      |
| `--nha-brand-subtle-foreground`   | `{nha-ember-700}` / `{nha-ember-300}`           | Text on brand-subtle (7.1:1 light, 7.0:1 dark).                                                                                                              | `--color-brand-subtle-foreground`                           |
| `--nha-primary`                   | `{nha-gray-900}` / `{nha-gray-50}`              | Ink fill of the primary button: one per view. Inverts to light in dark.                                                                                      | `--color-primary`                                           |
| `--nha-primary-hover`             | `{nha-gray-700}` / `{nha-gray-150}`             | Primary button hover (gray-700 light).                                                                                                                       | `--color-primary-hover`                                     |
| `--nha-primary-pressed`           | `{nha-gray-600}` / `{nha-gray-200}`             | Primary button pressed.                                                                                                                                      | `--color-primary-pressed`                                   |
| `--nha-primary-foreground`        | `{nha-white}` / `{nha-gray-950}`                | Text on primary (17.8:1 light, 17.4:1 dark).                                                                                                                 | `--color-primary-foreground`                                |
| `--nha-secondary`                 | `{nha-gray-100}` / `{nha-gray-800}`             | Soft fills: the segmented control's track, icon tiles and skeletons.                                                                                         | `--color-secondary`                                         |
| `--nha-accent`                    | `{nha-gray-50}` / `{nha-gray-800}`              | Hover fill for ghost and secondary controls, rows and menu items.                                                                                            | `--color-accent`                                            |
| `--nha-accent-pressed`            | `{nha-gray-100}` / `{nha-gray-700}`             | Pressed fill for ghost and secondary controls.                                                                                                               | `--color-accent-pressed`                                    |
| `--nha-success`                   | `{nha-green-500}`                               | Solid success colour: status dots, icons, progress fills.                                                                                                    | `--color-success`                                           |
| `--nha-success-subtle`            | `{nha-green-50}` / `rgba(30,158,87,0.16)`       | Success fill behind success-foreground (Badge, Alert, Toast).                                                                                                | `--color-success-subtle`                                    |
| `--nha-success-foreground`        | `{nha-green-700}` / `#6FD69B`                   | Success text on success-subtle (6.1:1 light, 8.1:1 dark).                                                                                                    | `--color-success-foreground`                                |
| `--nha-success-border`            | `{nha-green-100}` / `rgba(30,158,87,0.3)`       | Border of success Alerts and Badges.                                                                                                                         | `--color-success-border`                                    |
| `--nha-warning`                   | `{nha-amber-500}`                               | Solid warning colour: status dots, icons, progress fills.                                                                                                    | `--color-warning`                                           |
| `--nha-warning-subtle`            | `{nha-amber-50}` / `rgba(229,160,13,0.16)`      | Warning fill behind warning-foreground.                                                                                                                      | `--color-warning-subtle`                                    |
| `--nha-warning-foreground`        | `{nha-amber-700}` / `{nha-flare-300}`           | Warning text on warning-subtle (5.6:1 light, 8.4:1 dark).                                                                                                    | `--color-warning-foreground`                                |
| `--nha-warning-border`            | `{nha-amber-100}` / `rgba(229,160,13,0.3)`      | Border of warning Alerts and Badges.                                                                                                                         | `--color-warning-border`                                    |
| `--nha-destructive`               | `{nha-red-500}`                                 | Solid destructive colour: destructive button fill, error dots and icons (3.0:1 on card in dark: use destructive-text for text there).                        | `--color-destructive`                                       |
| `--nha-destructive-hover`         | `{nha-red-600}`                                 | Destructive button hover.                                                                                                                                    | `--color-destructive-hover`                                 |
| `--nha-destructive-pressed`       | `{nha-red-700}`                                 | Destructive button pressed.                                                                                                                                  | `--color-destructive-pressed`                               |
| `--nha-destructive-foreground`    | `{nha-white}`                                   | Text and icons on destructive fills (6.0:1 or more).                                                                                                         | `--color-destructive-foreground`                            |
| `--nha-destructive-subtle`        | `{nha-red-50}` / `rgba(200,16,46,0.2)`          | Destructive fill behind destructive-text; destructive-ghost hover.                                                                                           | `--color-destructive-subtle`                                |
| `--nha-destructive-text`          | `{nha-red-700}` / `#FF8A97`                     | Destructive text and input error messages on destructive-subtle and card (7.1:1 or more).                                                                    | `--color-destructive-text`                                  |
| `--nha-destructive-border`        | `{nha-red-100}` / `rgba(200,16,46,0.36)`        | Border of destructive Alerts and Badges; input error border tint.                                                                                            | `--color-destructive-border`                                |
| `--nha-info`                      | `{nha-blue-500}`                                | Solid info colour: status dots, icons.                                                                                                                       | `--color-info`                                              |
| `--nha-info-subtle`               | `{nha-blue-50}` / `rgba(47,107,219,0.18)`       | Info fill behind info-foreground.                                                                                                                            | `--color-info-subtle`                                       |
| `--nha-info-foreground`           | `{nha-blue-700}` / `#93B5F5`                    | Info text on info-subtle (7.9:1 light, 7.3:1 dark).                                                                                                          | `--color-info-foreground`                                   |
| `--nha-info-border`               | `{nha-blue-100}` / `rgba(47,107,219,0.34)`      | Border of info Alerts and Badges.                                                                                                                            | `--color-info-border`                                       |
| `--nha-neutral-subtle`            | `{nha-gray-50}` / `{nha-gray-800}`              | Neutral Badge fill.                                                                                                                                          | `--color-neutral-subtle`                                    |
| `--nha-neutral-foreground`        | `{nha-gray-600}` / `{nha-gray-300}`             | Neutral Badge text on neutral-subtle (7.4:1 light, 7.0:1 dark).                                                                                              | `--color-neutral-foreground`                                |
| `--nha-neutral-border`            | `{nha-gray-150}` / `{nha-gray-700}`             | Neutral Badge border.                                                                                                                                        | `--color-neutral-border`                                    |
| `--nha-link`                      | `{nha-foreground}`                              | Link text: ink, underlined with border-strong.                                                                                                               | `--color-link`                                              |
| `--nha-link-hover`                | `{nha-indicator-hover}`                         | Link hover: ember, underline turns currentColor.                                                                                                             | `--color-link-hover`                                        |
| `--nha-overlay`                   | `rgba(15,15,14,0.45)` / `rgba(0,0,0,0.65)`      | Dialog and drawer backdrop (gray-950 at 45% light, black at 65% dark).                                                                                       | `--color-overlay`                                           |
| `--nha-positive`                  | `{nha-green-600}` / `#6FD69B`                   | Good deltas in StatCards and sparklines, on card (4.8:1 light, 10.0:1 dark).                                                                                 | `--color-positive`                                          |
| `--nha-negative`                  | `{nha-red-600}` / `#FF8A97`                     | Bad deltas in StatCards and sparklines, on card (7.5:1 light, 7.9:1 dark).                                                                                   | `--color-negative`                                          |
| `--nha-chart-1`                   | `{nha-ember-500}`                               | Chart series 1 (ember). Series keep this fixed order.                                                                                                        | – Charts are not ported yet; the first chart exposes these. |
| `--nha-chart-2`                   | `{nha-blue-500}`                                | Chart series 2 (blue).                                                                                                                                       | – Charts are not ported yet; the first chart exposes these. |
| `--nha-chart-3`                   | `{nha-teal-500}`                                | Chart series 3 (teal).                                                                                                                                       | – Charts are not ported yet; the first chart exposes these. |
| `--nha-chart-4`                   | `{nha-flare-500}`                               | Chart series 4 (flare).                                                                                                                                      | – Charts are not ported yet; the first chart exposes these. |
| `--nha-chart-5`                   | `{nha-violet-500}`                              | Chart series 5 (violet).                                                                                                                                     | – Charts are not ported yet; the first chart exposes these. |
| `--nha-chart-6`                   | `{nha-gray-400}` / `{nha-gray-500}`             | Chart series 6 (gray) and comparison periods as a dashed line.                                                                                               | – Charts are not ported yet; the first chart exposes these. |
| `--nha-chart-grid`                | `{nha-gray-100}` / `{nha-gray-800}`             | Dashed chart gridlines.                                                                                                                                      | – Charts are not ported yet; the first chart exposes these. |
| `--nha-chart-axis`                | `{nha-gray-500}` / `{nha-gray-400}`             | Chart axis labels, 11px (5.4:1 light, 5.1:1 dark on card).                                                                                                   | – Charts are not ported yet; the first chart exposes these. |
| `--nha-chart-track`               | `{nha-gray-100}` / `{nha-gray-800}`             | Donut and progress tracks behind the value.                                                                                                                  | – Charts are not ported yet; the first chart exposes these. |
| `--nha-member-red`                | `#D63A3A` / `#F06B6B`                           | Member colour Red, strong tone: the avatar ring and the calendar event's bar (3:1 on card).                                                                  | `--color-member-red`                                        |
| `--nha-member-red-subtle`         | `#FDECEC` / `#432928`                           | Member colour Red, tint: behind avatar initials and calendar events.                                                                                         | `--color-member-red-subtle`                                 |
| `--nha-member-red-foreground`     | `#9E1F1F` / `#FFB3B3`                           | Member colour Red, text tone on its tint (4.5:1).                                                                                                            | `--color-member-red-foreground`                             |
| `--nha-member-orange`             | `#D15A06` / `#F58A3D`                           | Member colour Orange, strong tone: the avatar ring and the calendar event's bar (3:1 on card).                                                               | `--color-member-orange`                                     |
| `--nha-member-orange-subtle`      | `#FFF0E3` / `#442F1F`                           | Member colour Orange, tint: behind avatar initials and calendar events.                                                                                      | `--color-member-orange-subtle`                              |
| `--nha-member-orange-foreground`  | `#8F3C00` / `#FFC196`                           | Member colour Orange, text tone on its tint (4.5:1).                                                                                                         | `--color-member-orange-foreground`                          |
| `--nha-member-yellow`             | `#A77C00` / `#E8B43A`                           | Member colour Yellow, strong tone: the avatar ring and the calendar event's bar (3:1 on card).                                                               | `--color-member-yellow`                                     |
| `--nha-member-yellow-subtle`      | `#FFF6D6` / `#42371E`                           | Member colour Yellow, tint: behind avatar initials and calendar events.                                                                                      | `--color-member-yellow-subtle`                              |
| `--nha-member-yellow-foreground`  | `#6E5200` / `#F6D88A`                           | Member colour Yellow, text tone on its tint (4.5:1).                                                                                                         | `--color-member-yellow-foreground`                          |
| `--nha-member-green`              | `#2B9149` / `#4CC472`                           | Member colour Green, strong tone: the avatar ring and the calendar event's bar (3:1 on card).                                                                | `--color-member-green`                                      |
| `--nha-member-green-subtle`       | `#E6F6EA` / `#223A29`                           | Member colour Green, tint: behind avatar initials and calendar events.                                                                                       | `--color-member-green-subtle`                               |
| `--nha-member-green-foreground`   | `#1B6331` / `#A3E6B6`                           | Member colour Green, text tone on its tint (4.5:1).                                                                                                          | `--color-member-green-foreground`                           |
| `--nha-member-teal`               | `#0F8A7E` / `#33BFB0`                           | Member colour Teal, strong tone: the avatar ring and the calendar event's bar (3:1 on card).                                                                 | `--color-member-teal`                                       |
| `--nha-member-teal-subtle`        | `#E1F5F2` / `#1D3936`                           | Member colour Teal, tint: behind avatar initials and calendar events.                                                                                        | `--color-member-teal-subtle`                                |
| `--nha-member-teal-foreground`    | `#0A5C55` / `#94E2D9`                           | Member colour Teal, text tone on its tint (4.5:1).                                                                                                           | `--color-member-teal-foreground`                            |
| `--nha-member-blue`               | `#2F6BDB` / `#6A9BF0`                           | Member colour Blue, strong tone: the avatar ring and the calendar event's bar (3:1 on card).                                                                 | `--color-member-blue`                                       |
| `--nha-member-blue-subtle`        | `#E8EFFC` / `#283242`                           | Member colour Blue, tint: behind avatar initials and calendar events.                                                                                        | `--color-member-blue-subtle`                                |
| `--nha-member-blue-foreground`    | `#1D4699` / `#B5CDF8`                           | Member colour Blue, text tone on its tint (4.5:1).                                                                                                           | `--color-member-blue-foreground`                            |
| `--nha-member-violet`             | `#7C5CD6` / `#A48CF0`                           | Member colour Violet, strong tone: the avatar ring and the calendar event's bar (3:1 on card).                                                               | `--color-member-violet`                                     |
| `--nha-member-violet-subtle`      | `#F0EBFC` / `#342F42`                           | Member colour Violet, tint: behind avatar initials and calendar events.                                                                                      | `--color-member-violet-subtle`                              |
| `--nha-member-violet-foreground`  | `#5032A6` / `#D2C5F8`                           | Member colour Violet, text tone on its tint (4.5:1).                                                                                                         | `--color-member-violet-foreground`                          |
| `--nha-member-pink`               | `#CC3D88` / `#EF75B4`                           | Member colour Pink, strong tone: the avatar ring and the calendar event's bar (3:1 on card).                                                                 | `--color-member-pink`                                       |
| `--nha-member-pink-subtle`        | `#FCEBF4` / `#432B36`                           | Member colour Pink, tint: behind avatar initials and calendar events.                                                                                        | `--color-member-pink-subtle`                                |
| `--nha-member-pink-foreground`    | `#951D5D` / `#F9BCDC`                           | Member colour Pink, text tone on its tint (4.5:1).                                                                                                           | `--color-member-pink-foreground`                            |

### Type roles

| Class                | Font                         | Usage                                                                                                           |
| -------------------- | ---------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `type-page-title`    | 600 24px/1.25 sans, -0.015em | Page titles in PageHeader (type-page-title); tight tracking.                                                    |
| `type-section-title` | 600 18px/1.4 sans            | Section titles (type-section-title).                                                                            |
| `type-card-title`    | 600 16px/1.4 sans            | Card titles (type-card-title).                                                                                  |
| `type-body`          | 400 16px/1.5 sans            | Body copy, table cells and every text input (type-body); the page default. 16px, so phones don't zoom on focus. |
| `type-body-sm`       | 400 14px/1.45 sans           | Dense UI text and descriptions (type-body-sm).                                                                  |
| `type-label`         | 500 14px/1.3 sans            | Form labels, buttons, nav items (type-label).                                                                   |
| `type-caption`       | 400 14px/1.4 sans            | Captions, hints and helper text (type-caption).                                                                 |
| `type-metric`        | 600 30px/1.1 sans, -0.015em  | Big KPI values, tabular figures (type-metric).                                                                  |
| `type-metric-sm`     | 600 24px/1.15 sans, -0.015em | Smaller KPI values (type-metric-sm).                                                                            |
| `type-overline`      | 500 14px/1.2 mono, 0.06em    | 14px uppercase overlines: sidebar section labels (type-overline), tracking-caps.                                |
| `type-mono`          | 400 14px/1.5 mono            | IDs, codes, timestamps, keyboard hints (type-mono).                                                             |

### Spacing and sizes

| Token                           | Value (light / dark) | Usage                                                                                                 | In Tailwind                                            |
| ------------------------------- | -------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `--nha-space-0`                 | `0`                  | No gap.                                                                                               | – A multiple of --spacing (space-1): `p-5` is space-5. |
| `--nha-space-px`                | `1px`                | 1px step.                                                                                             | – A multiple of --spacing (space-1): `p-5` is space-5. |
| `--nha-space-0-5`               | `2px`                | 2px step.                                                                                             | – A multiple of --spacing (space-1): `p-5` is space-5. |
| `--nha-space-1`                 | `4px`                | The 4px base step every spacing value is built on.                                                    | `--spacing`                                            |
| `--nha-space-1-5`               | `6px`                | 6px: the low end of padding inside controls (6–12px).                                                 | – A multiple of --spacing (space-1): `p-5` is space-5. |
| `--nha-space-2`                 | `8px`                | 8px: the gap between controls.                                                                        | – A multiple of --spacing (space-1): `p-5` is space-5. |
| `--nha-space-2-5`               | `10px`               | 10px step: the gap beside an input's icon, a member swatch.                                           | – A multiple of --spacing (space-1): `p-5` is space-5. |
| `--nha-space-3`                 | `12px`               | 12px: the high end of padding inside controls.                                                        | – A multiple of --spacing (space-1): `p-5` is space-5. |
| `--nha-space-3-5`               | `14px`               | 14px step: the side padding of inputs, chips and ghost buttons; a badge's icon.                       | – A multiple of --spacing (space-1): `p-5` is space-5. |
| `--nha-space-4`                 | `16px`               | Between cards.                                                                                        | – A multiple of --spacing (space-1): `p-5` is space-5. |
| `--nha-space-4-5`               | `18px`               | 18px step: an icon inside a chip or a round checkbox.                                                 | – A multiple of --spacing (space-1): `p-5` is space-5. |
| `--nha-space-5`                 | `20px`               | Card padding (card-padding).                                                                          | – A multiple of --spacing (space-1): `p-5` is space-5. |
| `--nha-space-6`                 | `24px`               | Page padding (page-padding).                                                                          | – A multiple of --spacing (space-1): `p-5` is space-5. |
| `--nha-space-7`                 | `28px`               | 28px step: the phone's round checkbox.                                                                | – A multiple of --spacing (space-1): `p-5` is space-5. |
| `--nha-space-8`                 | `32px`               | 32px step.                                                                                            | – A multiple of --spacing (space-1): `p-5` is space-5. |
| `--nha-space-10`                | `40px`               | 40px step.                                                                                            | – A multiple of --spacing (space-1): `p-5` is space-5. |
| `--nha-space-12`                | `48px`               | 48px step: the phone's smallest touch target (mobile-app 0014).                                       | – A multiple of --spacing (space-1): `p-5` is space-5. |
| `--nha-space-13`                | `52px`               | 52px step: the phone's switch track.                                                                  | – A multiple of --spacing (space-1): `p-5` is space-5. |
| `--nha-space-14`                | `56px`               | 56px step: the phone's list row (mobile-app 0014).                                                    | – A multiple of --spacing (space-1): `p-5` is space-5. |
| `--nha-space-16`                | `64px`               | 64px step.                                                                                            | – A multiple of --spacing (space-1): `p-5` is space-5. |
| `--nha-space-18`                | `72px`               | 72px step: the phone's two-line list row (mobile-app 0014).                                           | – A multiple of --spacing (space-1): `p-5` is space-5. |
| `--nha-space-24`                | `96px`               | 96px step: the phone's largest avatar.                                                                | – A multiple of --spacing (space-1): `p-5` is space-5. |
| `--nha-control-md`              | `44px`               | Default control height and the smallest touch target: buttons, inputs, selects, the hit-area utility. | `--spacing-control-md`                                 |
| `--nha-control-lg`              | `48px`               | Large control height.                                                                                 | `--spacing-control-lg`                                 |
| `--nha-row-default`             | `44px`               | Default row height: tables, lists, menus.                                                             | `--spacing-row`                                        |
| `--nha-row-relaxed`             | `52px`               | Relaxed table row height.                                                                             | `--spacing-row-relaxed`                                |
| `--nha-sidebar-width`           | `240px`              | Fixed sidebar width.                                                                                  | `--spacing-sidebar`                                    |
| `--nha-sidebar-collapsed`       | `56px`               | Collapsed (icons-only) sidebar width.                                                                 | `--spacing-sidebar-collapsed`                          |
| `--nha-topbar-height`           | `56px`               | Sticky topbar height.                                                                                 | `--spacing-topbar`                                     |
| `--nha-bottom-bar-height`       | `64px`               | Phone bottom bar height, above the bottom safe area.                                                  | `--spacing-bottom-bar`                                 |
| `--nha-dock-tab-height`         | `54px`               | Phone only: a tab under the dock's row, so the dock is 124px high with tabs.                          | – Phone only: the web has no dock to draw with it.     |
| `--nha-option-tile-height`      | `76px`               | Phone only: an option tile, four in a row.                                                            | – Phone only: the web has no dock to draw with it.     |
| `--nha-option-tile-height-tall` | `88px`               | Phone only: an option tile, three in a row.                                                           | – Phone only: the web has no dock to draw with it.     |
| `--nha-page-padding`            | `32px`               | Padding around page content from 768px; 16px (space-4) on phones.                                     | `--spacing-page`                                       |
| `--nha-card-padding`            | `20px`               | Card body padding.                                                                                    | `--spacing-card`                                       |
| `--nha-field-xs`                | `112px`              | Field width: numbers.                                                                                 | `--container-field-xs`                                 |
| `--nha-field-sm`                | `144px`              | Field width: times.                                                                                   | `--container-field-sm`                                 |
| `--nha-field-md`                | `176px`              | Field width: dates and short selects.                                                                 | `--container-field-md`                                 |
| `--nha-field-lg`                | `272px`              | Field width: long selects.                                                                            | `--container-field-lg`                                 |
| `--nha-form-max`                | `560px`              | Maximum width of a form, and of a form's dialog.                                                      | `--container-form`                                     |
| `--nha-aside-width`             | `328px`              | Side column of a page about one thing, beside its content from 1024px.                                | `--container-aside`                                    |
| `--nha-content-narrow`          | `720px`              | Maximum width of a short message page, such as an error.                                              | `--container-content-narrow`                           |
| `--nha-content-max`             | `1440px`             | Maximum content width.                                                                                | `--container-content`                                  |

### Radius

| Token               | Value (light / dark) | Usage                                                                     | In Tailwind                                        |
| ------------------- | -------------------- | ------------------------------------------------------------------------- | -------------------------------------------------- |
| `--nha-radius-xs`   | `6px`                | 6px step.                                                                 | `--radius-xs`                                      |
| `--nha-radius-sm`   | `8px`                | Rows and menu items.                                                      | `--radius-sm`                                      |
| `--nha-radius-md`   | `12px`               | Controls: buttons, inputs, selects.                                       | `--radius-md`                                      |
| `--nha-radius-lg`   | `16px`               | Cards, menus and toasts.                                                  | `--radius-lg`                                      |
| `--nha-radius-xl`   | `20px`               | Dialogs, and sheets on phones at the top.                                 | `--radius-xl`                                      |
| `--nha-radius-full` | `999px`              | Pills (filter Tags, Switches, badges) and circles (avatars, status dots). | `--radius-full`                                    |
| `--nha-dock-radius` | `32px`               | Phone only: the dock.                                                     | – Phone only: the web has no dock to draw with it. |
| `--nha-lead-radius` | `14px`               | Phone only: the icon tile in a row's lead slot.                           | – Phone only: the web has no dock to draw with it. |

### Shadows and focus

| Token               | Value (light / dark)                                                                                                                      | Usage                                                                                                 | In Tailwind     |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | --------------- |
| `--nha-shadow-xs`   | `0 1px 2px rgba(16,16,15,.05)` / `0 0 0 1px rgba(255,255,255,.04)`                                                                        | Buttons and fields.                                                                                   | `--shadow-xs`   |
| `--nha-shadow-sm`   | `0 1px 2px rgba(16,16,15,.04), 0 2px 6px -2px rgba(16,16,15,.06)` / `0 1px 2px rgba(0,0,0,.4), 0 2px 6px -2px rgba(0,0,0,.4)`             | Cards.                                                                                                | `--shadow-sm`   |
| `--nha-shadow-md`   | `0 4px 12px -2px rgba(16,16,15,.08), 0 1px 3px rgba(16,16,15,.05)` / `0 4px 12px -2px rgba(0,0,0,.5), 0 0 0 1px rgba(255,255,255,.06)`    | Raised panels (sign-in card, raised Card) and a clickable card's hover.                               | `--shadow-md`   |
| `--nha-shadow-lg`   | `0 16px 40px -8px rgba(16,16,15,.18), 0 2px 6px rgba(16,16,15,.06)` / `0 16px 40px -8px rgba(0,0,0,.65), 0 0 0 1px rgba(255,255,255,.08)` | Anything floating: menus, tooltips, dialogs, drawers, toasts, chart tooltips.                         | `--shadow-lg`   |
| `--nha-shadow-halo` | `0 0 0 3px var(--nha-ring-halo)`                                                                                                          | A field being typed in: the 3px halo outside its ring edge (focus elsewhere is the 2px ring outline). | `--shadow-halo` |

### Blur

| Token                | Value (light / dark) | Usage                                                                 | In Tailwind      |
| -------------------- | -------------------- | --------------------------------------------------------------------- | ---------------- |
| `--nha-overlay-blur` | `8px`                | Dialog and drawer backdrop: blurs the page behind the overlay colour. | `--blur-overlay` |

### Font weights

| Token                   | Value (light / dark) | Usage                             | In Tailwind              |
| ----------------------- | -------------------- | --------------------------------- | ------------------------ |
| `--nha-weight-regular`  | `400`                | Body text.                        | `--font-weight-normal`   |
| `--nha-weight-medium`   | `500`                | Labels, buttons, overlines.       | `--font-weight-medium`   |
| `--nha-weight-semibold` | `600`                | Titles, metrics and the wordmark. | `--font-weight-semibold` |

### Font sizes

| Token               | Value (light / dark) | Usage                                                             | In Tailwind                                                 |
| ------------------- | -------------------- | ----------------------------------------------------------------- | ----------------------------------------------------------- |
| `--nha-text-sm`     | `14px`               | The smallest text: labels, captions, overlines, small body, mono. | – Font sizes are set by the type-* roles, never one by one. |
| `--nha-text-status` | `15px`               | Phone only: the header's status line, chips and segments.         | – Phone only: the web has no dock to draw with it.          |
| `--nha-text-md`     | `16px`               | Body and card titles.                                             | – Font sizes are set by the type-* roles, never one by one. |
| `--nha-text-lg`     | `18px`               | Section titles.                                                   | – Font sizes are set by the type-* roles, never one by one. |
| `--nha-text-xl`     | `20px`               | 20px step.                                                        | – Font sizes are set by the type-* roles, never one by one. |
| `--nha-text-panel`  | `22px`               | Phone only: the title of a pushed screen and of the dock's panel. | – Phone only: the web has no dock to draw with it.          |
| `--nha-text-2xl`    | `24px`               | Page titles, small metrics.                                       | – Font sizes are set by the type-* roles, never one by one. |
| `--nha-text-3xl`    | `30px`               | Metrics.                                                          | – Font sizes are set by the type-* roles, never one by one. |
| `--nha-text-4xl`    | `36px`               | Largest step; no display sizes beyond it.                         | – Font sizes are set by the type-* roles, never one by one. |

### Line heights

| Token                  | Value (light / dark) | Usage                           | In Tailwind        |
| ---------------------- | -------------------- | ------------------------------- | ------------------ |
| `--nha-leading-tight`  | `1.15`               | Metrics and single-line titles. | `--leading-tight`  |
| `--nha-leading-snug`   | `1.3`                | Labels.                         | `--leading-snug`   |
| `--nha-leading-normal` | `1.5`                | Body.                           | `--leading-normal` |

### Letter spacing

| Token                   | Value (light / dark) | Usage                                  | In Tailwind         |
| ----------------------- | -------------------- | -------------------------------------- | ------------------- |
| `--nha-tracking-tight`  | `-0.015em`           | Titles, metrics and the wordmark only. | `--tracking-tight`  |
| `--nha-tracking-normal` | `0`                  | Everything else.                       | `--tracking-normal` |
| `--nha-tracking-caps`   | `0.06em`             | Uppercase overlines.                   | `--tracking-caps`   |

### Border width

| Token                | Value (light / dark) | Usage                              | In Tailwind                        |
| -------------------- | -------------------- | ---------------------------------- | ---------------------------------- |
| `--nha-border-width` | `1px`                | Every hairline and control border. | – Tailwind's `border` is this 1px. |

### Durations

| Token                    | Value (light / dark) | Usage                                                          | In Tailwind        |
| ------------------------ | -------------------- | -------------------------------------------------------------- | ------------------ |
| `--nha-duration-instant` | `80ms`               | Button press.                                                  | `duration-instant` |
| `--nha-duration-fast`    | `120ms`              | Hover and colour changes.                                      | `duration-fast`    |
| `--nha-duration-base`    | `200ms`              | Menus and switches.                                            | `duration-base`    |
| `--nha-duration-slow`    | `280ms`              | Drawers.                                                       | `duration-slow`    |
| `--nha-duration-exit`    | `150ms`              | Exits: closing dialogs, sheets and toasts, list items leaving. | `duration-exit`    |

### Easings

| Token               | Value (light / dark)        | Usage                                               | In Tailwind     |
| ------------------- | --------------------------- | --------------------------------------------------- | --------------- |
| `--nha-ease-out`    | `cubic-bezier(.2,.8,.2,1)`  | Default easing for every transition, and entrances. | `--ease-out`    |
| `--nha-ease-in`     | `cubic-bezier(.4,0,1,1)`    | Exits.                                              | `--ease-in`     |
| `--nha-ease-in-out` | `cubic-bezier(.65,0,.35,1)` | Symmetric moves.                                    | `--ease-in-out` |
| `--nha-ease-sheet`  | `cubic-bezier(.32,.72,0,1)` | Phone sheets sliding up and down.                   | `--ease-sheet`  |

### Scales

| Token               | Value (light / dark) | Usage                            | In Tailwind   |
| ------------------- | -------------------- | -------------------------------- | ------------- |
| `--nha-press-scale` | `0.97`               | Buttons and chips while pressed. | `scale-press` |

### Z-index

| Token              | Value (light / dark) | Usage                            | In Tailwind  |
| ------------------ | -------------------- | -------------------------------- | ------------ |
| `--nha-z-base`     | `0`                  | Base layer.                      | `z-base`     |
| `--nha-z-sticky`   | `100`                | Sticky topbar and table headers. | `z-sticky`   |
| `--nha-z-dropdown` | `200`                | Menus and selects.               | `z-dropdown` |
| `--nha-z-drawer`   | `300`                | Drawers.                         | `z-drawer`   |
| `--nha-z-modal`    | `400`                | Dialogs.                         | `z-modal`    |
| `--nha-z-toast`    | `500`                | Toasts.                          | `z-toast`    |
| `--nha-z-tooltip`  | `600`                | Tooltips.                        | `z-tooltip`  |

<!-- token-reference:end -->
