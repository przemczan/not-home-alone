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
| `stress` | 20      | 3            | 3 × 40        | 2 s on average         |

A wrong option prints every option. On a real Pi, get the set-up link with the release's `setup-link`
command (see [deploy/README.md](../../deploy/README.md)) and point `--base-url` at the Pi.
`--origin` is needed only when the address used differs from the instance's `PUBLIC_ORIGIN`.

## The memory baseline

`container/run-baseline.sh x64|arm64` builds the release tarball if `dist/release/` doesn't have
it, builds the image, runs it with `--memory=2g --memory-swap=2g --systemd=always`, takes the set-up
link, records the environment, and runs these steps (about 1 h, longer under emulation):

1. **idle after start**: 60 s on the empty database.
2. **idle after warm-up**: seed, the family load for 5 min, then 2 min of rest.
3. **steady** and **peak**: the family load for 20 min; steady is the median of its last 15 min.
4. **cost per socket**: 200 idle sockets for 2 min.
5. **stress peak**: the stress load for 10 min.
6. **idle after load**: 5 min of rest; far above idle after warm-up hints at a leak.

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
| `load-<step>.json` | the load tool's report for each step with load                                          |
| `figures.json`     | the six figures per step, worked out from the samples                                   |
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
