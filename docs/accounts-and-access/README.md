# Accounts and access

How members sign in, what account options they have, and what each member may
see and do through roles and permissions.

- [spec.md](spec.md): what is known about sign-in, accounts, roles and permissions.

## Decisions

None yet.

## Research

None yet.

## Links

- [Docs index](../README.md)
- [product](../product/spec.md#glossary): the glossary (member, role, permission).
- [modules](../modules/README.md): permissions per module, and switching modules on or off.
- Reference: not-unreachable's `docs/design/domain.md` (sign-in, second factor, SSO providers, invitations).

## Open questions

- Which of not-unreachable's sign-in providers and account options carry over as they are, and what must change for a family? (Research)
- Do all members sign in through an SSO provider, as not-unreachable's users do, or may members (children too) have a password? (Grilling)
- How does a member join: an invitation link, an email invitation, or added by an admin? (Grilling)
- Which roles exist (such as admin, parent, child, guest), and are they fixed or defined by the instance? (Grilling)
- Are permissions set per module, per item (a private note, a shared list), or both? (Grilling)
- Can a member without an email address, such as a young child, have an account? (Grilling)
- Which account options does a member have: profile, avatar, linked sign-ins, second factor, sessions, deleting the account? (Grilling)
- Is there an audit log of security events, as in not-unreachable, and who reads it? (Grilling)
