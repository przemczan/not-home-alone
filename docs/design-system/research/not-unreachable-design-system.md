# not-unreachable: design system inventory

What not-unreachable's design system holds (tokens, themes, components,
layouts, icons, accessibility, lint rules, packaging, branding seam), each part
marked for a family hub. Facts only, read on 2026-12-12; the choices come later.

## How to read this

- Every path is in not-unreachable's repository (`main`, commit `cfaf7b9`).
  `ds/` is `packages/design-system/`; `design-system.md` is
  `docs/design/design-system.md`, the decision record behind the package.
- **Carry over**: take it as it is. **Adapt**: keep the idea, change the
  detail. **Drop**: a family hub has no use for it.
- The family's view weighs three cases: a phone in one hand in the shop,
  children as users, and touch targets on small screens.
- Colours, tone, mobile-first and the logo are not decided here: they were
  open then and are decided since, as the [README](../README.md#decisions)
  lists. Where a part hangs on one of them, its line says so.

## Origin

- not-unreachable's system is a rebranded port of NotNullSoft Admin's: tokens,
  fonts and writing rules copied, 41 inline-styled JSX components rewritten in
  TypeScript with Tailwind classes, copied once on 2026-11-24 and never pulled
  again (`design-system.md`, "The source, as read" and "How it comes into the repo").
- The ports keep each source component's name, props and look, and fix what
  broke the CSP (`<style>` elements, Lucide from unpkg) and the React-state
  hover (`design-system.md`, "Port decisions").

## Tokens

The source is `ds/tokens/tokens.json`; `ds/scripts/build-tokens.ts` generates
`ds/src/tokens.css` (the only file with raw values) and `ds/src/theme.css`
(the Tailwind 4 mapping). `ds/scripts/theme-mapping.ts` throws on a token that
is neither mapped nor listed as not exposed.

| Group | What it holds (`ds/src/tokens.css`) | Mark | Why |
|---|---|---|---|
| Colour ramps | `--gray-*`, `--ember-*`, `--green-*`, `--amber-*`, `--red-*`, `--blue-*`, `--flare-*`, `--teal-500`, `--violet-500`; not exposed as classes | Carry over | The palette the aliases read from; whether ember stays the accent is the brand-colour Grilling's. |
| Semantic aliases | `--bg`, `--surface*`, `--fg-1/2/3`, `--fg-disabled`, `--border*`, `--accent*`, `--primary*`, `--success/warning/danger/info` with `-subtle/-fg/-border`, `--neutral-*`, `--sidebar-*`, `--overlay` | Carry over | Screens style only through them, so a new brand colour changes one file. |
| Chart colours | `--chart-1…6`, `--chart-grid/axis/track` | Adapt | No chart is planned; their fixed six-colour order is the nearest thing to a colour per member (see [gaps](family-hub-gaps.md#colour-per-member)). |
| Spacing | `--space-*` on a 4px base, `--space-0-5` to `--space-16` | Carry over | A neutral scale; nothing in it is admin-specific. |
| Control and row sizes | `--control-xs/sm/md/lg` 24/28/32/40px; `--row-compact/default/relaxed` 36/44/52px | Adapt | Sized for a mouse: 32px default controls sit under the 44px touch target most phone guidelines ask for. |
| Layout sizes | `--sidebar-width` 240px, `--sidebar-collapsed`, `--topbar-height` 56px, `--page-padding` 24px, `--card-padding` 20px, `--content-max` 1440px | Adapt | Desktop shell sizes; a phone screen needs smaller padding and no sidebar width. |
| Radius | `--radius-xs…xl` 2/4/6/8/12px, `--radius-full`; roles `--radius-control/card/dialog/badge` | Carry over | Roles let a softer look change values without touching screens; the look itself is the tone Grilling's. |
| Type | `--text-2xs…5xl` (13px dense UI, 14px body); role shorthands `--text-page-title`, `--text-body`, `--text-label`, `--text-metric` …, used as `type-*` utilities; weights, line heights, letter spacing | Adapt | Roles carry over; a 13–14px body is small for a phone and for children reading. |
| Fonts | Geist and Geist Mono, variable woff2, SIL OFL (`ds/src/fonts/`) | Carry over | Self-hosted, no CDN; whether a family brand wants another face is the tone Grilling's. |
| Shadows and focus | `--shadow-0…3`, `--focus-ring` (as `shadow-control/raised/floating/focus`) | Carry over | Neutral elevation and a visible focus ring. |
| Motion | `--duration-instant/fast/base/slow` 80–280ms, `--ease-out`, `--ease-in-out`; `prefers-reduced-motion` switch in `theme.css` | Carry over | Short, and already honours reduced motion. |
| Z-index | `--z-base/dropdown/sticky/drawer/modal/toast/tooltip` | Carry over | Layering rules every app needs. |
| Two contrast fixes | `--accent-fill` (ember-600, ~5.3:1 under white text) and `--border-control` (3:1 input borders), checked by `ds/scripts/contrast.test.ts` (`design-system.md`, "Two accessibility fixes") | Carry over | WCAG fixes, whatever the colours become. |

## Themes

- Light and dark: `[data-theme="dark"]` remaps the aliases in `tokens.css`;
  `@custom-variant dark` in `theme.css` (`design-system.md`, "Tokens → Tailwind").
- `ds/src/layouts/AppShell/useTheme.ts` sets `data-theme` on `<html>`, stores
  the choice in `localStorage` (`nu-theme`) and follows `prefers-color-scheme`
  without one; `applyInitialTheme()` runs before first render to avoid a flash.
- **Mark: carry over.** The mechanism fits either answer to the open
  "light and dark, following the system?" question; the answer is the Grilling's.

## Components

Each is a folder `ds/src/components/<Name>/` with `<Name>.tsx`, a test and
`index.ts`, documented by TSDoc. Variants use `cva`; states are CSS variants.

| Component | Mark | Why |
|---|---|---|
| Button, IconButton | Adapt | Keep; sizes need a touch size (IconButton `xs` is 24px). |
| Badge, Tag | Carry over | Status and filter chips: task priority, "Due today", list categories. |
| Avatar (`name`, `src`, `size` xs–xl 20–56px; initials coloured by a name hash over six subtle/fg pairs) | Adapt | The base for member avatars; colour comes from a hash, not from the member (see gaps). |
| Card | Carry over | Note cards, task cards, dashboard tiles. |
| Icon (curated `icons.ts`, 156 lines of `lucide-react` imports, stroke 1.75, 14/16/20px) | Adapt | Keep the curated map; add family glyphs and a larger size for touch. |
| Field, Input, Textarea, Select, Combobox, SelectMenu | Carry over | Forms for events, tasks, items; Combobox fits units and categories. |
| Checkbox, Radio + RadioGroup, Switch, SegmentedControl | Adapt | Checkbox is a form control, not a tap-the-row list item; SegmentedControl fits calendar view switching. |
| PasswordInput, CodeInput | Carry over | Sign-in and two-step paths, if the sign-in research keeps them. |
| Sidebar, Topbar, PageHeader, Breadcrumbs, Tabs, Pagination | Adapt | Desktop navigation; a phone needs another pattern (see gaps). Breadcrumbs and cursor Pagination fit few family screens. |
| DataTable | Adapt | Fits admin lists (members, invitations); family content reads as lists and cards, not tables. |
| DescriptionList | Carry over | Event and task details. |
| Timeline (`groups` per day, `tone`, `action`) | Adapt | Day-grouped list is close to a calendar agenda, but has no time range or member colour. |
| ProgressBar | Carry over | Photo upload in chat; list progress ("4 of 12 bought"). |
| Dialog, Drawer (native `<dialog>`, `showModal()`) | Adapt | Keep; a phone wants a bottom sheet rather than a side Drawer. |
| Menu, Tooltip (native Popover API) | Adapt | Menu fits message and card actions; Tooltip needs hover, which phones lack. |
| Toast (+ `ToastProvider`, `useToast()`), Alert | Carry over | "Item added", errors. |
| EmptyState (`icon`, `title`, `description`, `action`, `compact`) | Carry over | Every module's empty list (see gaps for the family copy). |
| Disclosure | Carry over | Optional form help. |
| CopyField, QrCodePanel | Adapt | Invitation links and app pairing, not share links. |
| DropZone, UploadQueue | Adapt | Chat photo upload uses the idea at a smaller scale; a full upload queue is file-sharing scale. |
| QuotaMeter, ExpiryPicker | Drop | Storage quotas and share-link expiry are file-sharing features. |
| Logo, Wordmark (`ds/src/brand/`) | Adapt | The seam stays; the drawing and name change (see below). |
| Not ported: Skeleton (`design-system.md`, "Port decisions"); charts (LineChart, BarChart, DonutChart, Sparkline), StatCard ("What is renamed or removed") | Drop | Nothing planned needs them; a task leaderboard may later. |

## Layouts and navigation

| Layout (`ds/src/layouts/`) | What it is | Mark | Why |
|---|---|---|---|
| AuthLayout | Centred 380px column, Logo, form Card, caption | Carry over | Sign-in, invitation, first-run setup; already narrow enough for a phone. |
| AppShell (`variant` `admin` / `user`) | Sidebar 240px (56px collapsed) + 56px sticky Topbar (breadcrumbs, theme switch, account Menu), content to 1440px; `user` hides the Sidebar and puts its one item in the Topbar | Adapt | Five modules need five destinations; neither variant has a phone navigation. |
| PublicLayout | Topbar with the Logo only | Drop | Serves the public share page; a family hub has none planned. |

- The shell has no breakpoint of its own: `theme.css` does not reset
  Tailwind's breakpoints, and the whole of `apps/web/src` and the package hold
  nine responsive class uses (`sm:`, `md:`, `xl:`), mostly grid and flex direction.
- Each page opens with PageHeader (title, description, actions, tabs)
  (`design-system.md`, "Components and layouts per screen").

## Icons

- `lucide-react` only, through `Icon` and the curated map
  `ds/src/components/Icon/icons.ts`; a screen needing a glyph adds it there.
  Never a CDN (`design-system.md`, "Enforcement").
- **Mark: carry over** the rule; **adapt** the map and sizes (see Components).

## Accessibility

- WCAG fixes in tokens (above); contrast checked by `ds/scripts/contrast.test.ts`.
- Field wires label, `aria-describedby`, `aria-invalid`; SegmentedControl is a
  `radiogroup` with roving focus; Tabs are a `tablist` or a `nav` with
  `aria-current`; Dialog and Drawer trap focus natively; DataTable sorts with
  `aria-sort` (`design-system.md`, "Port decisions").
- Hover, press, focus states are CSS, so they work by keyboard.
- `prefers-reduced-motion` honoured in `theme.css`.
- **Mark: carry over.** Missing for a family: touch-target size and text
  readable by children; see [gaps](family-hub-gaps.md).

## Writing rules

- `ds/README.md`, "CONTENT FUNDAMENTALS": sentence case, verb + object
  buttons, confirm titles as questions, past-tense toasts, empty states say
  why and what to do, no emoji, no exclamation marks.
- **Mark: adapt.** The structure carries over; the voice for a family (and
  whether emoji are allowed, as chat reactions need) is the tone Grilling's.

## Lint and enforcement

All errors, in `ds/lint/adherence.oxlintrc.json`, which the root
`.oxlintrc.json` `extends`; rules in `ds/lint/plugin/`, each with a test;
`ds/lint/fixtures/bad-screen.tsx` trips every rule (`design-system.md`, "Enforcement").

| Rule | Catches | Mark |
|---|---|---|
| `nu-design-system/no-arbitrary-values` | `w-[13px]`, `bg-[#0af]` | Carry over |
| `nu-design-system/no-raw-style-values` | hex, `rgb()`, lengths, font names in strings | Carry over |
| `nu-design-system/no-inline-style` | `style` except custom properties | Carry over |
| `nu-design-system/no-style-element` | `<style>` in JSX | Carry over |
| `nu-design-system/no-unknown-classes` | classes the theme doesn't generate (asks Tailwind's design system) | Carry over |
| `no-restricted-imports` | deep imports, other UI kits and icon sets, extra `.css` imports | Carry over |
| `react/no-danger`, `no-restricted-globals` | `dangerouslySetInnerHTML`; CDN globals | Carry over |
| `scripts/check-brand.ts` (in `pnpm lint`) | any NotNullSoft name under `apps/`, `packages/`, `deploy/` | Adapt: check for not-unreachable's name instead |

- Tests in `ds/test/`: `csp-safe.test.tsx` (components render under the CSP)
  and `no-cdn.test.ts` (no off-origin URL in `ds/src`). **Carry over.**
- Rule prefix `nu-` and the `--nu-*` custom properties name not-unreachable.
  **Adapt:** renamed with the package.

## Packaging and consumption

- Workspace package `@not-unreachable/design-system`, private, ships source
  (`"."` is `src/index.ts`), compiled by the web app's Vite build
  (`ds/package.json`).
- Exports only `"."`, `./tokens.css`, `./theme.css`,
  `./lint/adherence.oxlintrc.json` and the brand's static files.
- Peers: React 19, Tailwind 4; deps `class-variance-authority`, `clsx`,
  `lucide-react`, `tailwind-merge` (`ds/package.json`).
- The web app's one CSS file imports `theme.css` and `@source`s the package
  (`apps/web/src/main.css`); 59 files in `apps/web/src` import the package.
- **Mark: adapt.** The shape fits; the name and how the copy is made are the
  architecture domain's ([architecture](../../architecture/README.md)).

## Branding seam

- All brand lives in `ds/src/brand/`: `product-name.ts` (`PRODUCT_NAME`),
  `mark.ts` (the one drawing), `Logo.tsx` (`variant` horizontal / mark,
  `tone` auto / light / dark / mono-ink / mono-white from `tone.ts`),
  `Wordmark.tsx` (live text in Geist), `NOTICE.md`.
- `ds/scripts/render-brand-icons.ts` writes every static file (`logo-mark*.svg`,
  `logo-lockup*.svg`, `favicon.svg`, `apple-touch-icon.png`, `icon-512.png`)
  from `mark.ts` and the tokens; `ds/src/brand/brand-files.test.ts` fails on drift.
- The rebrand from NotNullSoft Admin's touched only this folder, the README,
  token comments, the `nns-` prefix and the brand check
  (`design-system.md`, "What is renamed or removed").
- **Mark: adapt.** The seam is what a second rebrand changes: name, drawing,
  prefix, brand check. The logo itself is the Prototype's.
