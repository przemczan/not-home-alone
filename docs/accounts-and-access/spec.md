# Accounts and access spec

NotHomeAlone has many members on one instance, each with roles and
permissions, and signs them in the way not-unreachable does. This page holds
only what is known so far; the open questions are in the
[README](README.md#open-questions).

## Sign-in and account options

- The sign-in providers are the same as not-unreachable's.
- The account options are the same as not-unreachable's.
- What those are in detail, and what changes for a family, is for the
  research and grilling Tasks to settle. For orientation, not-unreachable
  today has (its `docs/design/domain.md`):
  - an admin who signs in with a password and always a second factor
    (authenticator app or passkey), with recovery codes;
  - users who sign in only through an SSO provider: Google, GitHub or a
    generic OIDC provider, which the admin sets up;
  - invitations, and re-link links for a user who lost their provider
    account;
  - server-side sessions a user can see and end.

## Members, roles and permissions

- The app is fully multi-user: every member has their own account.
- Members hold roles, and roles carry permissions.
- The approach to roles and permissions is not chosen yet; it is to be
  discussed with the user.
