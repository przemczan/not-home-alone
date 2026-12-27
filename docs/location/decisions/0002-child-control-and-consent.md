# 0002: A Parent hands a Child control of their own location; the family is told

A per-Child setting, "Decides about their own location", is off by default.
While off, the Child can't pause, and Parents are notified when the Child's
location goes off. Any Parent turns it on or off, and the others are told.
Once on, the Child shares like a Parent, and their location is private from
anyone they don't share with.

- **Status:** agreed, 2026-12-19, with the user, in [Grilling: who shares with whom, and consent for older children](/tasks/6ebd97f8-9f80-46e6-9c56-591e0344a5b6).

## Context

[0001](0001-family-map-and-who-shares.md) chose research Option 3: a Parent
hands each Child control when ready. This ADR settles that control.

- The Android app can't stop anyone revoking the location permission or
  switching the phone off; it can only show that it happened
  ([sharing and consent](../research/sharing-and-consent.md#parts-every-option-shares)).
- A Child's birthday year is optional
  ([accounts 0020](../../accounts-and-access/decisions/0020-profile-birthday.md)),
  so the app can't always know a Child's age.
- Any Parent runs a Child's account, and nobody reads a Child's private items
  ([accounts 0012](../../accounts-and-access/decisions/0012-parent-manages-child.md)).
- The research suggested 13 and 16, Polish law's ages for being heard and for
  digital consent, as prompts
  ([legal summary](../research/sharing-and-consent.md#gdpr-art-8-and-the-polish-age-of-16)).

## Decision

- **The setting:** "Decides about their own location", per Child, off by
  default. It is a setting on the Child, not a role
  ([accounts 0009](../../accounts-and-access/decisions/0009-roles.md)).
- **Turning it on:** any Parent, alone. Every other Parent is told.
- **Turning it off:** any Parent, alone. The Child and every other Parent are
  told.
- **No age prompts.** The app doesn't prompt at any age and never hands
  control over by itself; the Parents decide when.
- **A Child without control:**
  - shares with every Parent, as [0001](0001-family-map-and-who-shares.md)
    says, and can't pause or stop in the app;
  - only a Parent stops their sharing, by the Child's module permission
    ([0001](0001-family-map-and-who-shares.md#decision));
  - when the Child's location goes off, because location is off in Android
    or the phone stops reporting, the map shows it under the Child and every
    Parent gets a notification.
- **What the Child sees:** a one-time notice when their sharing starts, saying
  that they share and with whom. No permanent note is required.
- **A Child with control** shares like a Parent
  ([0001](0001-family-map-and-who-shares.md#decision)): they choose per member
  whom to share with, and may pause for a set time or stop. Parents see
  "Paused until …" or "Not sharing", never nothing.
- **Private items:** a Child's location is not a private item while the Child
  has no control. Once they have control, it is shared only by their choice,
  so it is private from anyone they don't share with, Parents and admins
  included, as accounts 0012 says for private items.

- **Added 2026-12-19:** 2 hours without a new position counts as a Child's
  location going off; the phone reporting location off or the permission
  revoked counts at once. When control is handed over, the Child goes on
  sharing with every Parent until they change it. Answered by the CTO in Auto mode on [Location: complete spec and build plan](/tasks/5b201a92-bcdd-461e-86bd-896a35b4b139).
- **Added 2026-12-27:** after a position whose phone said it stays silent until it
  moves, the wait is 24 hours instead of 2. An iPhone at rest sends nothing, so
  each night at home would tell every Parent that the location went off. 24 hours
  cover a night and a school day; an occasional false notice after a full day at
  home is better than hearing of a dead phone two days late. Any newer position
  without the mark brings back the 2 hours. Answered by the CTO in Auto mode on
  [Sharing this phone's location on iOS](/tasks/5b38601f-b716-45b2-b5c4-507a2e51170a).

## Reasons

- Parents of a young Child get the certainty the Idea asks for: no pause, and
  a notification when the location goes off, as the app can't prevent it.
- One switch is easy to explain and fits how families grow; any Parent may
  use it, as any Parent runs a Child's account, and telling the others keeps
  it a family matter.
- Taking control back is possible but never silent: the Child is told.
- The birthday year is optional and families differ, so the Parents decide
  the moment rather than an age.
- A Child with control is never invisible to their Parents: "Not sharing"
  says a choice was made, so it becomes a conversation, not a mystery.

## Alternatives rejected

- **A Child without control may pause, and any Parent may end the pause:**
  pausing is what control hands over; allowing it before blurs the switch.
- **A visible pause the Parents can't end:** the same, with even less
  certainty for a young Child.
- **Only the map shows that the location went off, or only the last known
  spot:** Parents of a Child without control would find out too late.
- **Only an admin hands over control:** any Parent runs a Child's account.
- **Control, once handed over, can't be taken back, or only with the Child's
  acceptance:** leaves a family no way back in a hard time.
- **Prompts at 13 and 16, or control handed over at 16 automatically:** the
  birthday year is optional, and the user chose no prompts, leaving the
  moment to the Parents.
- **A permanent note on the Child's screen naming whom they share with,** as
  the research assumed for every option
  ([visible to the one shared](../research/sharing-and-consent.md#parts-every-option-shares)):
  the user chose a one-time notice when sharing starts.
- **Parents see nothing when a Child with control doesn't share with them:**
  the family wouldn't know whether the Child chose it or the phone failed.
- **A Child's location is always private, or never:** always would undo
  Option 3's certainty for a young Child; never would leave a Child with
  control no privacy.
