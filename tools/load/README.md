# tools/load

A scripted family's load on a NotHomeAlone instance, and the memory baseline built on it.

- `src/family-load.ts` puts a family's load on an instance at any address: a local server, the
  baseline's container or a real Raspberry Pi. On its first run it seeds the empty instance through
  the public API only: the first admin's set-up with the authenticator app an admin must have (the
  tool keeps its setup key and works out the codes the admin signs in with), the members (2
  Parents, the rest Children) with their own set-up links, and shared lists with items. Then each member signs in, keeps sockets
  open on `/api/v1/events`, adds, ticks and unticks items at random, and refetches the affected
  list on every event, as the web app does. It reports writes per second, events received, missed
  and replayed, reconnects, and p50/p95 from a write to its event.
- `src/baseline.ts` runs the memory baseline's steps against a container that runs the release
  under its systemd unit, sampling its memory from the host all along.
- `src/home-assistant-check.ts` uses an instance as Home Assistant's integration does, to check that
  a connection works.
- `container/` holds the Debian trixie image, the install that follows
  [deploy/README.md](../../deploy/README.md), the container-only drop-in for the unit, and
  `run-baseline.sh`, which runs one architecture's baseline from start to end.

The tool imports `@nothomealone/contracts` from source, so Node runs it with
`--conditions=@nothomealone/source`; the package's scripts pass it.

## A family's load on any instance

Needs Node 24 and `pnpm install` in the repository.

```sh
# First run on an empty instance: seeds it, keeping the family in tools/load/out/family.json.
pnpm --filter @nothomealone/load family-load --base-url http://<host>:8470 \
  --setup-link '<link from setup-link>' --duration 5m

# Later runs sign in as the same family.
pnpm --filter @nothomealone/load family-load --base-url http://<host>:8470 \
  --profile stress --duration 10m
```

| Profile  | Members | Sockets each | Lists × items | Each member acts every |
| -------- | ------- | ------------ | ------------- | ---------------------- |
| `family` | 6       | 2            | 3 × 40        | 10 s on average        |
| `stress` | 20      | 3            | 3 × 40        | 2.5 s on average       |

Each screen signs in on its own, as a device does, and refetches on every event. The API allows a
session 600 requests a minute, so 8 writes a second is close to the most the screens can follow.

A wrong option prints every option. On a real Pi, get the set-up link with the release's `setup-link`
command (see [deploy/README.md](../../deploy/README.md)) and point `--base-url` at the Pi.
`--origin` is needed only when the address used differs from the instance's `PUBLIC_ORIGIN`.

### With everything connected

`--connect-everything`, for both `family-load` and `baseline`, connects what a family may
([docs/integrations](../../docs/integrations/README.md)) and uses it beside the load:

- **3 apps**, as Home Assistant is, each with a socket on live updates, reading a changed list again
  at most once a second;
- **3 assistants**, signed in with OAuth, each calling `/mcp` every 10 s (stress: every 1 s);
- **10 webhooks**, the most there may be, sent every item added or bought;
- **an AI provider**, asked by "Just say it" every 60 s (stress: every 10 s).

The receiver and the provider are stand-ins inside the tool, which must run on the server's own
machine, and that machine needs a private IPv4 address, as webhooks never call loopback. The report
gives each kind's calls and errors, and for the webhooks the events expected, received, repeated and
badly signed. Everything is ended again when the run ends; "Members can connect an assistant" stays
on. The server registers at most 10 assistants an hour from one address, so a fourth run within an hour
is refused.

## Checking a connection as Home Assistant uses it

With the token of a connection made in Settings › Integrations, this reads everything the connection
may, follows live events and reads what each names, loses its socket halfway to catch up, and checks
that the server refuses the rest:

```sh
read -rs CONNECTION_TOKEN && export CONNECTION_TOKEN
pnpm --filter @nothomealone/load home-assistant-check --base-url https://<address> --duration 2m
```

Use NotHomeAlone meanwhile, such as adding a shopping item, to see its events. It changes nothing
unless told to: `--notify` sends every member a notification and `--create-task` makes a task, each
sent twice with one `Idempotency-Key`, so only one of each may show. It prints a line for each check
and exits with 1 when one fails.

## The memory baseline

`container/run-baseline.sh x64|arm64` builds the release tarball if `dist/release/` doesn't have
it, builds the image, runs it with `--memory=2g --memory-swap=2g --systemd=always`, takes the set-up
link, records the environment, and runs these steps (about 1 h, longer under emulation):

1. **idle after start**: 60 s on the empty database.
2. **idle after warm-up**: seed, the family load for 5 min, then 2 min of rest.
3. **steady** and **peak**: the family load for 20 min; steady is the median of its last 15 min.
4. **cost per socket**: 200 idle sockets for 2 min.
5. **stress peak**: the stress load for 10 min.
6. **media peak**: a Parent sends each media sample in General, as the web app does: an upload
   over tus, then a message with the file. Each must get its thumbnail and display copy within
   `--media-timeout` (5 min); a file without them fails the step, naming it. The step lasts as long
   as the files take; VmHWM at its end is its truest peak, as it may be shorter than a few samples.
7. **idle after load**: 5 min of rest; far above idle after warm-up hints at a leak.

`--steps` runs only some steps, in this order, by name: `idle-after-start`, `warm-up`,
`rest-after-warm-up`, `steady`, `rest-before-sockets`, `idle-sockets`, `stress`, `media`,
`idle-after-load`. Only the figures of the steps run are given. The media step alone:

```sh
tools/load/container/run-baseline.sh x64 --steps media
```

### Without a container

`src/baseline.ts` also samples a server process on the machine it runs on, through `/proc`, such as
a built server or a real Pi's service. It gives no service or container figures, and the 2 GB cap
and the unit are whatever that process runs under. The server needs the report options for the
heap figures, with `<reports>` an absolute path to an existing folder:

```sh
NODE_OPTIONS="--report-on-signal --report-signal=SIGUSR2 --report-exclude-network --report-directory=<reports>" \
  node apps/server/dist/main.js
pnpm --filter @nothomealone/load baseline --pid <its pid> --report-directory <reports> \
  --base-url http://127.0.0.1:8470 --setup-link '<link from setup-link>' --out out/<run>
```

### The media samples

No large media is committed. `src/media-samples.ts` gets each sample into `out/media/`, kept
between runs:

| Sample            | Sent as                                                                                |
| ----------------- | -------------------------------------------------------------------------------------- |
| 48 MP JPEG        | `generated-48mp.jpg`, 8000 × 6000, made with sharp on the first run (about 10 MB, 5 s) |
| 4K-class HEVC MOV | a pinned download, else `video-hevc-rotated.mov` (320 × 180)                           |
| 1080p H.264 MP4   | a pinned download, else `video-h264-loci.mp4` (320 × 180)                              |
| 12 MP HEIC        | a pinned download, else `photo-gps-icc.heic` (320 × 240)                               |

The fallbacks are the server's small test files in
[apps/server/test-fixtures/media/](../../apps/server/test-fixtures/media/README.md); the minimal
ffmpeg can't encode HEVC or HEIC, so large ones can't be made here. A pinned download is an entry
of `pinnedSamples` with its URL and sha256: it is fetched once and refused if its hash differs.
The list is empty until someone pins files they downloaded and hashed; `--no-media-download`
uses the fallbacks even then. `load-media.json` and the end of `figures.txt` name the file each
sample was sent as, its source, size and resolution, and how long its copies took.

Every 5 s the sampler reads, through `podman exec`, `VmRSS`, `VmHWM`, `RssAnon` and `RssFile` of the
service's main process and the unit's `MemoryCurrent` and `MemoryPeak`. Every 30 s it sends the
service `SIGUSR2` and reads V8's heap and external memory from the diagnostic report Node writes.
No Node runs inside the cap besides the server, and the app has no code or endpoint for it.

If emulation can't keep up with a rate, lower it with `--family-action-interval S` or
`--stress-action-interval S` and note the rate reached. `--time-scale 0.1` shortens every step for
a trial run; its figures don't count.

### What a run leaves in `out/<arch>-<time>/`

`out/` is ignored by git.

| File               | Holds                                                                                   |
| ------------------ | --------------------------------------------------------------------------------------- |
| `environment.json` | host CPU, kernel, Podman, qemu, image digest, release version and commit, Node versions |
| `samples.jsonl`    | one line per sample: the step, `/proc` and cgroup figures, or the heap                  |
| `load-<step>.json` | the load tool's report for each step with load; `load-media.json` the samples sent      |
| `figures.json`     | the figures of each step run, worked out from the samples, with the load reports        |
| `figures.txt`      | the run's console output, figures last                                                  |
| `family.json`      | the seeded family's members, passwords and lists, and the admin's setup key             |
| `journal.log`      | the unit's journal                                                                      |
| `unit.txt`         | `systemctl cat nothomealone`: the unit as run, with its drop-in                         |

### If the unit doesn't start in the container

The release's unit is installed unchanged; container-only changes go in
`container/nothomealone.service.d/baseline.conf`. If a hardening directive fails in the container,
such as `226/NAMESPACE` in `journal.log`, relax only that directive in the drop-in, with a comment
saying why, and list it in the baseline's ADR.

## One-off setup, as root

The workstation is an LXC container on Proxmox. Agents can't run Podman, so these steps and the
runs are done by hand. The x64 run needs only steps 2 and 3; do it first.

### 1. On the Proxmox host: arm64 emulation (arm64 run only)

binfmt handlers live in the host's kernel, so they are registered there and seen inside the LXC.

```sh
apt install qemu-user-static binfmt-support
cat /proc/sys/fs/binfmt_misc/qemu-aarch64   # must show: flags: OCF
```

The `F` flag loads the emulator when the handler is registered, so it works inside containers.
Check that the LXC sees it too: `cat /proc/sys/fs/binfmt_misc/qemu-aarch64` inside the LXC.

### 2. On the Proxmox host: nesting and `/dev/net/tun` for the LXC

Container networking (slirp4netns) needs `/dev/net/tun`, which an LXC doesn't have by default.

```sh
pct set <vmid> --features nesting=1,keyctl=1
cat >>/etc/pve/lxc/<vmid>.conf <<'EOF'
lxc.cgroup2.devices.allow: c 10:200 rwm
lxc.mount.entry: /dev/net/tun dev/net/tun none bind,create=file
EOF
pct reboot <vmid>
```

### 3. In the LXC: rootless Podman 4.4+ with the memory controller delegated

```sh
apt install podman uidmap slirp4netns passt fuse-overlayfs
podman --version   # 4.4 or later

# Subordinate IDs for the user who runs the baseline.
usermod --add-subuids 100000-165535 --add-subgids 100000-165535 <user>

# Let that user's systemd slice set memory limits.
mkdir -p /etc/systemd/system/user@.service.d
cat >/etc/systemd/system/user@.service.d/delegate.conf <<'EOF'
[Service]
Delegate=memory pids cpu io
EOF
systemctl daemon-reload
loginctl enable-linger <user>
```

Running the baseline as root with rootful Podman works too: install the packages, skip the
subordinate IDs, the delegation and linger, and run the checks below as root.

Then, as that user, after logging in again:

```sh
cat "/sys/fs/cgroup/user.slice/user-$(id -u).slice/user@$(id -u).service/cgroup.controllers"
# must list memory
podman info --format '{{.Host.CgroupsVersion}} {{.Host.CgroupControllers}}'
# must print v2 and list memory
podman run --rm docker.io/library/debian:trixie uname -m              # x86_64
podman run --rm --platform linux/arm64 docker.io/library/debian:trixie uname -m   # aarch64
```

## The two runs

As the user set up above, from the repository's root on the workstation, with Node 24 and
`pnpm install` done. x64 first: it runs natively, so its RSS is the one to trust. Under qemu
emulation the RSS includes the emulator's own memory; the heap figures hold on both.

```sh
tools/load/container/run-baseline.sh x64
tools/load/container/run-baseline.sh arm64
```

Each run prints where its folder is. The figures are measured in a capped container, not on a real
Pi; measure again on a real 2 GB Raspberry Pi with `family-load.ts` and the same steps.
