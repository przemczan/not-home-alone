# Accounts and access

How members sign in, what account options they have, and what each member may
see and do through roles and permissions.

- [spec.md](spec.md): what is known about sign-in, accounts, roles and permissions.

## Decisions

None yet.

## Research

- [research/not-unreachable-sign-in.md](research/not-unreachable-sign-in.md): not-unreachable's sign-in providers, sign-in paths and security measures, marked for a family.
- [research/not-unreachable-account-options.md](research/not-unreachable-account-options.md): not-unreachable's account options, invitations and admin actions, marked for a family, with the open choices.

## Links

- [Docs index](../README.md)
- [product](../product/spec.md#glossary): the glossary (member, role, permission).
- [modules](../modules/README.md): permissions per module, and switching modules on or off.
- Reference: not-unreachable's `docs/design/domain.md` (sign-in, second factor, SSO providers, invitations).

## Open questions

- Do all members sign in through an SSO provider, as not-unreachable's users do, or may members (children too) have a password? (Grilling)
- How does a member join: an invitation link, an email invitation, or added by an admin? Sign-up closed, joining by invitation, is [decided](../product/decisions/0013-accounts-modules-platform-candidates.md). (Grilling)
- Which roles exist (such as admin, parent, child, guest), and are they fixed or defined by the instance? (Grilling)
- Are permissions also set per item (a private note, a shared list), beyond the per-module edit, view or none [decided](../product/decisions/0013-accounts-modules-platform-candidates.md)? (Grilling)
- How does a child without email sign in, and how does a parent reset their password? The account is [decided](../product/decisions/0013-accounts-modules-platform-candidates.md). (Grilling)
- Which account options does a member have: profile, avatar, linked sign-ins, second factor, sessions, deleting the account? (Grilling)
- Is there an audit log of security events, as in not-unreachable, and who reads it? (Grilling)
- Which SSO providers are offered beside generic OIDC, which is [decided](../product/decisions/0013-accounts-modules-platform-candidates.md): Google, and GitHub too? (Grilling)
- How many admins may an instance have: one, as in not-unreachable, or every parent? (Grilling)
- What may a parent do to a child's account: edit the profile, manage linked sign-ins, end sessions, read private items? (Grilling)
- How long do sessions last on shared family devices and phones, and can a device stay signed in for the household rather than one member? (Grilling)
- How does a member sign in from the native mobile app through an SSO provider and get its bearer token? The token's transport is [decided](../architecture/decisions/0007-mobile-app-authentication.md). (Grilling)
- Can a member delete their own account, and what happens to the items they shared when a member is removed? (Grilling)
