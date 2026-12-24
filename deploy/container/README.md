# NotHomeAlone with Docker Compose

The container install: one container, one secret, one volume. The design is in
[the installation spec](../../docs/installation/spec.md) and
[ADR 0018](../../docs/installation/decisions/0018-container-image-on-ghcr.md). The
script install is in [`deploy/README.md`](../README.md).
Step-by-step guides: [docs/guides/](../../docs/guides/README.md).

## First start

You need Docker with the Compose plugin. In a folder of your own, such as
`/opt/nothomealone`:

1. Download `compose.yaml` from the
   [latest release](https://github.com/<owner>/<name>/releases/latest).
2. Write `.env` beside it. Only `PUBLIC_ORIGIN` is required, the address
   people type in the browser:

   ```sh
   PUBLIC_ORIGIN=https://home.example.org
   ```

3. Make the secret key, readable by the container's user (uid 10001) only:

   ```sh
   head -c 32 /dev/urandom > secret.key
   sudo chown 10001:10001 secret.key && sudo chmod 0400 secret.key
   ```

   Keep a copy of this key somewhere safe. Without it the data can't be read.

4. Start it and ask for the set-up link:

   ```sh
   docker compose up -d
   docker compose exec nothomealone nothomealone setup-link
   ```

   Open the link and make the first admin.

## Settings in `.env`

| Setting                       | Default        | Does                                                                                                    |
| ----------------------------- | -------------- | ------------------------------------------------------------------------------------------------------- |
| `PUBLIC_ORIGIN`               | none, required | The address people use, with `https://`                                                                 |
| `LISTEN_PORT`                 | `8470`         | The port on 127.0.0.1                                                                                   |
| `DEFAULT_LANGUAGE`            | the app's      | Language for new accounts                                                                               |
| `LOG_LEVEL`                   | the app's      | How much the server logs                                                                                |
| `UPDATE_CHECK`                | on             | `false` stops every request to GitHub, including the check for a newer release                          |
| `CALENDAR_HOME_NETWORK_HOSTS` | none           | Hosts in the home network that calendars may be fetched from, such as `nas.local,192.168.1.5:5232`      |
| `DEMO_MODE`                   | off            | `true` for a demo server only: no admin needs a second factor ([guide](../../docs/guides/demo-mode.md)) |

After a change, run `docker compose up -d` again.

## The bundled ffmpeg

The image carries a minimal ffmpeg and ffprobe, which chat uses to strip video
metadata, make poster frames and decode HEIC. They come from the release
tarball and live in `/opt/nothomealone/ffmpeg/bin`, beside the bundled Node.
The server finds them there on its own, so you set nothing. `FFMPEG_DIR` can
point at another folder holding `ffmpeg` and `ffprobe`. If they can't be run,
the server logs a warning and shares video and HEIC as plain files.

Their files take 14.4 MB in the image on x64 and 11.1 MB on arm64, as in the
release tarball, and add about 5 MB to a pull. They are licensed under the
LGPL 2.1, and the licence text is in `/opt/nothomealone/ffmpeg/LICENSE`. The
source tarballs of ffmpeg and zlib are assets of each
[release](https://github.com/<owner>/<name>/releases/latest), listed in its
signed `SHA256SUMS`. The design is in
[ADR 0023](../../docs/installation/decisions/0023-bundled-ffmpeg.md).

## Networking

The container uses the host's network (`network_mode: host`) and the app
listens on 127.0.0.1 only. Put a reverse proxy such as Caddy, or
`tailscale serve`, in front of it, exactly as for the script install.

The host network is on purpose. A published port on a bridge network makes every
client look like Docker's gateway, which breaks the per-address rate limits
and sign-in limits.

## Commands

Run them in the running container:

```sh
docker compose exec nothomealone nothomealone setup-link
docker compose exec nothomealone nothomealone reset-admin <username>
docker compose exec nothomealone nothomealone backup
docker compose exec nothomealone nothomealone backup-target [/backup-target | --clear]
docker compose exec nothomealone nothomealone files-folder [/files | --data-folder]
docker compose exec nothomealone nothomealone map-area [--country PL | --box W,S,E,N] [--detail zoom-12|full] [--world] [--yes]
```

- `setup-link`: a new set-up link while no admin exists.
- `reset-admin`: a one-time link to reset a locked-out admin's sign-in.
- `backup`: takes a snapshot now.
- `backup-target`: sets or clears the off-server folder for archives.
- `files-folder`: shows, sets or clears (`--data-folder`) the folder for uploaded files and snapshots.
- `map-area`: shows the Location map file, or an area's size and the free space; `--yes`
  downloads it.

## Backups off the server

Snapshots are kept in the data volume (or in the [files folder](#files-on-another-disk) when one is set). To copy each daily one to another disk:

1. Make a folder on a separate disk and give it to the container's user:
   `sudo chown 10001:10001 /mnt/backup/nothomealone`.
2. In `compose.yaml`, uncomment the line
   `- /mnt/backup/nothomealone:/backup-target` (use your folder).
3. `docker compose up -d`
4. `docker compose exec nothomealone nothomealone backup-target /backup-target`

An archive holds the database, the files and `secret.key`: whoever holds one
holds everything.

## Files on another disk

Snapshots and uploads sit in the data volume. To keep them on a bigger disk, so the app and database
stay small:

1. Make a folder on that disk and give it to the container's user:
   `sudo chown 10001:10001 /mnt/big-disk/nothomealone`.
2. In `compose.yaml`, add `- /mnt/big-disk/nothomealone:/files` to the volumes (use your folder).
3. `docker compose up -d`
4. In Settings › Files (web), choose `/files`, or run
   `docker compose exec nothomealone nothomealone files-folder /files`.
5. `docker compose restart`, which moves the files.

The files and snapshots move at that start. Two volumes are two mounts, so each file is copied, even
from one disk, which can delay the start (progress is in `docker compose logs`). The folder must be empty or hold an earlier
NotHomeAlone layout, and on another disk than the backup target. If it can't be used the app starts
from the data volume and Settings › Files says why; if the disk isn't mounted the app refuses to
start. `docker compose exec nothomealone nothomealone files-folder --data-folder` moves back. See
[Problems shown in Settings › Files](../../docs/installation/updates-and-backups.md#problems-shown-in-settings--files).

## Restore

Restore takes a snapshot name, or the path of a snapshot folder or archive,
either in the data volume or under `/backup-target`. Stop the app first:

```sh
docker compose stop nothomealone
docker compose run --rm nothomealone nothomealone restore <snapshot name | path>
docker compose start nothomealone
```

If the restored archive carries a key and your key comes from the secret,
restore can't replace the secret file. It leaves the key as
`/var/lib/nothomealone/restored-secret.key` in the data volume and says so.
Put it in place before the start:

```sh
docker compose cp nothomealone:/var/lib/nothomealone/restored-secret.key ./restored-secret.key
sudo chown 10001:10001 restored-secret.key && sudo chmod 0400 restored-secret.key
sudo mv restored-secret.key secret.key
docker compose run --rm nothomealone rm /var/lib/nothomealone/restored-secret.key
docker compose start nothomealone
```

Do these in place of the plain `docker compose start` above. The restore
keeps the data it replaced as a `pre-restore` snapshot.

## Updates

The image tag in `compose.yaml` is the major version (`1`), or `0.Y` while the
major is 0. Within it:

```sh
docker compose pull && docker compose up -d
```

A new major version never arrives by itself: edit the tag in `compose.yaml`
when the release notes say so. Settings shows "update by pulling the image"
rather than updating itself.

## Checking a release and pinning the image

Each release lists `compose.yaml` and `image-digest.txt` in its signed
`SHA256SUMS`. To check them, download `SHA256SUMS`, `SHA256SUMS.sig`,
`image-digest.txt` and `compose.yaml` into an empty folder and run:

```sh
sha256sum -c --ignore-missing SHA256SUMS
line=$(grep "^ed25519 <key id> " SHA256SUMS.sig)
echo "$line" | cut -d' ' -f3 | base64 -d > signature.bin
openssl pkeyutl -verify -pubin -rawin \
  -inkey <checkout>/deploy/keys/release-signing/<key id>.pem \
  -in SHA256SUMS -sigfile signature.bin
```

`sha256sum` must print `OK` for both files and `openssl` must print
`Signature Verified Successfully`. The public keys are in
`deploy/keys/release-signing/` in the repository.

`image-digest.txt` holds one line, `ghcr.io/<owner>/nothomealone@sha256:…`.
To pin it, put that value in `compose.yaml` as the `image:`. A pinned file
doesn't update with `docker compose pull`: edit the digest to the new
release's, then run `docker compose up -d`.

GitHub's build attestation can be checked too:

```sh
gh attestation verify oci://ghcr.io/<owner>/nothomealone@sha256:… --owner <owner>
```

## Files in this folder

For maintainers. `scripts/release/container.ts` builds the image from the
release tarballs (`pnpm release:image`); `pnpm release:image-smoke` runs the
Compose smoke test (needs Docker with Compose and host networking, skipped
without Docker).

- `Dockerfile`: the image, from the release tarballs, run as uid/gid 10001.
- `docker-entrypoint`: no arguments start the server; otherwise it runs the
  program or the `nothomealone` command given.
- `nothomealone`: the server's commands, on `PATH` in the image.
- `compose.yaml`: the template shipped with each release. `@IMAGE@` is
  replaced at release time.
