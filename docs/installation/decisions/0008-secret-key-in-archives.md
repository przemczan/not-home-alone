# 0008: The secret key is inside every backup archive

An archive off the server holds the secret key with the database and the
files, so it restores everything on a new server.

- **Status:** agreed, 2026-12-12, in [Grilling: installation and the helper service](/tasks/7f60e272-1252-4645-9773-4a9b09063f51).

## Context

not-unreachable leaves its master key out of backups and tells the admin to
keep a copy apart; without it, restored second factors and encrypted settings
are lost ([helpers research](../research/not-unreachable-helpers.md#backup-unit-and-timer)).
NotHomeAlone has one secret, `secret.key` ([0004](0004-install-script.md)),
and its archives go to a folder off the server ([0007](0007-backups.md)).

## Decision

- Each archive holds `secret.key` with the database and the files.
- **Whoever holds an archive holds everything, the key included.** The spec
  and the install's last message say so.
- Archives belong to the service user, mode 0600.

## Note, 2026-12-13: the key before the install script

The second-factor build reads the key from `$CREDENTIALS_DIRECTORY/secret.key`
when systemd gives it, else from `<DATA_DIR>/secret.key`, which the server
makes once (32 random bytes, mode 0600) when neither exists; the server
commands read it the same way. Any other length refuses to start. The unit
has no `LoadCredential=` until the install script makes the credential file
([deploy/README.md](../../../deploy/README.md#the-secret-key)), so a hand
install keeps its key in the data folder.

## Note, 2026-12-13: web push keys

The VAPID keys of web push are derived from `secret.key` and stored nowhere
([notifications 0005](../../notifications/decisions/0005-web-push.md)). A
restore from an archive keeps them, so devices keep their push. A new
`secret.key` makes every subscription invalid, and devices subscribe again
when their member signs in.

## Reasons

- Families lose a separately kept key; an archive that restores alone is what
  they need when the server dies.
- An archive is already as private as the family data it holds: messages,
  photos and password hashes.

## Alternatives rejected

- **Key kept apart, as in not-unreachable:** a lost key costs every member
  their second factor on the day the server is replaced.
