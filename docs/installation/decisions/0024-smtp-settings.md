# 0024: SMTP is set in Admin Settings, with the password sealed in the database

An admin sets the mail server in Admin Settings › Email, on the web only. The
settings are one row in the database, and the password is stored only sealed
with a key derived from `secret.key`.

- **Status:** agreed, 2026-12-16, in [Email foundation](/tasks/db03b4bd-483d-4f98-8538-9a8e65bdf282).

## Context

Email is sent only when a mail server is set
([architecture 0020](../../architecture/decisions/0020-email.md)). The
installation has an env file for what the server needs before it can start,
and the secret key for what it keeps sealed
([0008](0008-secret-key-in-archives.md)). Web push keys and SSO client secrets
are already stored sealed
([notifications 0005](../../notifications/decisions/0005-web-push.md),
[accounts 0002](../../accounts-and-access/decisions/0002-sso-providers.md)).

## Decision

- **Where:** Admin Settings › Email, not the env file. An admin changes it
  without a shell and without a restart.
- **Stored in** the table `email_settings`: one row for the family. No row
  means email is off. The row holds the host, port, security (`tls`,
  `starttls` or `none`), username, password, sender address and sender name.
- **The password** is stored only sealed by `SealedBox` (AES-256-GCM, key from
  `secret.key` by HKDF), under the purpose `smtp-password` and bound to the
  family id, as the web push keys and SSO client secrets are.
- **No route answers it,** only `passwordSet`. A change leaves the password as
  it is when it is left out, and clears it when it is `null`.
- **Backups:** a backup restored with the same `secret.key` keeps working
  ([0008](0008-secret-key-in-archives.md)). Restored with another key, the
  password no longer opens and the admin types it again.
- **Audit:** each change is `settings.changed` with `setting: "email"`. It
  shows the password only as set or not set, and whether a new one was saved.
- **Send test email** sends a test email in the admin's language and shows why
  it failed. It is limited to 5 a minute per admin.
- **Timeouts:** 10 s each for the connection, the greeting and the socket.
- **Web only:** the settings are not in the mobile app.
- **Routes:** `GET /api/v1/settings/email`, `PUT /api/v1/settings/email` and
  `POST /api/v1/settings/email/test`.

## Reasons

- A family changes its mail account now and then; the settings screen is
  where an admin looks.
- The sealed password is no more readable in a database copy than the keys
  already there, and a backup with its key stays working.
- A limit on the test stops the screen from being used to hammer a server.

## Alternatives rejected

- **Settings in the env file:** needs a shell and a restart, and a password in
  plain text beside the config.
- **The password in plain text in the database:** readable in every backup.
