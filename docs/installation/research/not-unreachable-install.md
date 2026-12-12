# not-unreachable: the install script, step by step

What not-unreachable's install script does, from preflight to uninstall, each step
marked carry over, adapt or drop for NotHomeAlone. Facts only, read on 2026-12-12;
the choices are for "Grilling: installation and the helper service".

## How to read this

- Every source path is in not-unreachable's repository (`main`, commit `cfaf7b9`).
  `install.sh` is `deploy/install.sh` and a bare `:N` is its line; `bootstrap` is
  `scripts/release/bootstrap-install.sh`; `install.md` is `docs/install.md`;
  `deployment.md` is `docs/design/deployment.md`.
- The helpers and the backup unit are in [not-unreachable-helpers.md](not-unreachable-helpers.md);
  the-office's Compose install, for contrast, in [the-office-compose-install.md](the-office-compose-install.md).
- **Carry over**: take it as it is. **Adapt**: keep the idea, change the detail.
  **Drop**: NotHomeAlone has no use for it. The marks weigh three facts about
  NotHomeAlone: it has no SMB mounts or shared folders, it stores uploaded chat
  files that need backing up, and it may run on a Raspberry Pi.

## Two scripts named install.sh

- The **one-liner** is `bootstrap`, attached to each GitHub Release as
  `install.sh`: `curl -fsSL …/releases/latest/download/install.sh | sudo bash`,
  options after `bash -s --` (`install.md`:24-56; `bootstrap`:12-13). It
  downloads and verifies the release, then runs the tarball's installer with
  `bash <path>`, as /tmp may be noexec (`bootstrap` `run_installer`:177-187).
- The **tarball installer** is `deploy/install.sh`. It installs, upgrades and
  uninstalls but downloads and verifies nothing; its header says to run it from
  the verified tarball (`install.sh`:2-3).
  **Adapt:** the split keeps the trusted check small; the names would follow NotHomeAlone's own.
- Options: `--public-origin URL`, `--allow-folder PATH`, `--uid ID` (or `NU_UID`),
  `--yes`, `--uninstall [--purge]`, `--apply-update`; the one-liner adds
  `--version X.Y.Z` (`install.sh` `usage`:1140-1166, `main`:1168-1211;
  `bootstrap`:189-200). `--public-origin` must be `https://host[:port]` with no
  path (`valid_public_origin`:574-576).
  **Adapt:** drop `--allow-folder`; keep the rest.

## Preflight checks

In order (`install_main`:1018-1050):

1. Bundle sane: `release/` beside the script, semver `VERSION`, `ARCH` of `x64`
   or `arm64`, `release/dist/main.js` present (`locate_bundle`:223-235, :246-252).
2. Root (:1034); distribution from `/etc/os-release` (`check_distribution`:137-158).
3. systemd 252 or newer (:176-181); glibc, not musl (:183-188).
4. `uname -m` matches the tarball's `ARCH` (`check_arch`:199-204).
5. Node at `/usr/bin/node`: none means install it; major 24 must be at least
   24.11; any other major is refused, never replaced (`check_node`:208-216).
6. Hold updates from Settings and refuse while one runs (`hold_updates`:854-866,
   `refuse_while_updating`:837-847); choose the service user's ID before
   changing anything (`choose_service_id`:431-472).

Not checked: disk space, free ports, the proxy, DNS, SELinux, the firewall
(whole of `install.sh`). The one-liner also needs `curl tar sha256sum mktemp
uname openssl base64` and OpenSSL 3 (`bootstrap`:88-93, :204-210).
**Carry over:** each check guards a fact the app relies on. Refusing an existing
Node of another major may bite on a Pi that already runs other software.

## Supported systems and architectures

- Debian 12+, Ubuntu 24.04+ (apt); Fedora 40+, RHEL, AlmaLinux and Rocky 9+
  (dnf); any other `ID`, `raspbian` too, is refused (`check_distribution`:148-154).
  No doc or script mentions a Raspberry Pi.
- x86-64 and arm64 only; 32-bit ARM is refused (`release_arch_of`:191-197;
  `bootstrap` `release_arch`:63-69). One tarball per architecture (`install.md`:79-80).
- CI installs on Ubuntu 24.04 x64 and arm64, Debian 12 and Fedora 43 containers,
  and AlmaLinux 9 with SELinux enforcing (`.github/workflows/install.yml`;
  `deploy/test/systemd-container.sh`, `deploy/test/selinux-vm.sh`).
  **Adapt:** arm64 is already built and tested; whether the Pi's OS and a 32-bit
  Pi are accepted is open.

## Packages and Node

- apt: `cifs-utils polkitd ca-certificates`; dnf: `cifs-utils polkit ca-certificates`
  (`install_packages`:257-277).
  **Adapt:** drop `cifs-utils` (no SMB); keep polkit while a helper needs it.
- Node 24 from NodeSource, only when `/usr/bin/node` is missing: the pinned key
  (`deploy/keys/nodesource-deb.asc`, `nodesource-rpm.asc`), a deb822 source with
  `Signed-By=` and a pin at priority 600, or a dnf repo with `gpgcheck=1`; then
  `check_node` again (`install_node`:281-305, :276). The keys ship in the signed
  tarball (:279-280). Uninstall leaves Node and the repo files (:1135).
  **Carry over:** pinned keys keep the package source trusted.

## Service user

- `not-unreachable`, UID = GID, 2000 by default (1–60000), nologin, locked
  password, no extra groups, made by `systemd-sysusers` from
  `/usr/lib/sysusers.d/not-unreachable.conf` (`deploy/sysusers/not-unreachable.conf`;
  `install_sysusers_file`:368-379; `audit_layout`:799-807).
- The fixed ID exists so a folder maps into an unprivileged LXC container
  (`install.md`:228-262). A first install asks for it unless `--uid` or `--yes`.
  **Adapt:** a system user carries over; the fixed, asked-for ID serves shared
  folders NotHomeAlone doesn't have.

## Paths

From `layout_rows`:697-743, which the install audits at the end (`audit_layout`:747-811):

| Path | Owner, mode | What |
|---|---|---|
| `/opt/not-unreachable/<ver>/`, `current` symlink | root, 0755 | Releases, read-only; `installer/` and `release-signing-keys/` inside |
| `/usr/local/bin/not-unreachable` | root, 0755 | The CLI wrapper |
| `/usr/lib/not-unreachable/` | root, 0644 files | Helper `.mjs` files and the switchable polkit rules |
| `/etc/not-unreachable/config.env` | root:service, 0640 | Settings |
| `/etc/not-unreachable/credentials/master.key` | root, 0600 | 32 random bytes, given by `LoadCredential=` |
| `/var/lib/not-unreachable/{db,uploads,backups,updates}/` | service, 0700 | Data |
| `/var/lib/not-unreachable-update/` | root, 0755 | Update status and work folder |
| `/srv/not-unreachable/mounts/`, `/run/not-unreachable-mount/` | root | SMB mount points and credentials (tmpfiles) |
| `/run/not-unreachable/` | service, 0700 | Runtime folder, holds request files |

Logs go to journald only (`deployment.md`:64-66).
**Adapt:** carry over the split of code, config, secret and data, and the audit.
Drop the `/srv` and mount rows. Uploaded chat files would live under the data
folder, so the data folder grows far beyond a database.

## systemd units

- `not-unreachable.service`: `Type=notify`, its own user, `ProtectSystem=strict`,
  empty capability set, `@system-service` syscall filter without `@privileged
  @mount`, private tmp and devices, `UMask=0077`, `Restart=on-failure`;
  `ReadWritePaths=` the mounts folder plus allowed folders from a drop-in
  (`deploy/systemd/not-unreachable.service`).
- Helper units: backup service and timer, `mount@`, `allow-folder`, `update`,
  `update-apply` (`UNITS`:99-100); only the service and the backup timer are
  enabled (:959). See [the helpers note](not-unreachable-helpers.md).
- The install fails if `systemd-analyze security` scores the service above 2.0
  (`check_exposure`:822-831).
  **Carry over:** the hardening and the exposure gate. **Adapt:** without shared
  folders the service needs no `ReadWritePaths=` drop-in.

## Reverse proxy and TLS

- The installer installs no proxy and touches no certificate. The app listens on
  `127.0.0.1:8480` and trusts `127.0.0.1,::1` as proxies; the install ends by
  telling the admin to put a TLS proxy in front (config template :607-611;
  `print_finish`:987-988).
- Examples to copy: `deploy/proxy/Caddyfile` (Caddy 2.8+, automatic ACME,
  64 MiB bodies, token URLs kept out of logs) and `deploy/proxy/nginx-not-unreachable.conf`
  with its snippet (certbot paths, TLS 1.2/1.3, port 80 redirect)
  (`install.md`:301-352). Ports 80 and 443 are a stated requirement nothing
  checks (`install.md`:19-20).
- SELinux: nginx users run `setsebool -P httpd_can_network_connect 1`
  (`install.md`:351-352).
  **Adapt:** the loopback-plus-proxy shape carries over; a family may not run a
  proxy or own a domain, which is an open question below.

## Signed releases

- The one-liner reads `latest/download/SHA256SUMS` and `.sig`, verifies them,
  takes the version from the tarball line, then downloads everything again from
  `download/v<version>/` (`bootstrap`:216-224). HTTPS only, TLS 1.2+, size caps
  of 4 KiB, 16 KiB and 256 MiB (`bootstrap` `download`:76-84, :19-22).
- `SHA256SUMS.sig`: 1–4 lines of `ed25519 <key id> <signature>`, checked with
  `openssl pkeyutl`; untrusted key ids are skipped; at least one trusted line must
  verify and none may fail (`bootstrap` `verify_signature`:98-124; `deployment.md`:552-567).
- It fails closed: no `.sig`, a bad checksum or a missing arch entry stops it
  (`bootstrap`:131-134, :227-231). The tarball is unpacked `--no-same-owner`.
- Keys: active `5215940524b38b8b`, offline backup `ac8f1017437bcf2e`
  (`deploy/keys/release-signing/`), inlined in the one-liner and copied into each
  release; rotation signs with both keys for 12 months (`deployment.md`:597-622).
  A manual check of the one-liner itself is documented (`install.md`:65-118).
  **Carry over:** the scheme as it is, with NotHomeAlone's own key pair and
  release pipeline.

## First-run setup

- Master key: 32 random bytes, placed with `ln` so it is never overwritten
  (`create_master_key`:552-571).
- `config.env`, written once: `PUBLIC_ORIGIN` (asked, or required with `--yes`),
  listen address, trusted proxies, log level, the two from-UI switches (off),
  `ALLOWED_FOLDER_PREFIXES`, `UPDATE_CHECK=true` (`write_config`:585-633).
- On a first install with a terminal it asks UID, origin, then folders (:1047,
  :1062, :1064). `install.md`:40-49 lists a different order.
- The service migrates the database before `READY=1` (`deployment.md`:171-176).
- The installer prints a setup link, `https://<origin>/setup#<token>`: single use,
  1 hour, only its hash stored (`print_finish`:967-990; `deployment.md`:439-448).
  The admin then sets a password and must enrol TOTP (`install.md`:264-288).
  **Adapt:** the setup link carries over; how the first admin signs in is for
  accounts-and-access. Drop the folder question.

## Upgrade

- The same command upgrades: the release is copied to `.<ver>.partial`, moved into
  place, `current` swapped atomically, the service restarted; config, key, data
  and IDs are kept; units, helpers and rules are rewritten; files the release no
  longer ships are deleted; the previous release is kept, older ones pruned
  (`install_release`:512-537; `remove_unshipped_files`:349-360; `prune_releases`:540-549).
- Migrations run at start after a `pre-migration-<ts>.sqlite` backup; manual
  rollback is restore that backup, then run the previous release's kept
  `installer/install.sh --yes` (`install.md`:446-463; `rollback_steps`:934-946).
  **Adapt:** the atomic swap and the kept release carry over; the pre-migration
  backup covers the database only, so uploaded files a migration changes would
  need covering too.

## Uninstall

- `--uninstall` stops and removes units, rules, the CLI, `/opt` and `/usr/lib`
  folders and update state; it keeps config, key, data and the user
  (`uninstall_main`:1093-1136).
- `--purge` also removes those, after the admin types `delete everything`.
  Node, polkit, cifs-utils and the NodeSource files always stay.
  **Carry over.**

## How the installer is tested

Vitest runs `install.sh` against `DESTDIR` without root: preflight, service user,
layout against `deployment.md`'s table, units, CLI wrapper, proxy examples, the
one-liner with faked downloads (`deploy/install/test/`). Real installs run in CI
(`.github/workflows/install.yml`). **Carry over.**
