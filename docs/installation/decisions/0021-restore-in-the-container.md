# 0021: In the container, restore runs in a one-off container while the app is stopped

The admin stops the app's container, runs `restore` in a one-off container
from the same image, then starts the app again. The data volume's lock keeps a
server and a restore from running together.

- **Status:** agreed, 2026-12-12, in [Grilling: installation leftovers: update and backup screens, alerts, the container image](/tasks/ed2fd3fa-2295-4f18-a632-8f9a1bedb4d6).

## Context

`restore` stops the service, keeps the current data as a snapshot, puts back
the backup and starts the service ([0009](0009-restore-command.md)). In the
container the server is the container's main process. Stopping it stops the
container, and `docker compose exec` needs the container running
([0002](0002-install-methods.md)). Archives are on the data volume or the
optional backup-target mount ([0007](0007-backups.md)).

## Decision

- **Three commands,** in the docs:

  ```sh
  docker compose stop nothomealone
  docker compose run --rm nothomealone nothomealone restore <path>
  docker compose start nothomealone
  ```

- **The image's entrypoint** runs the server when given no arguments, and the
  command when given one.
- **In the container, restore skips its own stop and start.** It takes the
  data volume's lock, and refuses if a server holds it. Then it keeps the
  current data as a snapshot and puts back the database, the files and, from
  an archive, `secret.key`.
- **The archive** is read from the data volume or the backup-target mount,
  both of which the one-off container has from the Compose file.
- **One guard:** the server and `restore` both take the data volume's lock.
  A restore can't run under a server, and a second server can't start while
  a restore runs.

> The data volume's lock is the one guard. The server and restore must both
> take it, so a second server can't start while a restore runs. (the answerer)

## Reasons

- The same command and steps as on the host, with only the stop and start
  around it moved to Compose.
- No maintenance mode to build inside the server for a rare job.

## Alternatives rejected

- **`exec` into the running container, with a maintenance mode in the
  server that restore reloads in place:** a second, rarely tested path
  through the server.
- **Restore from Settings over HTTP:** the app would replace its own data
  while serving, and restore stays a server command
  ([0015](0015-backups-screen.md)).
