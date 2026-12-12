# 0024: `reset-admin` and `setup-link` are in the audit log; other admins are alerted

Both server commands write an audit entry by "server command". After a
`reset-admin`, every other admin also gets an admin alert.

- **Status:** agreed, 2026-12-12, in [Grilling: accounts leftovers: role defaults per module, rate limits, reset-admin, the family's name](/tasks/a7230541-a728-40af-bed9-e0ad2f07ba48).

## Context

`sudo nothomealone reset-admin <username>` prints a one-time, 1-hour link
where a locked-out admin sets a new password and second factor;
`setup-link` prints a set-up link while no admin exists
([installation 0011](../../installation/decisions/0011-admin-commands.md)).
The audit log records security events, set-up links among them
([0015](0015-audit-log.md)). not-unreachable records its `reset-admin` as
`admin.reset`, by the system, with the sign-in methods removed.

## Decision

- **`reset-admin`** writes an "admin reset" entry. Its actor is "server
  command", and it names the admin, what was reset (password, second
  factors) and that the admin's sessions ended.
- **Using the link** is its own entry, as for any set-up link.
- **`setup-link`** writes the same kind of entry: a set-up link made by
  "server command".
- **Every other admin** gets an admin alert, as a platform notification
  ([notifications](../../notifications/spec.md#admin-alerts)), that this admin
  was reset from the server.

## Reasons

- A reset changes an admin's sign-in methods, the event the audit log is
  for.
- With several admins ([0010](0010-several-admins.md)), the others learn at
  once that one was reset outside the app.

## Alternatives rejected

- **Audit entries without an alert:** the other admins learn only if they
  read the log.
- **No entry, since server access is outside the app:** a reset would leave
  no trace where admins look.
