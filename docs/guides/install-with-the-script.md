# Install with the script

Install NotHomeAlone on your server with one command, make the first admin,
and later update, move to a new address or uninstall it. Every path and step
in detail is in [deploy/README.md](../../deploy/README.md).

## Before you start

- **A supported system:** 64-bit Raspberry Pi OS, Debian 12 or newer, Ubuntu
  24.04 or newer, Fedora 40 or newer, or RHEL, AlmaLinux or Rocky 9 or newer,
  on x86-64 or arm64 ([the list](../installation/spec.md#supported-systems)).
  The script checks this first and changes nothing anywhere else. 32-bit
  Raspberry Pi OS is refused: install the 64-bit one.
- **The address members will open,** with `https://` and no path, such as
  `https://home.example.org`. It becomes `PUBLIC_ORIGIN`, and passkeys work
  only at that address. Decide how you reach the server from outside first:
  - with a domain, read [the Caddy guide](reach-it-with-a-domain-caddy.md);
  - without one, set up [Tailscale](reach-it-with-tailscale.md) first, so you
    know the `https://<machine>.<tailnet>.ts.net` name.
- **A terminal on the server** with `sudo`.

## Install

In the commands below, `OWNER` is the GitHub account the releases come from.
Run:

```sh
curl -fsSL https://github.com/OWNER/nothomealone/releases/latest/download/install.sh | sudo bash
```

It downloads the newest release, checks its signature and checksum, and only
then installs. It asks two questions: the public address and the default
language (`pl` or `en`).

To answer them up front, put options after `bash -s --`:

```sh
curl -fsSL https://github.com/OWNER/nothomealone/releases/latest/download/install.sh \
  | sudo bash -s -- --public-origin https://home.example.org --language en --yes
```

| Option                | What it does                                                                     |
| --------------------- | -------------------------------------------------------------------------------- |
| `--public-origin URL` | The address members open, `https://` and no path                                 |
| `--language pl\|en`   | The default language for new members                                             |
| `--with-caddy`        | Installs Caddy and gets a certificate for your domain ([the Caddy guide][caddy]) |
| `--yes`               | Asks nothing; fails when the public address is missing                           |
| `--version X.Y.Z`     | Installs that release instead of the newest                                      |

[caddy]: reach-it-with-a-domain-caddy.md

Without `--with-caddy`, the script ends by printing a Caddy and an nginx
example: the app listens on `127.0.0.1:8470` only, so nothing reaches it until
a proxy or `tailscale serve` is in front.

## I can't reach it from another machine

"Connection refused" from another machine is expected: the app listens on
`127.0.0.1` only, on purpose. Members reach it through HTTPS, with
[Caddy and a domain](reach-it-with-a-domain-caddy.md) or with
[Tailscale](reach-it-with-tailscale.md), and that is the setup to use.

The listening address is `LISTEN_HOST` in `/etc/nothomealone/config.env`.
You can set `LISTEN_HOST=0.0.0.0` there to listen on every network interface,
for example for a proxy on another machine, then run
`sudo systemctl restart nothomealone`. Know what that gives you:

- **Plain HTTP on your network.** Anyone who reaches the server's port sees
  the traffic unencrypted, passwords included.
- **Sign-in can fail.** The session cookie's name starts with `__Host-`, so
  the browser keeps it only over HTTPS or on `localhost`. At
  an address such as `http://192.168.1.20:8470` the browser drops it, so
  members stay signed out.
  Passkeys work only at the `PUBLIC_ORIGIN` address anyway.

## The first admin

A fresh install ends by printing a set-up link. Open it in a browser and
create the first admin account. The link lasts 1 hour and works once; until an
admin exists, every page leads to set-up.

Missed it, or it ran out? Print a new one:

```sh
sudo nothomealone setup-link
```

It works only while no admin exists.

## Update

Two ways, both keeping your settings, key and data:

- **From Settings:** an admin opens **Settings › Updates** and chooses
  **Install update** when a newer release is out. The server takes a
  `pre-update` snapshot first and goes back to the previous release by itself
  if the new one doesn't start.
- **On the server:** run `sudo nothomealone update`. It installs the newest
  release, or says the server is up to date; `--version X.Y.Z` installs that
  one, a prerelease too. It runs the same installer as the one-liner, does the
  same steps and prints the way back if the new release fails.

Updates from Settings are on by default. To stop admins from updating there,
or to allow it again:

```sh
sudo nothomealone update-from-ui off
sudo nothomealone update-from-ui on
```

If the server lost power in the middle of an update from Settings, the
Updates screen says it was interrupted. Then run:

```sh
sudo nothomealone update-recover
```

It starts the previous release again, or rolls back to it. More in
[Updating from Settings](../../deploy/README.md#updating-from-settings).

## Change the address

The address is set once, at the first install; running the script again with
`--public-origin` doesn't change it. To change it:

1. Edit `PUBLIC_ORIGIN` in `/etc/nothomealone/config.env`.
2. Run `sudo systemctl restart nothomealone`.
3. If the script set up Caddy for you, run the install one-liner again. It
   rewrites Caddy's site for the new address.

> **Passkeys stop working when the host name changes.** A passkey belongs to
> the host name in `PUBLIC_ORIGIN`, so every member signs in with their
> password or a sign-in provider and adds a new passkey. Sign-in providers
> (Google, GitHub, OpenID Connect) need the new redirect URI too
> ([Sign-in providers](../../deploy/README.md#sign-in-providers)).

## Uninstall

```sh
sudo bash /opt/nothomealone/current/installer/install.sh --uninstall
```

This removes the program and keeps your settings, the secret key, the data,
the snapshots and the service user, so installing again brings everything
back.

To delete everything, take an archive first
([backups and restore](backups-and-restore.md)), then:

```sh
sudo bash /opt/nothomealone/current/installer/install.sh --uninstall --purge
```

It asks you to type `delete everything`. Archives in your backup folder are
kept. If the script installed Caddy, Caddy stays installed; only NotHomeAlone's
site is removed.

## Commands

Every `sudo nothomealone …` command, such as `reset-admin` for a locked-out
admin, is listed in [the `nothomealone` command](../../deploy/README.md#the-nothomealone-command)
and in the [installation spec](../installation/spec.md#server-commands).
