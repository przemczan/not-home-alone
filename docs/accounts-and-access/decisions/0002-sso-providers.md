# 0002: Google, GitHub and generic OIDC as SSO providers

An admin can set up Google, GitHub and any generic OpenID Connect provider, as
in not-unreachable; only enabled providers show on the sign-in page.

- **Status:** agreed, 2026-12-12, in [Grilling: roles, permissions and account options](/tasks/a8f5b576-9a21-4017-9323-5fea0d4399ad). Extended by [0029](0029-facebook-and-microsoft-sign-in.md), which adds Facebook and Microsoft, and [0030](0030-apple-sign-in.md), which adds Apple.

## Context

not-unreachable offers Google, GitHub (OAuth 2) and generic OIDC, set up by
its admin on **Settings → Sign-in providers**
([sign-in research](../research/not-unreachable-sign-in.md#sign-in-providers)).
Generic OIDC is already decided
([product 0013](../../product/decisions/0013-accounts-modules-platform-candidates.md));
GitHub is a developer's provider few family members have.

## Decision

- The SSO providers are **Google**, **GitHub** and **generic OIDC**, any
  number of each, set up by an admin as in not-unreachable: name, client ID,
  write-only client secret encrypted at rest, an enabled switch, and the
  redirect URI to register.
- Only enabled providers show on the sign-in page.
- A sign-in matches only on (issuer, subject), never by email. A provider with
  linked sign-ins can be disabled, not removed, and its issuer can't change.
- Each sign-in refreshes the link's email and verified flag
  ([0027](0027-confirmed-email.md)); matching stays (issuer, subject) only.

## Reasons

- Carrying not-unreachable's providers over costs nothing.
- A provider the admin doesn't enable never shows, so GitHub adds no clutter.
- Matching on (issuer, subject) suits children, whose provider email may be a
  parent's.

## Alternatives rejected

- **Google and generic OIDC only:** drops working code for no gain.
- **Generic OIDC only:** makes the common Google case harder to set up.
