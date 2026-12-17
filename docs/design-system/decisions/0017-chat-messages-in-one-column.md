# 0017: Chat messages in one column

Every chat message sits in one column at every width, as in Slack: the
avatar, the name and the time, then the content. The viewer's own messages
are no longer on the right in Ember: they look like everyone else's (option
A), with the viewer's name in Ember.

- **Status:** agreed, 2026-12-17, in [Chat conversations redesign](/tasks/26e1d2ce-25e4-452b-bcb1-14922bd2ba06): the user chose option A, "every message the same", with their own name in orange.
- **Mockup:** [chat-messages.html](../research/chat-messages.html), options A, B and C, in light and dark, at 1280px and 360px.

## Context

Own messages sit on the right in `--nha-brand`, others' on the left
([spec › Chat](../spec.md#chat)). On a phone that reads well. On a desktop
the eye jumps across a wide gap, and the solid Ember is the loudest thing on
the screen. The user wants one design for every device, taking Slack as the
starting point, and something quieter than orange for their own messages.

## Decision

- **One column:** every message, the viewer's own included, shows the
  member's `Avatar` (`lg`, 40px, from 768px; `md`, 32px, below), their name
  in semibold and the time in mono, then the content as wide as the pane. No
  bubble.
- **Groups:** as today (`group-messages.ts`): the name and avatar head a
  member's messages within 5 minutes; the others show their time in the
  avatar's place on hover, focus or a tap.
- **Own messages (option A):** the same row as everyone else's, found by the
  name and avatar; the name is in `--nha-brand-subtle-foreground` (Ember text,
  7:1 on card in both themes), everyone else's in `--nha-foreground`.
- **Hover and focus:** the row takes `--nha-row-hover`, and the toolbar
  floats over its top right: three quick reactions, More reactions, Reply
  and the message's menu. On touch, a long press opens them in a sheet, as
  today.
- **Mentions of the viewer** (new): `--nha-brand-subtle` across the row and a
  3px `--nha-indicator` bar at its edge.
- **Content:** a reply's quote behind a 3px `--nha-border-strong` bar; links
  and files as cards up to 400px; images up to 400px wide; "(edited)" after
  the text; "Pinned" by the time; `ReactionChips` under the content.
- **Days, New messages, Seen by:** the day is a sticky pill on a rule; New
  messages an Ember line with its label at the end; Seen by stays under the
  last message read, at the end of the line.
- **Composer:** as today, with the reply being written inside its card and
  Send grey until there is something to send.
- **Everywhere:** the web and the Android app take the same rows.

## What changes in earlier decisions

- **[0001](0001-ember-accent.md) and the spec's Colours:** `--nha-brand` is
  no longer behind chat text; "own chat bubble" leaves its uses.
- **[0007](0007-member-colours.md):** "never on chat bubbles" reads "never on
  chat messages"; the avatar still carries the colour.
- **Spec › Chat:** `ChatMessage` replaces `MessageBubble` (no `side`; `own`,
  `sender` on every message, `mentionsViewer`), and `MessageQuote` loses
  `tone="on-accent"`.

## Reasons

- Names and times on one edge make a long conversation easy to scan, and a
  message can use the pane's whole width on a desktop.
- One layout from 360px to 1440px: only the avatar and the padding change.
- Ember stays for what needs attention: a mention of you, New messages,
  your reactions, unread counts.

## Alternatives rejected

- **Left and right on phones, one column on desktops:** the user asked for
  one design for every device.
- **B, own messages on a grey band (`--nha-message-own`), and C, soft
  bubbles under the header:** shown in the mockup; the user chose A.
- **Own messages in a member colour or a lighter Ember fill:** still colour for
  the most common message, and member colours stay off chat text
  ([0007](0007-member-colours.md)).
