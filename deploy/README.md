# Installing NotHomeAlone

NotHomeAlone runs as a systemd service on 64-bit Raspberry Pi OS, Debian 12 or newer, Ubuntu 24.04
or newer, Fedora 40 or newer, or RHEL, AlmaLinux or Rocky 9 or newer, on x86-64 or arm64
([installation 0001](../docs/installation/decisions/0001-supported-systems.md)). The install script
checks this first and changes nothing on any other system; 32-bit Raspberry Pi OS is refused.
[The install script](../docs/installation/install-script.md) describes every step and path.
Step-by-step guides: [docs/guides/](../docs/guides/README.md).

## Installing

Run as root, with `OWNER` the GitHub account the releases come from:

```sh
curl -fsSL https://github.com/OWNER/nothomealone/releases/latest/download/install.sh | sudo bash
```

It downloads the newest release, checks `SHA256SUMS.sig` against the release signing keys written
into it, then the tarball's checksum, and only then runs the installer inside the tarball. It asks
for the public address members open (`https://home.example.org`, no path) and the default language
(`pl` or `en`), then prints the first admin's one-time set-up link. Options go after `bash -s --`:

```sh
curl -fsSL https://github.com/OWNER/nothomealone/releases/latest/download/install.sh \
  | sudo bash -s -- --public-origin https://home.example.org --language en --with-caddy --yes
```

- `--public-origin URL` and `--language pl|en` answer the questions; `--yes` asks nothing and fails
  when the public address is missing.
- `--with-caddy` installs Caddy from its signed package repository and serves the public address
  with an automatic certificate. It needs a domain that points at this server, with ports 80 and
  443 open. Without it, the install prints Caddy and nginx examples
  ([`proxy/`](proxy/)) for the proxy you put in front: the service listens on `127.0.0.1:8470`
  only. Without a domain, see [the Tailscale guide](../docs/guides/reach-it-with-tailscale.md).
- `--version X.Y.Z` installs that release instead of the newest.

From a downloaded tarball instead, after checking it with `pnpm release:verify`, run its installer:

```sh
tar -xzf nothomealone-X.Y.Z-linux-arm64.tar.gz
sudo bash nothomealone-X.Y.Z-linux-arm64/installer/install.sh
```

The installer exits 0 when done, 1 when it failed or refused, and 2 for a wrong option. The
service runs the release's own Node, `/opt/nothomealone/current/node/bin/node`, never the system's.
Settings live in `/etc/nothomealone/config.env` (`PUBLIC_ORIGIN`, `DEFAULT_LANGUAGE`, and
`LISTEN_PORT`, `LOG_LEVEL`, `UPDATE_CHECK`, `CALENDAR_HOME_NETWORK_HOSTS` and `DEMO_MODE` commented out),
written once; restart the service after changing it.

## The bundled ffmpeg

Each release carries a minimal ffmpeg and ffprobe, which chat uses to strip video metadata, make
poster frames and decode HEIC. They are in `/opt/nothomealone/current/ffmpeg/bin/`, beside the
release's own Node, and the server finds them there. `FFMPEG_DIR` in `/etc/nothomealone/config.env`
can name another folder holding `ffmpeg` and `ffprobe`; the system's own ffmpeg is never used. They
add 14.4 MB to the unpacked release on x64 and 11.1 MB on arm64, and about 5 MB to the download.
They are licensed under the LGPL 2.1:
the licence text is `ffmpeg/LICENSE` in the release, and the source tarballs of ffmpeg and zlib
are assets of each GitHub release, listed in its signed `SHA256SUMS`
([installation 0023](../docs/installation/decisions/0023-bundled-ffmpeg.md)).

## Upgrading

On an installed server, run:

```sh
sudo nothomealone update                        # the newest release; says so when it is installed
sudo nothomealone update --version 1.4.0-rc.1   # that release, a prerelease too
sudo nothomealone update --yes                  # asks nothing; other installer options pass through
```

It downloads the release's `install.sh` from the repository the installed release names, checks
that the release's `SHA256SUMS`, signed by a key the installed release pins, lists it, and only
then runs it from a file ([how it is trusted](../docs/installation/updates-and-backups.md#updating-from-the-servers-shell)).
Running the one-line installer from [Installing](#installing) again does the same.

The installer stops the service, takes a `pre-update` snapshot with the release that is installed,
puts the new release in `/opt/nothomealone/<version>/` and points `current` at it, then starts the
service and waits for it. The config, the key, the data and the user are kept; the previous
release stays as `/opt/nothomealone/previous` and older ones are deleted. Installing an older
release asks first, as the database may be migrated past what it knows.

When the new release doesn't start, or a check after the swap fails, the installer prints the way
back to the previous release with the data from before the update. The previous release goes in
place first and the restore comes last, as the restore starts the release `current` points at:

```sh
sudo systemctl stop nothomealone
sudo bash /opt/nothomealone/previous/installer/install.sh --apply-update
sudo nothomealone restore pre-update-<time>
```

## Updating from Settings

An admin can also install a newer release from Settings. The app downloads it and starts the update
helper, `nothomealone-update.service`, which checks the release's signature with the keys the
installed release pins and unpacks it without network access. It then starts
`nothomealone-update-apply.service`, which does what an upgrade does: it stops the service, takes a
`pre-update` snapshot, runs the new release's `installer/install.sh --apply-update`, starts the
service and waits until it answers with the new version. When any step fails, it puts the previous
release back, restores the snapshot if the new release had started, and starts the service again.

The installer installs the helper in `/usr/lib/nothomealone/helper/`, both units, and the polkit
rule `/etc/polkit-1/rules.d/50-nothomealone-update.rules`, which lets the service user start the
first unit and nothing else (it installs polkit when the system lacks it). Updates from Settings
are on by default:

```sh
sudo nothomealone update-from-ui off   # removes the rule; admins can't update from Settings
sudo nothomealone update-from-ui on    # puts it back
sudo nothomealone update-from-ui       # prints on or off
```

`off` writes `/etc/nothomealone/update-from-ui-off`, which the helper checks too, and upgrades keep
it. When the server lost power or the helper was stopped in the middle of an update, Settings shows
the update as interrupted; run `sudo nothomealone update-recover` to start the previous release
again, or roll back, from the helper's journal in `/var/lib/nothomealone-update/`. It refuses while
either helper unit is running.

## Uninstalling

```sh
sudo bash /opt/nothomealone/current/installer/install.sh --uninstall
```

It removes the code, the units, the `nothomealone` command, the update state and NotHomeAlone's
Caddy site, and keeps the config, the key, the data, the service user and Caddy itself, so
installing again brings the family back. `--uninstall --purge` removes those too, the snapshots in
`/var/lib/nothomealone/backups/` included (a files folder you chose is left alone), once you type `delete everything` on the terminal.
Archives in the backup target are kept.

## The `nothomealone` command

Run as root, it runs the server's commands as the service user, in the service's own sandbox and
with its secret key:

| Command                                                      | What it does                                                          |
| ------------------------------------------------------------ | --------------------------------------------------------------------- |
| `sudo nothomealone setup-link`                               | Prints a new set-up link for the first admin, while no admin exists   |
| `sudo nothomealone reset-admin <username>`                   | Prints a locked-out admin's one-time link                             |
| `sudo nothomealone backup`                                   | Takes a snapshot now                                                  |
| `sudo nothomealone backup-target [<folder> \| --clear]`      | Shows, sets or clears the folder snapshots are copied to              |
| `sudo nothomealone files-folder [<folder> \| --data-folder]` | Shows, sets or moves back the folder for uploaded files and snapshots |
| `sudo nothomealone map-area [<area>] [--yes]`                | Shows the map file, or an area's size; downloads it with `--yes`      |
| `sudo nothomealone restore <source>`                         | Restores a snapshot or an archive                                     |
| `sudo nothomealone update-from-ui [on \| off]`               | Shows, or switches on or off, updates from Settings                   |
| `sudo nothomealone update-recover`                           | Brings back the previous release after an update that was cut off     |
| `sudo nothomealone update [--version X.Y.Z] [--yes]`         | Installs the newest release, or the one named                         |

`update` runs as root itself, not as the service user. In the container, `nothomealone update`
changes nothing and answers with the container's way: `docker compose pull && docker compose up -d`.

In a development checkout, `pnpm setup-link`, `pnpm reset-admin <username>`, `pnpm backup`,
`pnpm backup-target`, `pnpm map-area` and `pnpm restore <source>` run the same commands after
`pnpm build`.

`map-area` picks the area of the Location module's map file, as its Settings screen does
([docs/location/maps.md](../docs/location/maps.md#the-map-file)). Alone it prints the map file in
use. With `--country <code>` (a country at zoom 12 unless `--detail full`), `--box
<west,south,east,north>` (a city or area, in full detail unless `--detail zoom-12`) and/or
`--world` (the world at zoom 0–8) it prints the area's size, the build's day, the free space and
the upload reserve; add `--yes` to download it. The download runs in the command, with its
progress on stderr; the running server serves the new file within a second, and refuses a
download of its own meanwhile.

## The secret key

The server seals second factors' secrets and keys recovery codes with one secret,
`/etc/nothomealone/credentials/secret.key`: 32 random bytes the installer makes once and never
overwrites, readable by root alone. systemd hands it to the service, and to every `nothomealone`
command, as the credential `secret.key` (`LoadCredential=`). An install made by hand before the
install script kept the key in `/var/lib/nothomealone/secret.key`; the installer takes that one
over. A key of any other length stops the server from starting. Without the key, every member's
second factor and recovery codes are lost: a backup archive holds it, so keep archives as private
as the data.

## Sign-in providers

An admin adds Google, GitHub or a generic OpenID Connect provider in **Settings › Sign-in ›
Providers**. Register this redirect URI with the provider, which the add dialog shows before
saving:

```text
<PUBLIC_ORIGIN>/api/v1/sso/<provider id>/callback
```

such as `https://home.example.org/api/v1/sso/0b9c…/callback`. It is built on `PUBLIC_ORIGIN`, so
set that to the address members use before registering it. A generic provider's issuer must be
`https://` and its discovery document must name exactly that issuer. Only when `NODE_ENV` isn't
`production` is a loopback `http://` issuer (`http://127.0.0.1:<port>`, `http://localhost:<port>`
or `http://[::1]:<port>`) allowed too, for a local test provider; the installed service runs in
production and refuses one.

Phone sign-in from the Play app ("Continue with Google") needs an enabled Google provider and
nothing else: there is no setting or variable to add. A member can use it only after linking their
Google account, which they do on the web. The app shows the button only when the server reports it
is available. The F-Droid app has no such button and signs in through the browser.
See [accounts-and-access ADR 0026](../docs/accounts-and-access/decisions/0026-phone-google-account-sign-in.md).

## Passkeys

A passkey belongs to the host name of `PUBLIC_ORIGIN`, which is its relying-party ID, and the
browser offers it only at that address over HTTPS. Members who open the instance at a LAN IP, or
any other address, can't add or use passkeys there and sign in with a password or a provider
instead. Changing `PUBLIC_ORIGIN` to another host name leaves every passkey added so far unusable.

## Resetting a locked-out admin

When an admin can't sign in and no other admin can help, run `sudo nothomealone reset-admin
<username>`. It clears the admin's password, second factors and recovery codes, ends every session
they have, and prints a one-time link, valid for 1 hour, to set a new password and enrol a new
authenticator app or passkey. It works the same for an admin who had no password and signed in
with a passkey or a sign-in provider; linked providers stay. It refuses an unknown username, a
member who isn't an admin (whom an admin lets back in from their page in Members) and a disabled
admin. It and `setup-link` write their own entry in the audit log, by "server command". Step by
step: [Regain access as an admin](../docs/guides/regain-access.md).

## Backups

The server takes a snapshot of the database and the files every day at 03:00 in the family's time
zone, in `/var/lib/nothomealone/backups/`. `sudo nothomealone backup` takes one now: it prints the
new snapshot's folder, and exits 1 with the reason when the snapshot fails or another backup is
running.

To also copy each daily snapshot off the server as one `.tar` archive, mount a disk other than the
data folder's, such as a USB disk or a NAS share (an `/etc/fstab` line, so it comes back after a
reboot), then:

```sh
sudo mkdir /mnt/backup-disk/nothomealone
sudo nothomealone backup-target /mnt/backup-disk/nothomealone
```

It refuses a folder on the data folder's own disk ("mount the disk first"), gives the folder to the
service user (a vfat, exFAT or NTFS disk can't hold that: mount it with `uid=`/`gid=` options or use
ext4), checks the server can use it, then adds the folder to the service's `ReadWritePaths=` in
`/etc/systemd/system/nothomealone.service.d/backup-target.conf` and restarts the service. The path
is optional (`ReadWritePaths=-…`), so the service still starts with the disk unplugged.
`sudo nothomealone backup-target` prints the target, or `not set`;
`sudo nothomealone backup-target --clear` unsets it and removes the drop-in.

An archive holds everything, the secret key included: keep the disk as private as the server.

## The files folder

An admin can keep the uploaded files and their snapshots on a bigger or external disk, in **Settings
› Files** (web): `files/`, `files-incoming/` and `backups/` then live in the chosen folder, while the
data folder keeps `db/` and the rest. The default is the data folder. Mount the disk (an
`/etc/fstab` line), then choose a folder on it in Settings, or run:

```sh
sudo nothomealone files-folder /mnt/big-disk/nothomealone
```

The folder must be empty (a `lost+found` is fine) or hold a NotHomeAlone layout from an earlier
move, and be on another disk than the backup target. The service hides or empties `/home`, `/root`,
`/run`, `/tmp` and `/var/tmp`, so the command refuses folders there: use `/mnt` or `/srv`. It gives
the folder to the service user, adds it to the service's `ReadWritePaths=` in
`/etc/systemd/system/nothomealone.service.d/files-folder.conf` and restarts the service, whose start
moves the files. Until they are across, the drop-in keeps the old folder writable too; then only the
new one stays. Each path is optional (`ReadWritePaths=-…`), so an unmounted disk doesn't stop the
unit. A stopped service is left stopped: the files move at its next start; run the command again
after it to narrow the drop-in. `sudo nothomealone files-folder` prints the setting;
`sudo nothomealone files-folder --data-folder` moves back to the data folder.

The files move at the start, under the data lock: hard links when a link works between the two
folders, otherwise a copy of each file (which can delay the start; progress is logged every 10
seconds). The drop-in mounts each folder on its own, so even two folders on one disk are copied. The old folder's
`files/`, `files-incoming/` and `backups/` are removed once everything is across, and stopping midway
leaves the old folder whole. If the new folder can't be used at start, the server starts from the old
one and Settings › Files says why; if the folder in use is on a disk that isn't mounted, it refuses
to start: mount the disk. The free-space reserve counts the data folder's disk and the files
folder's disk, the one with the least free. A restore puts the files in the folder in use and keeps
the setting. Problems and fixes:
[Problems shown in Settings › Files](../docs/installation/updates-and-backups.md#problems-shown-in-settings--files).

## Restoring

```sh
sudo nothomealone restore <snapshot folder, snapshot name or archive.tar>
```

It runs as root with the release's Node. It stops `nothomealone`, then runs the restore itself as
the service user through `systemd-run`. That step keeps the current database and files as
`/var/lib/nothomealone/backups/pre-restore-<time>/` (the newest 3 are kept by default) and puts
back the backup's database and files. From an archive it also puts back `secret.key` and installs it
as `/etc/nothomealone/credentials/secret.key`. Then it starts the service and waits for
`/api/v1/health`. It prints the restored source and the kept snapshot. When any step fails, it
exits 1, prints the kept snapshot's path, and points to `journalctl -u nothomealone`.

The source is a snapshot folder, a snapshot's name in `backups/` such as
`daily-20261213T020000000Z`, or an archive. **The service user must be able to read it:** copy an
archive off a USB disk or out of `/root` into a folder it can read first. A restore refuses a
damaged database, a backup from a newer release (update first), an unsafe or incomplete archive
and too little free space, and changes nothing then. Run as the service user while the server
runs, it refuses too: the server and restore share a lock on the data folder
(`/var/lib/nothomealone/nothomealone.lock`).

To move to a new server, install the release there, copy an archive over, and restore it.
