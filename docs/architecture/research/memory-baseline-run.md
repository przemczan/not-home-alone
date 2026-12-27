# Memory baseline run

How [architecture 0019](../decisions/0019-memory-baseline.md) was measured on
2026-12-12, how to measure it again, and every figure. Measured in a container
capped at 2 GB, with arm64 under qemu-user emulation. It is not a real Pi.

## Environment

| | x64 | arm64 |
| --- | --- | --- |
| Run folder | `x64-20261212T223231Z` | `arm64-20261212T212337Z` |
| Host CPU | AMD Ryzen 7 8845HS, 10 CPUs given to the LXC | same |
| Host memory | 11 GiB | same |
| Host | LXC on Proxmox, kernel 7.0.14-30-pve, Ubuntu 24.04 | same |
| Podman | 4.9.3, rootful, as root in the LXC | same |
| qemu | none, native | qemu-user-static on the Proxmox host, binfmt `/usr/libexec/qemu-binfmt/aarch64-binfmt-P`, flags `POF` |
| Base image | `docker.io/library/debian:trixie` | same |
| Base image digest | `sha256:3cda3ca472ce45507a5109c6a3907093e24d9ae67d55954c9a07a45665dafba2` | same |
| Container | x86_64, Debian GNU/Linux 13 (trixie), systemd 257.13-1~deb13u1 | aarch64, same |
| Cap | `--memory=2g --memory-swap=2g` | same |
| Release | `nothomealone-0.0.0-linux-x64` | `nothomealone-0.0.0-linux-arm64` |
| Commit | `eeb6e0a74c343a70c16eaac870ea846fd4286b9a` | `f60f14a5a170db9bb964ecc963383900476feb5a` |
| Server Node | v24.24.0, bundled | v24.24.0, bundled |
| Load tool Node | v24.24.0, on the host | same |

The two commits differ only in `tools/load`. The server and the release are
the same.

Machine set-up beyond [tools/load/README.md](../../../tools/load/README.md):
the LXC has `nesting=1,keyctl=1` and `/dev/net/tun` passed through, and Podman
runs rootful as root rather than rootless. The cap is the same either way.

## Rerun

From the repository's root on a machine with Podman, with Node 24 and
`pnpm install` done. arm64 needs qemu-user-static with binfmt `F`, as the
README says.

```sh
tools/load/container/run-baseline.sh x64 2>&1 | tee tools/load/out/x64-console.log
tools/load/container/run-baseline.sh arm64 2>&1 | tee tools/load/out/arm64-console.log
```

Each run takes about 50 minutes and writes `tools/load/out/<arch>-<time>/`:
`environment.json`, `samples.jsonl`, `load-<step>.json`, `figures.json`,
`figures.txt`, `journal.log` and `unit.txt`.

On a real Pi, run the release as installed. Its unit listens on `127.0.0.1`,
so run the load on the Pi itself, or from another machine through the Pi's
reverse proxy with `--origin` set to its `PUBLIC_ORIGIN`. The load tool's own
memory stays outside the service's cgroup and its RSS. For the heap, add the
drop-in's `NODE_OPTIONS` line. The sampler drives a container through
`podman exec`, so on a Pi read the same `/proc/<MainPID>/status`,
`systemctl show nothomealone -p MemoryCurrent -p MemoryPeak` and SIGUSR2
reports in a shell loop:

```sh
pnpm --filter @nothomealone/load family-load --base-url http://127.0.0.1:8470 \
  --setup-link '<link from setup-link>' --duration 20m
pnpm --filter @nothomealone/load family-load --base-url http://127.0.0.1:8470 \
  --profile stress --duration 10m
```

## Steps

1. **Idle after start:** 60 s on the empty database. Median of the last 45 s.
2. Seed 20 members and 3 lists of 40 items, run the family load for 5 min,
   rest 2 min. **Idle after warm-up:** median of the rest's last 60 s.
3. **Steady and peak:** the family load for 20 min. Steady is the median of
   the last 15 min; peak is the largest sample of each figure.
4. Rest 1 min, then 200 idle sockets for 2 min. **Per socket:** the
   difference of the last 60 s and the rest's last 30 s, divided by 200.
5. **Stress peak:** the stress load for 10 min, the largest sample of each
   figure.
6. **Idle after load:** rest 5 min, median of the last 60 s.

Memory is sampled every 5 s and the heap every 30 s, through `podman exec`,
with no app code.

## Figures

In MiB, except per socket in KiB. `–` means no sample gave it.

### x64, native

| Figure | VmRSS | RssAnon | RssFile | Service cgroup | Container cgroup | Heap used | Heap total | External |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Idle after start | 88.9 | 37.3 | 51.6 | 101.8 | 241.4 | 20.2 | 22.4 | 3.4 |
| Idle after warm-up | 106.5 | 56.3 | 50.2 | 118.3 | 222.0 | 24.2 | 34.4 | 3.4 |
| Steady | 103.8 | 62.0 | 29.6 | 114.5 | 159.6 | 26.2 | 37.9 | 3.6 |
| Peak | 139.8 | 110.2 | 50.3 | 145.9 | 224.3 | 51.5 | 97.7 | 3.8 |
| Per socket (KiB) | 12.4 | 5.6 | 7.1 | 28.4 | 52.3 | 3.9 | −10.2 | 0.2 |
| Stress peak | 249.5 | 231.1 | 19.7 | 264.4 | 714.9 | 100.1 | 177.9 | 3.7 |
| Idle after load | 75.5 | 57.3 | 18.1 | 76.8 | 535.8 | 23.5 | 26.9 | 3.4 |

VmHWM: 242.1 MiB by the end of steady, set at start-up; 252.7 MiB by the end
of stress. The service cgroup's MemoryPeak was 268.2 MiB.

### arm64, under emulation

| Figure | VmRSS | RssAnon | RssFile | Service cgroup | Container cgroup | Heap used | Heap total | External |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Idle after start | 254.5 | 197.3 | 57.2 | 202.6 | 295.0 | 20.0 | 22.5 | 3.3 |
| Idle after warm-up | 272.1 | 219.0 | 47.0 | 228.8 | 310.9 | 21.9 | 29.7 | 3.4 |
| Steady | 276.9 | 229.3 | 48.0 | 240.7 | 324.7 | 25.9 | 34.0 | 3.6 |
| Peak | 284.2 | 237.3 | 48.3 | 248.4 | 335.9 | 29.5 | 37.7 | 3.7 |
| Per socket (KiB) | 2.6 | −1.1 | 3.8 | 3.4 | 6.0 | −24.7 | −5.1 | −1.4 |
| Stress peak | 466.9 | 419.8 | 47.9 | 437.9 | 535.9 | 109.3 | 191.0 | 4.1 |
| Idle after load | – | – | – | – | – | – | – | – |

VmHWM: 376.1 MiB by the end of steady, set at start-up; 470.8 MiB by the end
of stress. The service cgroup's MemoryPeak was 442.3 MiB. The samples cover
the whole 600 s of stress. The load tool then crashed writing the stress
report, a stack overflow in its `maximum()` that is fixed now, so the run has
no stress end mark, taken as its last sample, and idle after load never ran.

Both runs' `figures.txt` show no heap for idle after start: its window was
then the last 30 s, and both runs' report at 30 s came a few ms before it.
The figures above are computed again from `samples.jsonl` with the 45 s
window `tools/load` uses now.

### Live updates

| Run, load | Duration | Writes | Writes a second (target) | Write p50 / p95 / max | Events | Missed | Replayed | Reconnects | Write to event p50 / p95 / max | Refetches | Errors |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| x64 warm-up | 300 s | 179 | 0.60 (0.6) | 2.7 / 3.9 / 83.9 ms | 2,148 | 0 | 0 | 0 | 2.1 / 3.1 / 83.7 ms | 2,166 | 0 |
| x64 steady | 1,200 s | 737 | 0.61 (0.6) | 2.5 / 3.8 / 13.8 ms | 8,844 | 0 | 0 | 0 | 1.9 / 3.0 / 13.7 ms | 8,862 | 0 |
| x64 stress | 600 s | 5,984 | 9.97 (10) | 4.2 / 40.6 / 135.5 ms | 357,240 | 0 | 0 | 0 | 3.2 / 39.3 / 135.3 ms | 357,300 | 0 |
| arm64 warm-up | 300 s | 176 | 0.59 (0.6) | 9.8 / 39.2 / 187.0 ms | 2,112 | 0 | 0 | 0 | 9.0 / not valid | 2,130 | 0 |
| arm64 steady | 1,200 s | 723 | 0.60 (0.6) | 8.6 / 39.0 / 252.7 ms | 8,676 | 0 | 0 | 0 | 10.0 / not valid | 8,694 | 0 |
| arm64 stress | 600 s | 3,467 | 5.8 (10) | report lost | 195,780 | 0 | – | 0 | report lost | – | – |

- Every socket's catch-up on connect was `none` (12, 60 and 200 sockets),
  as expected for a fresh connection.
- The arm64 write-to-event p95 and max are not valid. That run came before a
  fix to the load tool: a tick's event often arrives before the write's
  answer, and it was timed from the item's previous write. Its p50 holds.
- The arm64 stress row is read from the console's progress lines at 600 s.

## Everything connected, 2026-12-26

The figures of [architecture 0019](../decisions/0019-memory-baseline.md#everything-connected-measured-on-the-built-server).

- **Server:** built from the branch of
  [its Task](/tasks/43393b78-c5d1-40ee-8467-20ff072f8870), `dist/main.js`,
  `NODE_ENV=production`, Node v24.24.0, in a container with 12 CPUs and an 8 GB
  limit, without systemd. V8's heap limit was 2,240 MiB.
- **Idle after start and after warm-up** come from two runs side by side that
  ended early in steady, when the container was stopped. Two short rehearsals of
  the connections ran on the same machine during the warm-up.
- **Steady, and stress with idle after load,** come from four more runs, each on
  a new server and all at once: `--steps steady` and
  `--steps stress,idle-after-load`, with and without `--connect-everything`. So
  stress didn't follow the family load, as it does in the baseline.
- **Not run:** idle sockets and media, which connecting doesn't change.

| Figure, MiB | VmRSS | RssAnon | RssFile | Heap used | Heap total | External |
| --- | --- | --- | --- | --- | --- | --- |
| Idle after start, alone | 172.1 | 106.9 | 65.2 | 66.0 | 68.0 | 8.6 |
| Idle after start, before connecting | 170.1 | 104.8 | 65.3 | 66.0 | 68.0 | 8.6 |
| Idle after warm-up, alone | 190.0 | 125.0 | 64.9 | 70.4 | 79.0 | 8.6 |
| Idle after warm-up, connected | 316.5 | 249.8 | 66.8 | 75.5 | 210.8 | 8.7 |
| Steady, alone | 309.3 | 243.7 | 65.6 | 91.4 | 207.0 | 8.7 |
| Steady, connected | 258.0 | 191.0 | 67.0 | 82.1 | 144.3 | 8.7 |
| Peak, alone | 311.5 | 246.0 | 65.9 | 118.8 | 207.5 | 10.3 |
| Peak, connected | 332.2 | 265.2 | 67.4 | 123.9 | 218.8 | 9.2 |
| Stress peak, alone | 437.5 | 371.4 | 66.4 | 158.9 | 250.3 | 8.8 |
| Stress peak, connected | 615.5 | 548.9 | 67.0 | 186.8 | 316.0 | 9.2 |
| Idle after load, alone | 217.2 | 151.2 | 66.1 | 69.6 | 75.0 | 8.7 |
| Idle after load, connected | 289.2 | 222.5 | 66.7 | 82.4 | 86.5 | 8.7 |

VmHWM by the end of steady, set at start-up: 345.8 MiB alone, 349.2 MiB
connected.

| Load | Writes a second (target) | Write p50 / p95 / max | Events | Missed | Write to event p50 / p95 / max | Errors |
| --- | --- | --- | --- | --- | --- | --- |
| Steady, alone | 0.59 (0.6) | 3.5 / 7.2 / 19.6 ms | 8,448 | 0 | 2.7 / 6.1 / 15.9 ms | 0 |
| Steady, connected | 0.59 (0.6) | 7.2 / 17.5 / 67.4 ms | 8,976 | 0 | 6.5 / 15.9 / 66.8 ms | 0 |
| Stress, alone | 7.87 (8) | 27.0 / 164.1 / 652.1 ms | 281,280 | 0 | 25.2 / 159.1 / 651.3 ms | 0 |
| Stress, connected | 7.55 (8) | 80.9 / 489.4 / 62,960 ms | 268,920 | 0 | 77.9 / 475.7 / 1,252 ms | 0 |

| Connected, beside the load | Steady | Stress |
| --- | --- | --- |
| Assistant calls answered, p50 / p95 | 350, 7.9 / 38.3 ms | 1,574, 84.7 / 474.1 ms |
| Sentences answered, p50 / p95 | 19, 4.6 / 23.2 ms | 58, 255 / 1,994 ms |
| Events to the 3 apps | 2,244 | 13,446 |
| Events to each of the 10 webhooks | 467 of 467 | 2,367 of 2,367 |
| Most webhook events waiting | 1 | 281 |

The 63 s write under stress is most likely the API's limit of 600 requests a
minute for a session: the load tool waits as long as the answer says and tries
again, and counts the wait. The run doesn't record which answer it got.

### With a V8 heap cap

Three more runs, each on a new server and all at once, with everything
connected: `--steps stress,idle-after-load`, with Node's `--max-old-space-size`
at 256 and at 384, and without it.

| Figure | No cap | 384 MB | 256 MB |
| --- | --- | --- | --- |
| Stress peak, VmRSS | 562.0 MiB | 479.9 MiB | 468.3 MiB |
| Stress peak, RssAnon | 494.0 MiB | 411.7 MiB | 400.3 MiB |
| Stress peak, heap used / total | 223.1 / 291.5 MiB | 157.1 / 252.8 MiB | 153.7 / 246.0 MiB |
| Idle after load, VmRSS | 298.6 MiB | 280.6 MiB | 283.5 MiB |
| Writes a second (target 8) | 7.43 | 7.46 | 7.41 |
| Write to event p50 / p95 / max | 84 / 689 / 2,738 ms | 90 / 698 / 2,472 ms | 88 / 767 / 15,044 ms |
| Events missed | 0 | 0 | 0 |
| Failed reads after an event | 0 of 264,120 | 0 of 267,240 | 42 of 264,887, connection reset |
| Events to each of the 10 webhooks | 2,339 of 2,339 | 2,352 of 2,352 | 2,360 of 2,360 |

- **Runs differ:** with no cap the peak was 562.0 MiB here and 615.5 MiB in the
  earlier run. One run of each value can't tell 256 and 384 apart in memory.
- **Not shown:** whether the 256 MB cap caused its 42 resets and its 15 s write.
- **Not measured with a cap:** the family load, a backup, a restore, media and a
  large outside calendar, whose reader has its own 256 MB heap limit.

## Notes

- **The container cgroup** counts the journal too. The server logs every
  request at `info`, about 190 MB in the x64 run, most of it during stress,
  and journald kept it in memory. That is why the container figure rises to
  715 MiB while the service stays at 264 MiB. Judge the app by the service
  cgroup or RSS. Where journald keeps a family's request log at `info` on a
  real Pi is worth a look in part 12.
- **Start-up** holds a 151 MiB heap, and VmRSS about 212 MiB on x64, for the
  first seconds, until V8's first full collection brings the heap to about
  21 MiB. That start-up sets the run's VmHWM until stress.
- **V8's heap limit** was 4,288 MiB in both runs, sized from the host's
  memory, not the container's 2 GB cap.
- **Earlier attempts** that taught the tooling something, kept out of the
  figures:
  - a fresh Debian has no `/etc/sysusers.d`, so `install -D` is needed, which
    [deploy/README.md](../../../deploy/README.md) now says;
  - Fastify's netlink use under `RestrictAddressFamilies` when it listens on
    `0.0.0.0`;
  - a Node report's reverse-DNS lookups stalling the server for 20 s per
    report, fixed with `--report-exclude-network`;
  - two load-tool bugs, the `maximum()` stack overflow and the write-to-event
    timing.
