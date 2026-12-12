# 0008: Long sessions on own devices, short on shared ones

Sessions last the same for every role: weeks on a member's own device, hours on
a shared one. A recent sign-in guards sensitive actions instead.

- **Status:** agreed, 2026-12-12, in [Grilling: roles, permissions and account options](/tasks/a8f5b576-9a21-4017-9323-5fea0d4399ad).

## Context

not-unreachable ends an admin's session after 30 minutes unused (12 hours at
most) and a user's after 2 hours (7 days at most), and asks for a sign-in
within 10 minutes for sensitive changes
([sign-in research](../research/not-unreachable-sign-in.md#security-measures)).
A family app on a phone is opened daily, often by an admin parent. Sessions
are server-side, as cookie or bearer token
([architecture 0007](../../architecture/decisions/0007-mobile-app-authentication.md)).

## Decision

- The same lifetimes for every role.
- **Own device** (web or app): ends after 30 days unused, 180 days at most.
- **Shared device** ([0007](0007-shared-devices.md)): ends after 1 hour
  unused, 12 hours at most.
- Admins can change these four values.
- A **recent sign-in** (within the last 10 minutes) is needed to change a
  password, sign-in methods or second factors, and for admin changes; the
  member confirms with a sign-in method to renew it.

## Reasons

- A phone app that asks for sign-in every week gets abandoned.
- The recent-sign-in rule protects risky actions without short sessions.

## Alternatives rejected

- **not-unreachable's lifetimes:** built for a separate admin interface, too
  short for everyday family use.
- **No expiry:** a lost or forgotten session would stay valid for good.
