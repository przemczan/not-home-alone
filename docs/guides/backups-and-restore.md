# Backups and restore

NotHomeAlone backs itself up every night. This guide adds a copy off the
server, restores a backup, and moves the family to a new server, for both the
script and the Compose install.

## What runs by itself

- **A snapshot every night** at 03:00 in the family's time zone: the database
  and every uploaded file. The newest 7 are kept on the server by default, in
  `/var/lib/nothomealone/backups/` (in the data volume for Compose). If you
  chose a [files folder](#keep-the-files-on-another-disk), they are in its
  `backups/`, beside the files.
- **Before each update** with the install script, a `pre-update` snapshot; the
  newest 3 are kept by default. With Compose, take one yourself first (`backup`).
- **Before each restore** the data it replaces, as a `pre-restore` snapshot;
  the newest 3 are kept by default.
- **Settings › Backups** shows the last snapshot, the kept ones with the
  command that restores each, the copy off the server and free space. In a
  browser, **Backups to keep** there sets how many of each kind are kept, from
  1 to 30. After you lower a number, the next backup deletes the oldest ones.
- **Admins get an alert** when a nightly backup or its copy fails, again when
  backups work, and when free space runs low.

Snapshots on the server don't survive a broken disk. Set up a copy off it.

## A copy off the server

After each nightly snapshot, the server can write it as one `.tar` archive to
a folder on another disk, keeping the newest 7 by default.

**Script install:**

1. Mount a USB disk or a NAS share, with an `/etc/fstab` line so it comes back
   after a reboot.
2. Make a folder on it and set it as the target:

   ```sh
   sudo mkdir /mnt/backup-disk/nothomealone
   sudo nothomealone backup-target /mnt/backup-disk/nothomealone
   ```

   It refuses a folder on the same disk as the data ("mount the disk first").
   It gives the folder to the service user, which a vfat, exFAT or NTFS disk
   can't do: format it as ext4, or mount it with `uid=`/`gid=` options.

`sudo nothomealone backup-target` shows the folder; `--clear` stops the copy.
More in [Backups](../../deploy/README.md#backups).

**Compose:** uncomment the backup mount in `compose.yaml`, give the folder to
uid 10001, run `docker compose up -d`, then
`docker compose exec nothomealone nothomealone backup-target /backup-target`
([Backups off the server](../../deploy/container/README.md#backups-off-the-server)).

> **An archive holds everything, the secret key included.** Whoever has one
> can read the family's data. Keep the disk, and any copy of an archive, as
> private as the server.

## Keep the files on another disk

If the server's own disk is small, keep uploads and their snapshots on a
bigger one. An admin chooses a **files folder** in **Settings › Files** on the
web. The app and database stay where they are; `files/`, `files-incoming/` and
`backups/` move to the folder. Archives can go to a third disk, the backup
target above, but not to the files folder's disk.

1. Mount the disk with an `/etc/fstab` line, and make a folder on it. Use
   `/mnt` or `/srv`: the service can't see `/home` or `/root`, nor enter a
   desktop's `/media/<user>` automounts.
2. In Settings › Files, type the folder (Tab completes one part of the path).
   The folder must be empty, or hold a NotHomeAlone folder from an earlier
   move.
3. If the screen says the server can't write it yet, do what it shows.
   **Script install:** `sudo nothomealone files-folder <folder>`, which also
   restarts the server.
   **Compose:** mount a host folder owned by uid 10001 at `/files` in
   `compose.yaml`, run `docker compose up -d`, then choose `/files`.
4. Restart the server, if the command didn't. The files move at the start, so
   a large library on another disk can delay it; the log shows progress every
   10 seconds. Stopping the server during the move is safe: the files stay
   whole in the old folder, and the next start carries on where it stopped.

If anything is wrong the server starts from the old folder and Settings › Files
says why: see
[Problems shown in Settings › Files](../installation/updates-and-backups.md#problems-shown-in-settings--files).
To go back, run `sudo nothomealone files-folder --data-folder` (Compose:
`docker compose exec nothomealone nothomealone files-folder --data-folder`,
then `docker compose restart`). A restore puts the files in the folder in use
and keeps the setting.

## Back up now

Before something risky, such as a new major version, take a snapshot by hand:

- in **Settings › Backups**, choose **Back up now**;
- or on the server: `sudo nothomealone backup`, or for Compose
  `docker compose exec nothomealone nothomealone backup`.

A snapshot taken by hand stays on the server; only the nightly one is copied
off it as an archive. Daily snapshots and those by hand are counted together,
so once the number to keep is reached, each new one replaces the oldest.

## Restore on the same server

Choose what to restore: a snapshot's name from **Settings › Backups** (such as
`daily-20261213T020000000Z`), a snapshot folder, or an archive `.tar`.

**Script install:**

```sh
sudo nothomealone restore daily-20261213T020000000Z
```

It stops the service, keeps the current data as a `pre-restore` snapshot,
puts the backup back, starts the service and waits until it answers. From an
archive it also puts back the secret key. If a step fails, it prints the
kept snapshot's path and points to `journalctl -u nothomealone`. The service
user must be able to read an archive: copy one off a USB disk or out of
`/root` first.
More in [Restoring](../../deploy/README.md#restoring).

**Compose:** stop the app, run the restore in a one-off container, then start
it:

```sh
docker compose stop nothomealone
docker compose run --rm nothomealone nothomealone restore <snapshot name | path>
docker compose start nothomealone
```

An archive must be in the data volume or under `/backup-target`. When the
archive carries a key, restore leaves it as `restored-secret.key`: put it in
place of `secret.key` before the start, as
[Restore](../../deploy/container/README.md#restore) shows.

A restore refuses a backup made by a newer release than the one installed:
update first.

## Move to a new server

You need the newest archive from the backup folder (see
[A copy off the server](#a-copy-off-the-server)).

**Script install:**

1. On the new server, install the same release as the old one or a newer
   one, with `--version X.Y.Z` if needed
   ([Install](install-with-the-script.md#install)). Restore refuses a backup
   from a newer release than the one installed.
2. Give it the same `PUBLIC_ORIGIN` as the old server, so members' passkeys
   keep working.
3. Don't open the new set-up link: the restore brings your admins back.
4. Copy the archive over and make it readable by the service user:

   ```sh
   sudo install -o nothomealone -g nothomealone -m 0600 \
     nothomealone-<time>.tar /var/lib/nothomealone/
   ```

5. Restore it; it brings back the secret key too:

   ```sh
   sudo nothomealone restore /var/lib/nothomealone/nothomealone-<time>.tar
   ```

6. Delete the copied archive, then point your domain's DNS at the new server
   (and the router's ports 80 and 443), or move the Tailscale machine name to
   it ([the Tailscale guide](reach-it-with-tailscale.md#moving-to-a-new-server)).
7. Set up [a copy off the server](#a-copy-off-the-server) again.

**Compose:**

1. On the new server, follow [Install](install-with-compose.md#install) with
   the same `PUBLIC_ORIGIN` and an image tag at least as new as the old one.
   Don't run `setup-link`.
2. Put the archive in the folder you mount as `/backup-target`, readable by
   uid 10001, and turn on that mount in `compose.yaml`.
3. Restore `/backup-target/nothomealone-<time>.tar` as in
   [Restore on the same server](#restore-on-the-same-server), with the
   `restored-secret.key` step: the archive's key replaces the one you made.
4. Point DNS or the Tailscale name at the new server, as above.

## Reference

- [Backups](../installation/updates-and-backups.md#backups) and
  [Restore](../installation/updates-and-backups.md#restore) in the
  installation docs: what a snapshot and an archive hold, and what restore
  checks.
- [Settings › Backups](../installation/updates-and-backups.md#settings--backups)
  and [Alerts to admins](../installation/updates-and-backups.md#alerts-to-admins).
