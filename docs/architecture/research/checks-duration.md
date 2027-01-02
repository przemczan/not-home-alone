# Why the checks take so long, and how to speed them up

Measured on 2026-12-30 at commit `7c04a5da6`. "Now" means then. All seven follow-ups are built in
the repository since; two of them also need [Project settings](#the-project-settings).

## Summary

- **A new Task's first full run takes about 30 minutes**, and The Office ends a command at 30. Two earlier ones passed in 28 min 58 s and 29 min 52 s; the steps measured here add up to 31.5. The limit ended two runs on 29 December.
- **Nearly half of a new Task's mobile check is downloading:** 581 s of 1,235 s, at almost no CPU. Each Task starts with empty Gradle folders.
- **The mobile tests use one CPU of ten.** With 3 test JVMs, `jvmTest` took 153 s instead of 374 s.
- **The browser tests gain from more workers.** With 3 they took 334 s instead of 446 s, all 307 passing.
- **Any change under `apps/server/src` reruns all 2,532 JVM tests**, though one class reads those files.

**Recommendation at the time:** do these four, in this order. No test is skipped, and none needs a higher limit.

1. Run `jvmTest` in 3 JVMs.
2. Run the browser tests with 3 workers.
3. Give the test that reads the server's sources a task of its own.
4. Fill the Shared cache from `main`, once the two tests that fail at random are fixed.

The first two alone bring a new Task's run to about 26 minutes (estimate), under the limit.

| Full run (web and mobile) | Now | After (estimate) | Target |
| --- | --- | --- | --- |
| New Task (cold) | 29 to 31.5 min | 13 to 16 min | 16 min |
| Edit in `apps/mobile/shared` (warm) | about 20 min | 14.6 min | 15 min |
| Server edit, in a Task that changed mobile files (warm) | about 18 min | 10 min | 10 min |

The 31.5 minutes are the sum of two measured halves. The other "now" figures and all of "after" are sums of steps measured in different runs. The cold run's 13 minutes assume that nearly every compile result comes from the Shared cache, its 16 minutes that none does.

## Where the time goes

### By step

| Step | Cold | Warm, nothing changed |
| --- | --- | --- |
| Lint, typecheck, format check | 16 + 18 + 20 s | the same |
| Build | 8 s | the same |
| Unit tests (Vitest, 8,952 tests) | 145 s | the same |
| Browser tests (Playwright, 307 passed, 8 skipped) | 446 s | the same |
| Mobile check (Gradle) | 1,241 s | 53 s |
| **Total** | **1,893 s** | **about 706 s** |

The web steps were measured once and are assumed the same when warm; the records agree (619 and 723 s for runs without a mobile check).

### The mobile check, cold (1,235 s inside Gradle)

| Part | Time | Note |
| --- | --- | --- |
| Downloading | 581 s | 3,717 requests, 1.13 GB, all in the first 616 s |
| Starting and configuring, between downloads | about 35 s | |
| Compiling and lint | about 205 s | Android, JVM and iOS overlap; iOS tasks were active for 173 s of it |
| Android host tests (1,033 cases) | 40 s | |
| `jvmTest` (2,532 cases) | 374 s | 158 s of it in the 45 screenshot classes |

Drawing and comparing the 1,600 screenshots happen in the same calls, so the comparison alone can't be split out.

### The slowest

| | Gradle task | s | Test class | s | Browser test file | s |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `shared:jvmTest` | 374 | `ShellTest` | 19.8 | `screens` | 89 |
| 2 | `shared:compileKotlinJvm` | 119 | `ShellScreenshotTest` | 16.4 | `chat` | 87 |
| 3 | `shared:compileAndroidMain` | 119 | `InstallOutcomeTest` (Android) | 11.8 | `sso` | 43 |
| 4 | `shared:compileKotlinIosSimulatorArm64` | 101 | `ShoppingListScreenTest` | 10.9 | `passkeys` | 37 |
| 5 | `shared:compileTestKotlinJvm` | 50 | `NotesScreenTest` | 9.1 | `notes-editing` | 31 |
| 6 | `api-client:compileAndroidMain` | 48 | `ProfileScreenTest` | 8.4 | `members` | 28 |
| 7 | `api-client:compileKotlinJvm` | 46 | `ConversationScreenTest` | 8.2 | `second-factor` | 27 |
| 8 | `api-client:compileKotlinIosSimulatorArm64` | 40 | `LocationSharingScreenTest` | 7.4 | `notes` | 22 |
| 9 | `shared:testAndroidHostTest` | 40 | `AppTest` | 7.3 | `calendar-views` | 19 |
| 10 | `shared:compileAndroidHostTest` | 22 | `EventScreenshotTest` | 6.9 | `tasks-approval` | 18 |

Tasks overlap, so their times don't add up. A browser file's time is summed over the phone and desktop projects.

### Why it grew in December

| | 13 Dec | 16 Dec | 23 Dec | 30 Dec |
| --- | --- | --- | --- | --- |
| Unit tests | 3,590 | 6,484 | 8,198 | 8,952 |
| Browser tests passed | 74 (1.3 min) | 259 (5.6 min) | 276 (6.5 min) | 307 (7.4 min) |
| Mobile test files | 0 | 138 | 328 | 388 |
| Screenshots | 0 | 242 | 1,262 | 1,600 |

The mobile check joined the `test` command after 16 December. The iOS compile joined on the 24th, and by the 28th the check had 114 tasks instead of 87.

## The leads

| Lead | Answer | Evidence |
| --- | --- | --- |
| A 30-minute limit ended two runs on 29 December | **Confirmed** | Both records say "ran out of time after 30 minutes and was ended" ([one](/tasks/a8e87b94-4d6c-4a4b-8dcf-e3b4334bf609), run 2, and [the other](/tasks/7a342dca-db93-4b33-b8a9-d3f5f28fdf6a), run 3), both in `jvmTest`. Other runs failed that day on a check, not on the limit. The Office's spec gives 30 minutes for a Script Stage's command. |
| `jvmTest` reruns on any server change | **Confirmed** | After one comment in `app.ts`, Gradle gave the reason: `serverSources … app.ts has changed`. In the records, runs with 14 executed tasks include `jvmTest`, and runs with 12 don't. |
| `jvmTest` runs one class at a time | **Confirmed** | About 1.2 CPUs busy throughout. See the options for 2, 3 and 4 JVMs. |
| New Tasks start with cold Gradle folders | **Confirmed** | Both volumes were empty at the start of this Task. |
| Gradle's build cache can be reused between Tasks | **Confirmed**, through the Shared cache only | In a second checkout at another path, 50 tasks came from the cache and nothing was downloaded: 214 s in all, with 3 test JVMs. See Safety below. |
| The iOS compile costs time on every run | **Partly** | Nothing when no mobile source changed. After an edit in `shared`: 312 s without it, 337 s with it, so about 25 s (one run each). |
| 2 browser workers are as fast as more | **Refuted** | 446 s with 2, 334 s with 3, 300 s with 4. The comment dates from 12 December. |
| Several server instances would help | **Not measured**, small gain | The projects that run alone take the last 50 to 70 s. A second instance could overlap at most that. |
| Web and mobile checks could overlap | **Refuted** for the memory limit | Browser tests peak at 3.0 GB with 3 workers, and a mobile check that compiles peaks at 6.0 GB: 9 GB against a limit of 8 GiB. |
| The run environment has 4 CPUs | **Refuted** | The container may use 10 (`cpu.max`); The Office gives it the computer's cores less 2. The limits of 8 GiB and 1,024 processes are as described. |

The planning questions:

- **Do the common tests run twice?** Yes: 982 cases run on both the JVM and the Android host. The second run costs about 3 s and proves the Android build of the same code, so keep it.
- **A gap that exists today:** a Task that changes only the server skips the mobile check, so `NotificationTypeLabelsTest` never sees that change. No option here widens the gap. Follow-up 7 closed it, with a Vitest test.

## The options

Memory is the peak of what processes really held, with 1 GB meaning 1,000 MiB (the limit is 8,192 MiB). File cache comes on top and is given back when needed. No run was stopped for lack of memory.

The gains of A and B need free CPUs. Every Task's run environment may use the same 10, so two Tasks running their checks at once share them, and each gains less than measured here.

### Recommended

| Option | Gain | Cost and risk | Changes | Why the tests prove the same |
| --- | --- | --- | --- | --- |
| **A. 3 JVMs for `jvmTest`** (`maxParallelForks = 3`) | 221 s whenever `jvmTest` runs: 374 to 153 s (measured) | One line. Peak 6.0 to 6.1 GB, about what compiling already needs (measured). Tests that depend on timing may show up more. | `shared/build.gradle.kts` | The same 2,532 cases ran in every variant; only the JVM they run in differs. |
| **B. 3 browser workers** | 112 s on every web run (measured) | One line. Peak 587 of 1,024 processes and 3.0 GB (measured). | `playwright.config.ts` | The same 307 tests, projects and order between projects. |
| **C. A task of its own for `NotificationTypeLabelsTest`** | About 155 s with A, or 375 s without it, on a server edit (measured: 49 s in all, 1.7 s for the new task) | About 15 lines. The new task must stay in `allTests`, or the test is silently lost. | `shared/build.gradle.kts` | The class moves to a task `mobileCheck` still runs, with the same inputs. The prototype ran the same 3,565 cases in all. Built: see [Measured after building](#measured-after-building). |
| **D. Fill the Shared cache** | About 581 s per new Task (estimated: the downloads were measured, and the second checkout needed none). Up to 4 more minutes of compiling while the Task's sources match the fill (estimated from that same run) | About 3.4 GB to copy per Task, 15 s here, outside the command's time limit. Each fill is a cold run of about 20 min, which gives way to Stages. | `.devcontainer/compose.yaml` and Project settings | Gradle checks every input before it reuses a result. |

**What D needs**

- The label `office.shared-cache: "true"` on the volumes for `/root/.gradle` and `/root/.konan`. They were renamed from `gradle-home` and `konan-home` to `gradle-cache` and `konan-cache` when they got it: Compose asks before it recreates an existing volume whose labels changed, so a Task that already had them couldn't start its run environment.
- **A new command that runs `pnpm mobile:check` unconditionally.** The existing `mobile-check` compares with `main`, so on `main` itself it finds no changes and would fill nothing.
- **Follow-up 4 first** (built). A fill whose command fails is thrown away, and isn't tried again until the listed files change or the user asks. One of the two tests failed in 1 of 7 mobile checks.
- As the files that start a fill: the Gradle files listed under [The Project settings](#the-project-settings). Adding the sources would keep the compile results fresher, for many more fills.

**Is D safe?** Yes, by The Office's design. Only a fill writes the Shared cache, a fill runs `main` alone, and each Task works on its own copy. One Gradle build cache written by every Task would not be safe: a Task's unreviewed build could hand results to another.

### Possible later

| Option | Gain | Why not now |
| --- | --- | --- |
| 4 browser workers | 34 s more (measured) | 701 processes and 3.7 GB. Start with 3 and see that it stays steady. |
| 4 JVMs for `jvmTest` | 18 s more (measured) | Peak 6.3 GB without a compile before it, for little gain. |
| Lint, typecheck and format check at the same time | About 35 s (estimated from their times) | Peaks add up to 5.7 GB, so it fits. Worth doing with follow-up 6. |
| A second server instance for the projects that run alone | 50 s at most (estimated) | Each instance needs its own server, four stub providers and set-up journey. |

### Not recommended

- **Turning off Koin's `strictSafety`.** It makes `compileTestKotlinJvm` run every time, about 40 s even with nothing changed (measured). But it is a check: [Koin's docs](https://insert-koin.io/docs/reference/koin-annotations/options) say that without it a graph error can reach runtime.
- **Moving the iOS compile elsewhere.** It saves about 25 s, and Tasks would then learn of iOS errors only after they land.
- **Running the web and mobile checks together.** See the memory figures above. Overlapping the browser tests with a mobile check that ran no JVM tests did pass (357 s for both, 5.2 GB), but a mobile edit would go over the limit.

## Recommended order, as follow-up Tasks

1. **Run the mobile app's JVM tests in three processes:** option A. Built on 2026-12-30.
2. **Run the browser tests with three workers:** option B, with the outdated comment replaced by these figures. Built on 2026-12-30.
3. **Rerun only the test that reads the server when the server changes:** option C. Built on 2026-12-30 as `:shared:notificationTypeLabelsTest`.
4. **Fix two tests that fail at random:** both failed once during these measurements, and each such failure costs a whole run. Built on 2026-12-30; the causes are [below](#the-two-tests-that-failed-at-random).
   - `ShellScreenshotTest`, screen `3.1-just-say-it-failed-dark`: the text field had lost focus when the picture was taken. It failed in 1 of 7 runs, with one JVM.
   - `restore.test.ts`, "restores it, and the pre-restore snapshot prunes none of them": it went over Vitest's 5 s limit in the only full unit test run. Alone it takes 0.4 s (3 runs), so it is slow only under load.
5. **Fill the Shared cache for new Tasks:** option D. The volumes are labelled and the command that fills it exists since 2026-12-30; it is still to be chosen on the Project page. It has the largest gain for a cold run; it comes late because it changes the Project's settings and needs follow-up 4.
6. **Move the `test` command into a script that times each step:** see Noticing growth. The script, `pnpm checks`, was built on 2026-12-30, and the `test` command runs it.
7. **Check notification labels when only the server changes:** a Vitest test that each label key and module name exists in the translations, beside the Kotlin test. Built on 2026-12-30 in `notification-types.test.ts`. Another Vitest test already fails when the app's texts differ from the translations.

### Measured after building

One run each, on a computer shared with other work:

| Run | Time |
| --- | --- |
| `allTests` and the screenshot check, with `jvmTest` run again | 213 s |
| The same after a server edit: only `notificationTypeLabelsTest` runs | 46 s |
| `pnpm mobile:check` after an edit in `shared`, peak 6.3 GB | 515 s |
| `pnpm mobile:check` from empty volumes, without a Shared cache | 993 s |

- The edit in `shared` took 337 s in the measurements above, so compare it with care: the load on the computer wasn't recorded.
- From empty volumes it took 1,241 s before option A.
- The new task waits for `jvmTest`, so its JVM never adds to that task's three.
- Gradle was killed for lack of memory when `pnpm lint` ran beside a compiling mobile check. Its test JVMs outlived it and made the next run fail as well. Run nothing else beside the mobile check.
- Gradle was killed again on 2027-01-01, at a limit of 10 GiB, with nothing beside it. The JVM sources were already compiled, so `jvmTest` started while the iOS and Android ones still compiled. Since then `jvmTest` waits for every compile in `shared`: the same check from the same state passed in 325 s, with a peak of 5.6 GiB (one run).
- **Not measured yet:** a Shared cache fill, and a new Task that starts from one.

### The two tests that failed at random

- **`ShellScreenshotTest`, `3.1-just-say-it-failed`.** The field gives up its focus when the "Claude is reading it" panel opens. The test's server failed at once, so that panel was sometimes never drawn and the field kept the focus, as the recorded picture showed. The test now holds the failure back until the panel shows, as it does on a phone. This cause was read from the code; the failure itself wasn't reproduced.
- **`restore.test.ts`.** It waits for the disk: every snapshot syncs it many times, and the test took 8. Busy CPUs slowed it from 0.45 s to 1.1 s, and six programs writing to the disk pushed it past 5 s. Its retention is now 2, so it takes fewer snapshots, but a busy disk still failed it on 2027-01-02. Skipping the server's own syncs saved only about a quarter of the time. Since then the file keeps its data in memory, in Linux's `/dev/shm` (`memoryFolder` in `test-support`). With six programs writing to the disk, 14 to 20 of its 28 tests timed out in each of three runs before that; after it all passed, in 0.2 s at most each (one run). It uses up to 8 MB of the 64 MB a container gives that folder.

## Noticing growth

The `test` command was one long line in the Project's settings and printed no times per step. `scripts/run-checks.ts` (`pnpm checks`) replaces it with the same rules for what runs. It ends with one line per step, and with a warning when the whole run is over its target:

| Run | Target |
| --- | --- |
| Without the mobile check | 10 min |
| With the mobile check | 15 min |
| With the mobile check, before Gradle has downloaded any dependency (cold) | 16 min |

It warns and doesn't fail, as the workstation is shared. It can't tell a server edit in a Task that changed mobile files earlier from a mobile edit, so that run gets 15 minutes and not 10.

## The Project settings

These aren't in the repository. The first two were made on 2026-12-30; the Shared cache is the user's to set.

1. **The `test` command** runs the script where the branch has it, and the earlier line where it doesn't, so a Task that started earlier keeps working: `if [ -f scripts/run-checks.ts ]; then node scripts/run-checks.ts; else <the earlier line>; fi`. The fallback can go once no such Task is left.
2. **A new command**, `mobile-check-always`, that runs `pnpm mobile:check`.
3. **The Shared cache**, on the Project page only, after this is on `main`, as a fill runs `main` and fails without labelled volumes:
   - Command that fills it: `mobile-check-always`; commands before it: `install`.
   - Files that start a fill, one per line: `apps/mobile/gradle`, `apps/mobile/gradle.properties`, `apps/mobile/androidApp/build.gradle.kts`, `apps/mobile/api-client/build.gradle.kts`, `apps/mobile/build.gradle.kts`, `apps/mobile/settings.gradle.kts`, `apps/mobile/shared/build.gradle.kts`.

## Experiments

| Part | Fits? | Score |
| --- | --- | --- |
| The slowest JVM test classes | Yes, after A | Seconds of `:shared:jvmTest`, with 2,532 cases passing as the check |
| The browser tests | Yes, after B | Seconds of `pnpm test:e2e` after a build, with 307 passing as the check |
| C and D | No | Each is one known change |

Both need a new command that prints the count of passed tests, as `unit-test-time` does, so that removing a test can't improve the score.

## How it was measured

- **Where:** the Task's run environment: 10 CPUs, 8 GiB, 1,024 processes. The computer's load was 2.5 to 6 at the start of each run, from other work included.
- **Repeats:** one run per figure, so treat differences under about 10% as noise.
- **Records:** 20 Tests Stage runs of 13 to 30 December, read from The Office.
- **Sampling:** a script around each command read `memory.stat`, `pids.current` and `cpu.stat` every 2 s.

Long runs, in order:

| Run | Command or temporary edit | Mobile check | Peak memory |
| --- | --- | --- | --- |
| Cold mobile | `pnpm mobile:check --profile`, empty volumes | 1,241 s, one screenshot failed | 6.0 GB |
| Cold web | each step of the `test` command by itself, JSON reporters on. Lint and the format check failed on the measuring files, and one unit test on its time limit | | 4.0 GB (Vitest) |
| 2 JVMs | nothing changed; `jvmTest` reran as it had failed (206 s) | 261 s | 3.9 GB |
| Warm | nothing changed | 53 s | 2.3 GB |
| 4 JVMs | a comment added to `apps/server/src/app.ts` (`jvmTest` 135 s) | 191 s | 6.3 GB |
| 3 JVMs | a constant added to `App.kt` in `shared` (`jvmTest` 153 s) | 337 s | 6.0 GB |
| Second checkout | the repository's files copied to another folder, 3 JVMs | 214 s | 5.1 GB |
| Browser, 3 and 4 workers | `pnpm test:e2e --workers=N` | | 3.0 and 3.7 GB |
| Option C, then a server edit | the new task added to `shared/build.gradle.kts` | 213 s, then 49 s | 5.2 GB |
| No iOS compile | a constant in `App.kt`, the iOS compile tasks left out with `-x` | 312 s | 6.1 GB |
| Overlap | 3 browser workers with a mobile check; `jvmTest` came from the cache | 87 s | 5.2 GB |

- **Gradle's split** comes from `-Dorg.gradle.internal.operations.trace=<file>`, which logs each download, task and test with its times.
- **The number of JVMs** was set by an init script (`-I`) that sets `maxParallelForks` on every `Test` task, so in those runs the Android host tests (40 s in one JVM) were split too. Option A sets it on `jvmTest` alone, so its totals may come out a few seconds higher.
- **Not measured:** a warm server edit with one JVM (the records give 6 min 46 s to 6 min 56 s), a real Shared cache fill, and several server instances.
- Every temporary edit was undone.
