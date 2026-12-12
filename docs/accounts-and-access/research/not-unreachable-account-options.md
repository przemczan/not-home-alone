# not-unreachable: account options and admin actions

What each not-unreachable account can do for itself and what the admin can do
to other accounts, each marked carry over, adapt or needs a decision for a
family, then the open choices for "Grilling: roles, permissions and account options".

Source paths, marks and the family cases are as in
[not-unreachable-sign-in.md](not-unreachable-sign-in.md#how-to-read-this).

## Account options

- **Profile.** An account is a username (lowercase `[a-z0-9._-]{3,32}`, fixed
  for good because the home folder is named after it), an email (always set for
  the admin, optional for a user), a display name and a role. **Settings →
  Profile** changes the display name freely and the email with a recent
  sign-in. Sources: `domain.md` Glossary, "Account"; `contracts/accounts.ts`
  (`accountSchema`); `contracts/account-settings.ts` (`profileChangeSchema`).
  **Adapt:** the optional email already allows a child without one; a fixed
  username matters less without home folders, and a child may want to rename.
- **Avatar.** None to upload: an account has no picture field, so the design
  system's `Avatar`, which could show an image URL, always shows initials in a
  colour picked by a hash of the name. Sources: `contracts/accounts.ts`
  (`accountSchema`); `packages/design-system/src/components/Avatar/Avatar.tsx`;
  `apps/web/src/admin/users.tsx` (name only, no `src`). **Needs a
  decision:** in a family app, a photo or a picked picture tells children apart
  faster than initials, but an upload needs storage and moderation.
- **Password.** Only the admin has one; changing it needs the current one and a
  recent sign-in, and signs out every other session. Sources:
  `contracts/account-settings.ts` (password route, `access: "admin"`);
  `threat-model.md` T1. **Needs a decision:** tied to whether members may have a
  password (see the sign-in note).
- **Linked sign-ins.** **Settings → Linked sign-ins** lists the account's
  links and adds one (**Link**, with a recent sign-in, through the provider).
  An identity is matched by (issuer, subject) only, unique across accounts. A
  user can't unlink their last one; the admin, who has a password, can. Sources:
  `domain.md` Glossary, "Linked sign-in"; `contracts/sso.ts` (linked-sign-in
  routes); `threat-model.md` T9. **Carry over:** a parent can link both Google
  and a work account; the last-link rule keeps anyone from locking themselves out.
- **Re-link link.** A single-use link, valid 1 day, the admin makes from the
  Users screen (with a recent sign-in), emailed when the user has an email and
  SMTP is set. Using it links a new identity, removes the old linked sign-ins
  and signs out every other session. Sources: `domain.md` Glossary, "Re-link
  link"; `contracts/users.ts` (`relink-links` route); `threat-model.md` T9.
  **Carry over:** how a parent gets a child back in after a lost account,
  handed over in person when there is no email.
- **Second factor.** Authenticator app (TOTP, more than one allowed) or passkey;
  10 single-use recovery codes, regenerated only all at once; the last factor
  can't be removed; security notices by email once SMTP is set. Only the admin
  has second factors. Sources: `domain.md` Glossary; `threat-model.md` T10.
  **Needs a decision:** keep it admin-only, or let every member add a passkey
  (also as a passwordless sign-in for children and shared devices).
- **Sessions and signing out elsewhere.** **Settings → Sessions** lists every
  signed-in browser (created, last seen, IP, user agent, this one) and signs
  out any one or all; no cap on concurrent sessions. Sources:
  `contracts/account-settings.ts` (`sessionSummarySchema`, session routes);
  `threat-model.md` T2, residual risk R-A3. **Carry over:** a parent can end a
  session left open on a friend's computer; a device name would help more than
  a user agent.
- **Deleting one's own account.** Not offered: only the admin removes a user.
  Source: `contracts/users.ts` (`removeUserRoute`, `access: "admin"`); no such
  route in `contracts/account-settings.ts`. **Needs a decision:** an adult
  member may expect to leave the family hub; a child should not delete their
  own account.
- **Audit log.** Append-only, read-only in the admin's UI with filters and CSV
  export; records who, what, target, outcome, IP and user agent, never secrets;
  kept 365 days by default (30–3650). Events cover sign-in, sessions, second
  factors, invitations, re-link links, linked sign-ins, settings and files.
  Sources: `threat-model.md` T12; `domain.md` Glossary, "Audit event".
  **Needs a decision:** useful to the admin parent, but recording every member's
  actions in the family's own modules may feel like watching the family.

## Invitations

- The only way a user account comes into being. The admin creates a single-use
  link with an optional email and an expiry (1, 7 by default, or 30 days); it may
  be emailed (needs SMTP) and may require a verified matching email (always for
  an emailed one), which only a provider reporting that email as verified can
  meet. The invitee picks a username and display name, then **Continue with
  <provider>** creates the account, its linked sign-in and its home in one go.
  The admin can list, copy again, resend (emailed only) and revoke. States:
  `pending`, `accepted`, `expired`, `revoked`. Sources: `domain.md` Glossary,
  "Invitation"; `threat-model.md` T1, T9; `docs/install.md`.
- **Adapt:** fits adults with their own provider account; a young child can't
  accept one alone, so a parent would accept it on the child's device or add
  the child directly.

## What the admin can do to other users

- **List and open a user**: username, email, display name, status, quota,
  linked sign-ins (with last use) and home. Source: `contracts/users.ts`
  (`userSchema`, `/api/v1/admin/users`). **Carry over.**
- **Disable and enable**: disabling revokes every session and stops sign-in.
  Sources: `contracts/users.ts` (`changeUserRequestSchema`); `threat-model.md`
  T2. **Carry over:** a parent pauses a child's access.
- **Set a quota**: per user, or the default. Source: `contracts/users.ts`.
  **Needs a decision:** only matters if chat files and images count against a
  member's space.
- **Unlink a sign-in** of a user. Source: `contracts/users.ts`
  (`linked-sign-ins/:link` route). **Carry over.**
- **Send a re-link link**, above. **Carry over.**
- **Remove a user**, keeping or deleting their files, with a recent sign-in;
  removes their links, sessions and pending re-link links. Source:
  `contracts/users.ts` (`removeUserRoute`, `removeUserRequestSchema`).
  **Adapt:** what happens to a removed member's notes, tasks and chat
  messages, which other members share, has no counterpart in a file app.
- **Browse a user's files.** Source: `domain.md`, "The two interfaces after one
  login". **Needs a decision:** whether a parent may read a child's private
  notes and chats is a family rule, not a technical one.
- **Not possible:** edit a user's profile, end one session of a user (only all
  of them, by disabling or re-linking), more than one admin. Sources:
  `contracts/users.ts` (`changeUserRequestSchema` has status and quota only);
  `threat-model.md` residual risks R-A4 and RR-1; `docs/security/review.md`
  (V7.4.5); `domain.md` Glossary, "Admin". **Needs a decision:** a family with two
  parents wants two admins; parents managing children want to edit a child's
  profile and sign-ins.

## Open choices for the Grilling Task

These are for "Grilling: roles, permissions and account options" to decide;
this note takes none.

1. Sign-in for members without an email or provider account (young children):
   a password, a passkey, a parent-made login on a family OIDC server, or a
   PIN on a trusted shared device.
2. Which providers to keep: Google and generic OIDC carry over; GitHub is in
   question.
3. Passkeys and second factors: admin-only as now, or for every member, and as
   a passwordless sign-in.
4. How many admins: one, as now, or every parent.
5. What a parent may do to a child's account: edit the profile, link and unlink
   sign-ins, end sessions, read private items.
6. Session lifetimes for shared family devices and phones, and whether a device
   can stay signed in as "the kitchen tablet" rather than as one member.
7. How a mobile app signs in: SSO through the system browser, then a token the
   API accepts instead of the Strict cookie and the origin check.
8. Avatars: initials only, or an uploaded or picked picture.
9. Whether a member can delete their own account, and what happens to the
   items they shared when a member is removed.
10. What the audit log records about members' actions in modules, and who
    reads it.
