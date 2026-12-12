# Family hub: what the design system lacks

The components and patterns NotHomeAlone's five modules need that
not-unreachable's design system does not have, each with the feature that needs
it and the nearest existing part. A gap list, not a design; read on 2026-12-12.

## How to read this

- The inventory of what exists is
  [not-unreachable-design-system.md](not-unreachable-design-system.md); `ds/`
  is not-unreachable's `packages/design-system/` at commit `cfaf7b9`.
- What each module does comes from its spec and from the familyhub.pl
  research in [product/research](../../product/README.md); those files are
  cited by name. Which familyhub.pl features NotHomeAlone keeps is open in each
  module's README, so a gap here is needed only if its feature is kept.
- **Nearest part** is what a builder would start from; "none" means new.
- Colours, tone, mobile-first and the logo stay open: a gap that hangs on one
  says so and leaves it.

## Events (calendar)

| Gap | Needed for | Nearest part |
|---|---|---|
| Month view: a grid of days with event chips and "+N more" | "Month" view (`familyhub-calendar.md`, screens) | none |
| Week and 3-day views: time columns with event blocks, all-day row, overlap layout | "Week", "3 Days" views (`familyhub-calendar.md`) | none |
| Agenda (list) view: events grouped by day with time ranges | "List" view, "Upcoming", "Events this month" (`familyhub-calendar.md`) | Timeline (`groups` per day), which has no time range or member colour |
| View switcher and "Today" | the calendar's view buttons (`familyhub-calendar.md`) | SegmentedControl, Button |
| Event card / chip: title, time, category, member colours, "Live" state | every view and "Live Events" (`familyhub-calendar.md`) | Card, Badge |
| Date and time range picker with all-day | "Add event" dialog (`familyhub-calendar.md`, flow 1) | ExpiryPicker's native `datetime-local` Input |
| Repeat picker ("Daily", "Weekly", "Monthly" …) | "Repeat" (`familyhub-calendar.md`, flow 2) | Select |
| Reminder list editor: add / remove "{n} minutes before" rows | "Manage Reminders" (`familyhub-calendar.md`, flow 4) | Field, Select, IconButton |
| Rating input (stars or similar) | "Event Memories" rating (`familyhub-calendar.md`, flow 7) | none |

## Chat

| Gap | Needed for | Nearest part |
|---|---|---|
| Chat bubble: own vs. others' side, sender Avatar and name, time, "edited" | the message list (`familyhub-chat.md`, screens) | none |
| Message list: grouped by sender and day, "Load older messages" on top, sticks to the newest | the message list (`familyhub-chat.md`) | Timeline's day groups; Pagination is the wrong direction |
| Composer: growing text box, photo button, send, @mention suggestions | "Type a message... Use @ to mention someone" (`familyhub-chat.md`) | Textarea, Combobox, IconButton |
| Reply preview: quoted message in a bubble and above the composer | "Reply" (`familyhub-chat.md`, message actions) | none |
| Reaction picker and reaction counts under a bubble | 24 emoji reactions (`familyhub-chat.md`, flow 5) | Menu, Tag (`count`); the "no emoji" writing rule needs revisiting |
| Image attachment preview: thumbnail grid in a bubble, up to 5, with upload progress | "Send photos" (`familyhub-chat.md`, flow 3) | ProgressBar; DropZone and UploadQueue at a smaller scale |
| Image viewer (full screen, swipe between photos) | opening a shared photo; event photos (`familyhub-calendar.md`, flow 7) | Dialog |
| Typing indicator | "{name} is typing..." (`familyhub-chat.md`) | none |
| Pinned messages panel | "Pinned Messages" (`familyhub-chat.md`, flow 7) | Drawer |
| Room list with unread counts | themed rooms (`familyhub-chat.md`) | Sidebar items, Badge |
| PIN entry, masked | encryption 4-digit PIN (`familyhub-chat.md`, flow 10) | CodeInput with `length={4}` (default 6); it shows the digits, so masking is the gap |
| "Send to chat" shared card | sharing a list or task into chat (`familyhub-chat.md`, flow 9) | Card |

## Shopping list

| Gap | Needed for | Nearest part |
|---|---|---|
| Checklist row: tap the whole row to tick, struck-through when bought, who ticked it | "Tick off" (`familyhub-shopping-list.md`, flow 4) | Checkbox, which is a form control with a label, not a full-width row |
| Swipe actions on a row (delete, edit) | quick edits one-handed in the shop | none |
| Quick-add input: one line, Enter to add, splits on comma / new line | "Quick add" (`familyhub-shopping-list.md`, flow 2) | Input; the splitting is behaviour, not style |
| Quantity stepper and unit | "Quantity", "Unit" (`familyhub-shopping-list.md`, add item dialog) | Input with `suffix` |
| Grouped list with collapsible "Bought" section | items by category, "Show/Hide purchased" (`familyhub-shopping-list.md`) | Disclosure |
| List picker with pinned lists first | the list panel (`familyhub-shopping-list.md`) | SelectMenu, Tabs |

## Notes

| Gap | Needed for | Nearest part |
|---|---|---|
| Note card grid (masonry or columns), coloured background, "Pinned" then "Other" | the notes page (`familyhub-notes.md`, screens) | Card; background colours have no token |
| Colour swatch picker | note "Background color", folder "Color" (`familyhub-notes.md`) | SegmentedControl's radio pattern; no swatch component |
| Checklist inside a note, with indent for sub-items | "Create list" (`familyhub-notes.md`, flow 2) | Checkbox; see the checklist row above |
| Voice recorder and player | "Voice note" (`familyhub-notes.md`, flow 3) | none |
| Drawing canvas | drawing notes (`familyhub-notes.md`) | none |
| Rich-text editor | event "Description" with "advanced editor" (`familyhub-calendar.md`) | Textarea |

## Tasks

| Gap | Needed for | Nearest part |
|---|---|---|
| Task card: title, category, priority, points, assignee Avatar, due state, Complete / Approve | the task card (`familyhub-tasks.md`, screens) | Card, Badge, Avatar, Button |
| Due-state badges ("Due today", "Overdue") | the task card (`familyhub-tasks.md`) | Badge tones |
| Member picker ("Assign to" a member or "Anyone") | create task; event "Assign To" (`familyhub-tasks.md`, `familyhub-calendar.md`) | SelectMenu, Avatar |
| Points and leaderboard rows | "Monthly Leaderboard" (`familyhub-tasks.md`) | DataTable; `type-metric` |
| Completion feedback for a child (a clear "done" moment) | "Complete" by a child (`familyhub-tasks.md`, flow 2) | Toast; how playful is the tone Grilling's |

## Across modules

### Colour per member

- Events, tasks and chat show whose something is; a fixed colour per member
  lets a glance answer that. Avatar picks one of six subtle/fg pairs from a
  hash of the name (`ds/src/components/Avatar/Avatar.tsx`), so two members can
  share a colour and a renamed member changes colour. `--chart-1…6` is the
  only other fixed series (`ds/src/tokens.css`).
- Needed: a member colour token set (light and dark, readable as fill and as
  text) and a way to store the member's choice. Which colours is the
  brand-colour Grilling's.

### Avatars and member chips

| Gap | Needed for | Nearest part |
|---|---|---|
| Member chip: Avatar + name, removable | assignees, event members, "Surprise for (hide from)" (`familyhub-calendar.md`) | Tag (`onRemove`), Avatar |
| Avatar stack with "+N" | events and tasks with several members | Avatar |
| Avatar with member colour ring and presence dot | chat, member lists | Avatar |
| Avatar upload and crop | profile with avatar (`familyhub-overview.md`, account) | none |

### Navigation and layout on phones

| Gap | Needed for | Nearest part |
|---|---|---|
| Bottom navigation: five module destinations, badge counts | one-handed use in the shop (`familyhub-overview.md`, PWA on phones) | Sidebar items; AppShell has no phone variant |
| Responsive shell: one layout that switches navigation by width | the same web app on phone and desktop (`familyhub-overview.md`) | AppShell; the package defines no breakpoint use |
| Bottom sheet | add item, event details, message actions on a phone | Drawer (side only) |
| Floating add button | "Add event", "Add Task", new note on a phone | Button |
| Pull to refresh, safe-area padding | installed PWA (`familyhub-overview.md`) | none |
| Dashboard tiles ("Today at a glance", "To buy" count) | the dashboard (`familyhub-shopping-list.md`) | Card, `type-metric` |

### Touch and children

- Touch-target size: controls default to 32px and IconButton `xs` to 24px
  (`ds/src/tokens.css`, `--control-*`); a touch size, or a rule, is missing.
- Larger, more readable type for children: body is 14px, dense UI 13px
  (`ds/README.md`, "Base"). How large is for the mobile-first Grilling.
- A non-reading cue: icons beside every module and status, as Icon's map has
  no family glyphs (meal, chore, pet, school) yet
  (`ds/src/components/Icon/icons.ts`).

### Empty states and feedback

- EmptyState exists (`ds/src/components/EmptyState/EmptyState.tsx`); the gap
  is family copy and, maybe, illustrations for each module's first use
  (no list yet, no event this week, no message yet). Whether illustrations
  fit is the tone Grilling's.
- Live updates need a quiet "changed by {member}" cue on a row that changes
  under the user ([live-updates](../../live-updates/README.md)); nothing exists.
- Skeleton loading is not ported (`docs/design/design-system.md`, "Port decisions").
