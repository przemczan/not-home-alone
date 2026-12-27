# 0019: The memory baseline, measured in a 2 GB container

The walking skeleton's server uses about 105 MiB under a family's load and
peaks at about 265 MiB under a stress load, measured natively on x64. That
leaves well over 1.5 GB of the 2 GB target for the system and later parts.
The live updates held under both loads, with no event missed.

- **Status:** measured, 2026-12-12, in [Memory baseline in an arm64 container capped at 2 GB, written as an architecture ADR](/tasks/aed69b5b-4a6c-4174-b9e2-1d1bb6d47325).
  To be measured again on a real 2 GB Raspberry Pi.

## Context

[0001](0001-minimum-target-server.md) sets a 2 GB, 64-bit server as the
minimum, and the stack research only estimated memory
([README › Handed to the build](../README.md#handed-to-the-build)). No
Raspberry Pi was at hand, so the release from part 1 (the Task 7 tarball with
its bundled Node 24.24.0) ran under its own systemd unit in a Debian 13
(trixie) container, the base of 64-bit Raspberry Pi OS. The container was
capped with `--memory=2g --memory-swap=2g` and ran twice:

- **x64, natively**, on the workstation's AMD Ryzen 7 8845HS.
- **arm64 under qemu-user emulation**, on the same machine.

[`tools/load`](../../../tools/load/README.md) put a scripted family on it
through the public API only, and sampled memory from outside the server.
[memory-baseline-run.md](../research/memory-baseline-run.md) has the
environment, the commands to rerun, and every figure.

## Decision

### The baseline

In MiB, except per socket. RSS is VmRSS from `/proc/<pid>/status`. Heap is
V8's used and total, from a Node diagnostic report on SIGUSR2. Service is the
unit's cgroup `MemoryCurrent`.

| Figure | x64 RSS | x64 heap used / total | x64 service | arm64 RSS | arm64 heap used / total | arm64 service |
| --- | --- | --- | --- | --- | --- | --- |
| Idle after start | 88.9 | 20.2 / 22.4 | 101.8 | 254.5 | 20.0 / 22.5 | 202.6 |
| Idle after warm-up | 106.5 | 24.2 / 34.4 | 118.3 | 272.1 | 21.9 / 29.7 | 228.8 |
| Steady, family load | 103.8 | 26.2 / 37.9 | 114.5 | 276.9 | 25.9 / 34.0 | 240.7 |
| Peak, family load | 139.8 | 51.5 / 97.7 | 145.9 | 284.2 | 29.5 / 37.7 | 248.4 |
| Per open socket (KiB) | 12.4 | 3.9 / – | 28.4 | 2.6 | – | 3.4 |
| Stress peak | 249.5 | 100.1 / 177.9 | 264.4 | 466.9 | 109.3 / 191.0 | 437.9 |
| Idle after load | 75.5 | 23.5 / 26.9 | 76.8 | not measured | not measured | not measured |

- **Steady** is the median of the family load's last 15 of 20 minutes. Each
  **peak** is the largest sample of each figure on its own. **Idle** figures
  are medians of a rest; idle after start's is the first minute's last 45 s,
  once start-up has settled.
- **The family load** has 6 members with 2 open screens each, 3 shared lists
  of 40 items, and each member adds, ticks or unticks an item every 10 s on
  average. **The stress load** has 20 members with 3 screens each, and each
  acts every 2 s. Every screen refetches the list on each event, as the web
  app does.
- **Per socket** is 200 idle live-update sockets against the rest before
  them, divided by 200. It is within the noise of the samples, under about
  30 KiB a socket. A family's dozen screens cost well under 1 MiB.
- **No leak:** after the stress load, the x64 heap is back to 23.5 MiB used,
  the same as after warm-up, and RSS falls below it.
- **Start-up** briefly takes more than the steady load: VmHWM reaches
  about 242 MiB on x64 and 376 MiB on arm64 in the first seconds, with a
  151 MiB heap, until the first full collection. This is within the budget.
- **The arm64 stress peak** comes from the memory samples, which cover the
  whole 600 s. The load tool then crashed writing its report (fixed since),
  so that run has no idle after load. Under emulation, the stress load
  reached about 5.8 of its 10 writes a second.

### The budget

- **The app's share of 2 GB:** about 120 MiB idle and 270 MiB at the
  stress peak (the service cgroup's peak was 268 MiB on x64). That leaves
  about 1.75 GiB for the system, the page cache, and later parts, less what
  Raspberry Pi OS itself takes, which the real-Pi run measures.
- **The rule:** a later part that adds more than 50 MB to any figure here,
  idle or under load, measures again with `tools/load` and records the new
  figures against this ADR. Parts 8 (sharp, ffmpeg) and 12 (installation,
  updates and backups) cite it.
- **No V8 heap cap now.** The stress peak RSS, 250 MiB, is far under the
  600 MB at which a cap would be proposed. With everything connected a later run
  passed it, and a cap was weighed again and
  [still not set](#a-heap-cap-considered-and-not-set). V8 sized its heap limit at
  4,288 MiB here, above the container's cap, because it reads the host's
  memory. The real-Pi run records the limit V8 picks on 2 GB. If a later
  part's figures come near 600 MB, propose a cap then.

### Media, measured in the release

The media step of `tools/load` sends a 4K HEVC video, a 1080p video, a 12 MP
HEIC and a 48 MP JPEG through chat, with the release's own ffmpeg, under the
same unit and cap. It runs after the stress load, or alone with
`--steps media`. Its figure is VmHWM of the service's main process at the end
of the step (the child processes' memory is in the service's cgroup peak). The
rule above is against the idle and stress figures of the table.

| Figure | x64 | arm64 |
| --- | --- | --- |
| Media peak, RSS (VmHWM) | not yet measured | not yet measured |
| Media peak, service (`MemoryPeak`) | not yet measured | not yet measured |
| Over the stress peak, RSS / service | not yet measured | not yet measured |

The chat ADRs [0008](../../chat/decisions/0008-video-stripped-and-posters-with-ffmpeg.md#measured-in-the-release)
and [0009](../../chat/decisions/0009-heic-decoded-by-ffmpeg.md#measured-in-the-release)
list each job. Until the pinned downloads are added, the video and HEIC
samples are small fixtures, so only the JPEG row is a full-size figure.

### Outside calendars, measured on the built server

Reading an outside calendar's file starts a worker thread, a second V8 heap
([calendar 0014](../../calendar/decisions/0014-outside-calendars.md)).
Measured on 2026-12-24, on x64, on the whole built server (`dist/main.js`,
`NODE_ENV=production`) with a fresh family. The file had 5,105,592 bytes, just
under the 5 MB limit: 5,000 events, 500 of them weekly with 30 occurrences
each. It was added through the API, then refreshed twice, half a minute apart.
RSS in MiB; the peak is VmHWM, reset before each read.

| Read | RSS before | Peak RSS | Added | Time |
| --- | --- | --- | --- | --- |
| First | 161.7 | 274.7 | 113.0 | 0.57 s |
| Second | 181.9 | 283.5 | 101.6 | 0.59 s |
| Third | 251.5 | 321.4 | 69.9 | 0.59 s |

- **The server's peak while reading a 5 MB file: 321 MiB**, about 115 MiB at
  most over what it held before. V8 gives the memory back slowly: RSS was
  259 MiB a minute after the third read.
- **Within the budget:** 115 MiB on top of the table's stress peak is about
  365 MiB, far under the 600 MB at which a heap cap would be proposed. Only one
  file is read at a time, and the worker's own heap is capped at 256 MiB, plus
  32 MiB for young objects.
- **The server kept answering.** During these reads the slowest answer took
  0.2 s, most likely while the main thread stored about 19,000 occurrences. A
  file of 4,000 rules that never match took 8.8 s to read; meanwhile the
  slowest answer took 3 ms.
- **Not the baseline's conditions:** this ran on Node 22.23.4 rather than the
  release's Node 24, with no systemd unit and no 2 GB cap, so compare what a
  read adds rather than the totals. It adds more than 50 MB, so by the rule
  above the idle and stress loads are to be run again with `tools/load`. That
  is not done yet, and belongs with the real-Pi run.

### Everything connected, measured on the built server

Measured on 2026-12-26, on x64, for [integrations](../../integrations/spec.md):
the same loads with nothing connected ("alone") and with 3 apps, 3 assistants,
10 webhooks and an AI provider in use ("connected"). RSS in MiB.

| Figure | Baseline, 2026-12-12 | Alone | Connected | Connected, heap used / total |
| --- | --- | --- | --- | --- |
| Idle after start | 88.9 | 172.1 | 170.1 (nothing connected yet) | 66.0 / 68.0 |
| Idle after warm-up | 106.5 | 190.0 | 316.5 | 75.5 / 210.8 |
| Steady, family load | 103.8 | 309.3 | 258.0 | 82.1 / 144.3 |
| Peak, family load | 139.8 | 311.5 | 332.2 | 123.9 / 218.8 |
| Stress peak | 249.5 | 437.5 | **615.5** | 186.8 / 316.0 |
| Idle after load | 75.5 | 217.2 | 289.2 | 82.4 / 86.5 |

- **A family's use fits a 2 GB Pi:** at most about 332 MiB, some 21 MiB more
  than with nothing connected.
- **The stress peak passes 600 MB**, the point at which this ADR calls for
  proposing a V8 heap cap. Connecting everything added about 178 MiB to it. A
  second run with nothing changed peaked at 562.0 MiB, so single runs differ by
  some 50 MiB. A cap was [measured and not set](#a-heap-cap-considered-and-not-set).
- **The server itself has grown** by more than 50 MB in every figure since the
  baseline, with nothing connected: that is the modules built since, and the
  different conditions below.
- **V8 decides when to give memory back**, so RSS at rest varies between runs:
  connected was lower than alone in steady. Heap used, 82 against 91 MiB there,
  shows that connecting holds no lasting memory of note.
- **Nothing was lost:** no event missed, no error, and all 10 webhooks got every
  event, once and well signed. Under stress it was slower: a write to its event
  took 78 ms at p50 and 476 ms at p95, against 25 and 159 ms alone.
- **Not the baseline's conditions:** no real Pi, no 2 GB cap and no systemd unit,
  four servers side by side on one machine, and 8 writes a second of stress
  rather than 10. [The run](../research/memory-baseline-run.md#everything-connected-2026-12-26)
  has the details.

### A heap cap, considered and not set

Decided on 2026-12-26 by the CTO, in the user's place (Auto mode), after
[three stress runs side by side](../research/memory-baseline-run.md#with-a-v8-heap-cap)
with everything connected, one for each value of Node's `--max-old-space-size`:

| Cap | Stress peak, RSS | Heap total | Failed reads |
| --- | --- | --- | --- |
| None | 562.0 MiB | 291.5 MiB | 0 |
| 384 MB | 479.9 MiB | 252.8 MiB | 0 |
| 256 MB | 468.3 MiB | 246.0 MiB | 42 of 264,887 |

**No cap is set:**

- A family's load peaks at 332 MiB, so a 2 GB Pi has room, and a cap would fix
  nothing a family meets.
- The evidence is thin: one run of each value, and the 82 MiB that 384 MB saved
  isn't far above the 53 MiB between the two runs without a cap. Without one the
  heap never reached 384 MiB.
- A cap that is too low crashes the server, and a backup, a restore, media and a
  large outside calendar weren't measured with one.

**Decide again after a run on a real 2 GB Pi** that covers the family load,
stress, a backup, a restore and media, with and without the cap. Try 384 MB
first. 256 MB isn't recommended: its run had the failed reads and a write that
took 15 s, though it isn't shown that the cap caused them.

### The live updates

The live updates held under load, natively on x64:

| Load | Writes a second (target) | Events received | Missed | Replayed | Reconnects | Write to event p50 / p95 |
| --- | --- | --- | --- | --- | --- | --- |
| Steady family, 20 min | 0.61 (0.6) | 8,844 | 0 | 0 | 0 | 1.9 / 3.0 ms |
| Stress, 10 min | 9.97 (10) | 357,240 | 0 | 0 | 0 | 3.2 / 39.3 ms |

Under emulation, arm64 also missed no event and never reconnected. The
family load reached its rate with a write p50 of 8.6 ms. Its write-to-event
p95 isn't reported: the run came before a bug in the load tool's timing was
fixed, and under emulation it would say little anyway.

With [modules 0013](../../modules/decisions/0013-module-contract-as-built.md),
which records the shopping list built and switched only through the module
contract, this answers the first Prototype question: the module contract and
the live updates fit the chosen architecture.

### Container-only changes

The release's unit runs unchanged. The container adds one drop-in,
`tools/load/container/nothomealone.service.d/baseline.conf`:

- `Environment=LISTEN_HOST=0.0.0.0`, so the host reaches the server through
  the published port. A real Pi keeps `127.0.0.1`.
- `RestrictAddressFamilies=AF_NETLINK`, added to the unit's list, at the
  time of the run. Listening on `0.0.0.0`, Fastify lists the network
  interfaces over netlink to log them, and the unit's list refused it, so
  the server stopped at start. Since then the release's unit allows
  `AF_NETLINK` itself, because anyone who sets `LISTEN_HOST` to `0.0.0.0`
  met the same crash (Fastify has no option to skip the listing), and the
  drop-in no longer carries this line.
- `Environment=NODE_OPTIONS=--report-on-signal --report-signal=SIGUSR2 --report-exclude-network --report-directory=/var/lib/nothomealone/reports`,
  for the heap figures. Without `--report-exclude-network`, each report
  looked up every socket's endpoint by reverse DNS on the main thread and
  stalled the server for about 20 s.
- `StateDirectory=nothomealone/reports`, where those reports go.

## Caveats

- **Not a real Pi.** These figures come from a capped container on an x64
  workstation, with arm64 under qemu-user emulation. They are to be measured
  again on a real 2 GB Raspberry Pi with `tools/load` and the same steps.
- **RSS under emulation includes the emulator's own memory.** That is why
  the arm64 RSS reads about 165 MiB above x64 at idle. Trust the x64 RSS. The
  heap figures, which V8 counts itself, agree on both architectures.
- **The hardening may not be enforced under emulation.** The x64 run stopped
  on `RestrictAddressFamilies` while the arm64 run did not, so systemd's
  seccomp filters likely don't take effect under qemu-user. The arm64 run
  shows that the arm64 tarball and its bundled Node start under the unit,
  not that the unit's hardening holds on arm64.
- **The media figures come from the same kind of run:** a capped container,
  x64 native and arm64 under qemu, not a Pi.
- **arm64 idle after load was not measured,** and its stress load fell short
  of its rate. Both are for the real-Pi run.

## Alternatives rejected

- **Wait for a real Pi:** the walking skeleton and parts 8 and 12 need a
  baseline now. The real-Pi run replaces these figures when it comes.
- **Measure with the dev server, without the unit and the cap:** it would
  leave out the bundled Node, the unit, and what 2 GB holds.
- **An endpoint in the app that reports its own memory:** it adds production
  code for a measurement. `/proc`, the cgroup and Node's diagnostic reports
  give the same figures from outside.
