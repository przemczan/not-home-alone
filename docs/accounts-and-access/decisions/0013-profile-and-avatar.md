# 0013: A profile with a member colour and an uploaded avatar

A member's profile is a display name, a username they may change, an optional
email, a language and a member colour; the avatar is a photo, or initials.

- **Status:** Amended by [0027](0027-confirmed-email.md) (the email counts only once confirmed), 2026-12-17. Agreed 2026-12-12, in [Grilling: roles, permissions and account options](/tasks/a8f5b576-9a21-4017-9323-5fea0d4399ad).

## Context

not-unreachable's username is fixed because it names a home folder, and its
avatar is always initials
([account options research](../research/not-unreachable-account-options.md#account-options)).
Each member picks a language ([product 0003](../../product/decisions/0003-ui-languages.md)),
the calendar has a colour per member ([product 0010](../../product/decisions/0010-calendar-scope.md)),
and file storage is decided ([architecture 0008](../../architecture/decisions/0008-file-storage.md)).

## Decision

- **Profile:** display name; username, unique, which the member may change;
  optional email ([0006](0006-members-without-email.md)); language; **member
  colour**, used by the calendar and the avatar.
- **Avatar:** an uploaded photo, or initials in the member colour when there
  is none.
- Changing the email needs a recent sign-in ([0008](0008-session-lifetimes.md)).
- The email is confirmed by a link and used for nothing until then ([0027](0027-confirmed-email.md)).

## Reasons

- In a family a face tells children apart faster than initials.
- No home folder ties the username, so a child may rename.
- A family hub needs no moderation of avatars.

## Alternatives rejected

- **Initials only:** harder to tell members apart.
- **A picture from a built-in set:** less personal, and storage is there anyway.
