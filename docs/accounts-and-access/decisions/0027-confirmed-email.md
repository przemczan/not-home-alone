# 0027: A member's email counts only once confirmed

`members.email` now means the confirmed email. A typed email waits as pending
and is used for nothing until the member opens the link sent to it.

- **Status:** agreed, 2026-12-17. Amends [0013](0013-profile-and-avatar.md). Adds to [0002](0002-sso-providers.md) and [0026](0026-phone-google-account-sign-in.md).

## Context

[0013](0013-profile-and-avatar.md) lets a member type an optional email, and
nothing checked it. Emails now reach other modules (invitations are already
emailed, [architecture 0020](../../architecture/decisions/0020-email.md)), so a
mistyped or foreign address would send mail to the wrong person, and two
members could claim one address.

## Decision

- **Two columns.** `members.email` is the confirmed email. A typed email waits
  in `members.pending_email` and is used for nothing until confirmed. The
  previous confirmed email stays in use until then.
- **Only the member types their own email** ([0013](0013-profile-and-avatar.md)).
  An admin or a Parent does not set someone else's; that can be added later
  without changing this design.
- **One link confirms.** It is the one email sent to an unconfirmed address:
  single use, valid 24 hours, at `/confirm-email#<token>`. The token is stored
  only as a SHA-256 hash, like set-up links. It can be sent again ("Confirm",
  "Send again"); a newer link voids older ones.
- **Opening it confirms** when the token is unused and unexpired, its member is
  active, and the pending email still equals the link's email. Whoever
  confirms an address first wins: the unique index covers confirmed emails
  only, and the other member gets `email-taken`.
- **Emails stored before this change become pending** (migration 0052).
- **A linked SSO account's email may be chosen as the account email without a
  link, only when verified:** Google always; GitHub when `/user/emails` marks
  it primary and verified; OIDC when the `email_verified` claim is true. Each
  SSO sign-in refreshes the link's email and verified flag. Sign-in matching
  stays on (issuer, subject) only ([0002](0002-sso-providers.md),
  [0026](0026-phone-google-account-sign-in.md)).
- **Without a mail server (SMTP) set,** the typed email stays pending, Account
  says it can't be confirmed yet, and the server refuses to send a link
  (`email-not-set`).
- **Rate limits:** 5 confirmation emails an hour per member (typing and
  sending again share it); 20 a minute per IP on the public confirm route.
- **Audit:** `member.email-confirmation-requested` with `sent`, and
  `member.email-changed` with `change` and `via`. The audit never holds the
  address.
- **Cleanup:** removing a member clears their pending email and links; an
  hourly sweep removes used and expired links.
- **Other modules** get only the confirmed email, through
  `AccountsModule.confirmedEmailOf`.

## Reasons

- Mail goes only to an address its owner opened a link from.
- A unique confirmed email stops two members sharing an address, while a typo
  blocks no one.
- A verified provider email already proves ownership, so asking again is noise.

## Alternatives rejected

- **Trusting a typed email at once:** mail to the wrong person.
- **Matching SSO sign-ins by email:** against [0002](0002-sso-providers.md).
- **An admin or a Parent setting another member's email:** not needed now.
