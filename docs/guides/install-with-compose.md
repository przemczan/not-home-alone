# Install with Docker Compose

Run NotHomeAlone as one container with Docker Compose, make the first admin,
and later update, move to a new address or remove it. The exact commands and
every setting are in [deploy/container/README.md](../../deploy/container/README.md).

## What you need

- **A Linux server with Docker and its Compose plugin,** on x86-64 or arm64.
- **The address members will open,** with `https://` and no path. It becomes
  `PUBLIC_ORIGIN`, and passkeys work only at that address. Pick it with
  [the Caddy guide](reach-it-with-a-domain-caddy.md) if you have a domain, or
  [the Tailscale guide](reach-it-with-tailscale.md) if you don't.

The container uses the host's network and the app listens on `127.0.0.1`
only (port `8470` unless you set `LISTEN_PORT`). Nothing reaches it until
Caddy or `tailscale serve` is in front, the same as for the script install.
"Connection refused" from another machine is expected; why, and what
listening on `0.0.0.0` would cost, is in
[the script install guide](install-with-the-script.md#i-cant-reach-it-from-another-machine).

## Install

In a folder of your own, such as `/opt/nothomealone`:

1. Download `compose.yaml` from the latest release.
2. Write `.env` beside it with your address:
   `PUBLIC_ORIGIN=https://home.example.org`.
3. Make `secret.key`: 32 random bytes, owned by the container's user (uid
   10001) and readable by it alone. Keep a copy somewhere safe.
4. Start it: `docker compose up -d`.
5. Ask for the first admin's set-up link (next section).

Each step's exact command is in
[First start](../../deploy/container/README.md#first-start). To check the
release's signature and pin the image to its digest, see
[Checking a release and pinning the image](../../deploy/container/README.md#checking-a-release-and-pinning-the-image).

## The first admin

The container has no installer to print the link, so ask for it:

```sh
docker compose exec nothomealone nothomealone setup-link
```

Open the link and create the first admin account. It lasts 1 hour and works
once; run the command again for a new one while no admin exists.

## Update

The image tag in `compose.yaml` follows the major version: `1`, or `0.Y`
while the major is 0. In the folder with `compose.yaml`:

```sh
docker compose pull && docker compose up -d
```

- A new major version never arrives by itself. When the release notes say so,
  edit the tag in `compose.yaml`, then pull and start again.
- If you pinned the image to a digest, a pull brings nothing new: put the new
  release's digest in `compose.yaml`, then run `docker compose up -d`.
- **Settings › Updates** shows when a newer release is out, with these
  commands, but doesn't update the container itself.
- The server asks GitHub for a newer release every 6 hours. To turn that
  off, add `UPDATE_CHECK=false` to `.env` and run `docker compose up -d`.

Before a new major version, take a backup
([backups and restore](backups-and-restore.md#back-up-now)).

## Change the address

1. Edit `PUBLIC_ORIGIN` in `.env`.
2. Run `docker compose up -d`.
3. Change your proxy for the new address: Caddy's site, or the Tailscale
   machine name.

> **Passkeys stop working when the host name changes.** A passkey belongs to
> the host name in `PUBLIC_ORIGIN`, so every member signs in with their
> password or a sign-in provider and adds a new passkey. Sign-in providers
> need the new redirect URI too
> ([Sign-in providers](../../deploy/README.md#sign-in-providers)).

The other settings in `.env` are in
[Settings in `.env`](../../deploy/container/README.md#settings-in-env).

## Commands

Server commands run in the running container:

```sh
docker compose exec nothomealone nothomealone <command>
```

Such as `setup-link`, `reset-admin <username>`, `backup` and `backup-target`
([Commands](../../deploy/container/README.md#commands)). Restore is different:
it runs while the app is stopped
([backups and restore](backups-and-restore.md#restore-on-the-same-server)).

## Remove it

```sh
docker compose down
```

This stops and removes the container and keeps the data volume, so
`docker compose up -d` brings everything back.

To delete the data too, first take an archive and copy it off the server
([backups and restore](backups-and-restore.md)), then:

```sh
docker compose down -v
```

`-v` deletes the `nothomealone-data` volume: the database, the files and the
snapshots kept in it. Your `.env`, `secret.key` and any archives in your
backup folder stay where they are.
