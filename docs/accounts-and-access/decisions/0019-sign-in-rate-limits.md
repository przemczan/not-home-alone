# 0019: Sign-in limits count a household's failures, not its sign-ins

not-unreachable's sign-in limits, with the per-IP ceiling counting failed
attempts only and the overall API limit keyed by session once signed in, so
a household behind one router signs in at once.

- **Status:** agreed, 2026-12-12, in [Grilling: accounts leftovers: role defaults per module, rate limits, reset-admin, the family's name](/tasks/a7230541-a728-40af-bed9-e0ad2f07ba48).
  This was a Task question, settled from not-unreachable's code and the
  research, and stated in the Grilling's Decision without objection.

## Context

Passwords follow not-unreachable's rules, rate limits included
([0001](0001-sign-in-methods.md)). In not-unreachable
([research](../research/not-unreachable-sign-in.md#security-measures)):

- The sign-in limit is keyed by IP only and counts every attempt, successful
  ones too: 10 a minute and 50 an hour. An SSO sign-in counts twice, at its
  start and at its callback.
- After 5 failures from one IP for one account, each further try waits 1 s,
  doubling up to 60 s.
- 20 failures in an hour lock the account for 15 minutes.
- Second factors allow 5 failures per 15 minutes per session, and 10 an
  hour per account.
- The overall API limit is 600 requests a minute per IP.

A household shares one public IP behind its router, so six members signing
in by SSO would pass 10 a minute.

## Decision

Kept from not-unreachable:

- The **delay** keyed by account and IP: after 5 failures, 1 s doubling to
  60 s, forgotten after an hour.
- The **account lock**: 20 failures in an hour, from any IP, lock it for 15
  minutes, never for good.
- The **second-factor limits**, and 20 a minute per IP on invitation and
  set-up link pages.
- The client IP comes from trusted proxies only; IPv6 is grouped by /64.

Changed for a family:

- The **per-IP ceiling** counts failed attempts only: 30 a minute and 100 an
  hour. Admins change this one pair of numbers; no other limit is a
  setting.
- The **overall API limit**, 600 requests a minute, is keyed by session once
  signed in, and by IP before.
- Hits are recorded in the [audit log](0015-audit-log.md), once per window.
- Local network addresses are not exempt.

> I don't object to the rate limits settled from sources, so record them as
> an ADR. Keep the admin-changeable ceiling to one pair of numbers (per
> minute and per hour) with the defaults you gave. Don't add more settings
> for it. (the answerer)

## Reasons

- Successful sign-ins never use up the household's limit. Thirty failures a
  minute still stop a password spray across accounts.
- The delay and the lock guard each account, whatever the IP.
- Keying signed-in requests by session stops one busy device slowing the
  rest of the family.
- A device on the home Wi-Fi, such as a visitor's, is still an attacker
  that the limits must cover.

## Alternatives rejected

- **not-unreachable's limits as they are:** a family signing in after an
  update hits 10 a minute.
- **Raise the per-IP limit and keep counting every attempt:** a large
  number that still counts the family's own sign-ins.
- **Exempt private IPs:** removes every limit for whoever is on the Wi-Fi,
  and for every client when a tunnel or proxy is misconfigured.
