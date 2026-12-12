# 0015: An audit log of security events only, read by admins

The audit log records security events, never what members do in modules.
Admins read it; each member sees their own sign-ins and sessions.

- **Status:** agreed, 2026-12-12, in [Grilling: roles, permissions and account options](/tasks/a8f5b576-9a21-4017-9323-5fea0d4399ad).

## Context

not-unreachable's audit log is append-only and read by its admin with filters
and CSV export, kept 365 days by default
([account options research](../research/not-unreachable-account-options.md#account-options)).
Recording members' everyday actions would feel like watching the family.

## Decision

- The **audit log** records security events: sign-ins and failed sign-ins,
  sessions, second factors, passwords, invitations and set-up links, members
  added, changed or removed, roles, admin marks and permissions, sign-in
  providers, module switches and settings.
- Each event has who, what, target, outcome, time, IP and user agent, never a
  secret. It never records what members do in modules.
- **Admins** read it, with filters. Each **member** sees their own sign-ins
  and sessions on their account.
- Kept 365 days by default; admins can change that.

## Reasons

- Gives admins what they need to spot a break-in.
- Leaves the family's everyday life unlogged.

## Alternatives rejected

- **Security events and module actions:** watching the family.
- **No audit log:** a break-in would go unnoticed.
