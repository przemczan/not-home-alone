package com.nothomealone.settings.updates

import com.nothomealone.settings.InstallMethod
import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.descriptors.PrimitiveKind
import kotlinx.serialization.descriptors.PrimitiveSerialDescriptor
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlin.time.Instant

/**
 * Settings › Updates (design 15.2), as `GET /updates` and `POST /updates/check` answer it: the release running, the
 * latest release the check found, the check, whether Settings can install an update, and the last run.
 */
data class UpdatesOverview(
    val installMethod: InstallMethod,
    val running: RunningRelease,
    /** The GitHub repository releases come from, `owner/name`, which [oneLiner] names; null for a build that names none. */
    val repository: String?,
    /** Where updates come from: signed releases, or on a test instance one git branch. */
    val source: UpdateSource = UpdateSource.Release,
    /** The git branch a test instance updates from, in [UpdateSource.Git]; null otherwise. */
    val git: GitSource? = null,
    val check: ReleaseCheck,
    /** The latest release the last good check found; null before one, or when there is none, and in git mode. */
    val latest: Release?,
    /** Whether [latest] is newer than the release running; in git mode, whether the branch's latest commit isn't the one running. */
    val newer: Boolean,
    /** Whether [latest] is older than the release running, which Settings never installs. */
    val older: Boolean = false,
    /** Whether [latest] is on the running release's image tag track, which `docker compose pull` follows. */
    val sameTrack: Boolean,
    val availability: UpdateAvailability,
    /** The last update run; null before the first. */
    val run: UpdateRun?,
)

data class RunningRelease(
    val version: String,
    val architecture: Architecture,
    /** The commit the build was made from, 40 hex digits; null for a build that names none. */
    val commit: String? = null,
    /** The branch a development build was made from; null for a release. */
    val branch: String? = null,
)

enum class Architecture { X64, Arm64 }

/** Where an install's updates come from: signed [Release]s, or on a test instance the latest commit of one [Git] branch. */
enum class UpdateSource { Release, Git }

/** The branch a test instance in git mode is on, which updates build, the branches it may switch to, and what its last check found. */
data class GitSource(
    /** The repository the branch is fetched from, as the installer's config.env names it: a URL or an scp-like path. */
    val repository: String,
    val branch: String,
    /** The full sha of the branch's latest commit the last check found; null before one. */
    val latestCommit: String?,
    /** The version a build of [latestCommit] installs as, `X.Y.Z-dev+<sha7>`, which Update asks for; null before a check. */
    val latestVersion: String?,
    /** When the branch was last checked; null before the first. */
    val checkedAt: Instant?,
    /** Why the last check failed, in the check's own words; null when it didn't. */
    val failure: String?,
    /** A warning of the last build; null when there is none. */
    val buildWarning: String?,
    /** The remote's branches it may switch to, main among them, as the last check listed them, sorted. */
    val branches: List<String> = emptyList(),
    /** The glob of the branches it may switch to besides main; `*` for any. */
    val allowedBranches: String = "*",
    /** Set while the instance is back on main because its branch was deleted on the remote; null otherwise. */
    val returnedToMain: ReturnedToMain? = null,
)

/** The branch a test instance was on until it was deleted on the remote, and when the instance went back to main. */
data class ReturnedToMain(
    val branch: String,
    val at: Instant,
)

/** A release published on GitHub. */
data class Release(
    val version: String,
    /** The release's page on GitHub, with its notes. */
    val url: String,
    /** The notes as plain text, cut to 20,000 characters; never HTML. */
    val notes: String,
    val publishedAt: Instant,
)

/** The release check's state. */
data class ReleaseCheck(
    /** Whether the server asks GitHub for releases; `UPDATE_CHECK=false` turns it off. */
    val enabled: Boolean,
    /** When the last good answer came; null before the first. */
    val lastCheckedAt: Instant?,
    /** When the last check failed, if it failed after the last good answer; else null. */
    val lastFailedAt: Instant?,
    /** Why the last check failed; null when it didn't. */
    val failure: ReleaseCheckFailure?,
)

/** Why the last release check failed: no network, a bad answer from GitHub, or GitHub's rate limit. */
enum class ReleaseCheckFailure { Network, BadAnswer, RateLimited }

/**
 * Whether Settings can install an update: [Available], or why not: [SwitchedOff] by
 * `sudo nothomealone update-from-ui off`, [ChecksOff] by `UPDATE_CHECK=false`, or [Unsupported] by this install.
 */
enum class UpdateAvailability { Available, SwitchedOff, ChecksOff, Unsupported }

/** An update run, as the helper service reports it. */
data class UpdateRun(
    val requestId: String,
    /** The version running when the run was asked for. */
    val fromVersion: String,
    /** The version the run installs. */
    val toVersion: String,
    val state: UpdateRunState,
    /** The step it is at, or the step it ended at; the server restarts while [UpdateRunStep.Restarting]. */
    val step: UpdateRunStep,
    /** Why it failed, was rolled back or was interrupted; null while running or once it succeeded. */
    val reason: UpdateRunReason?,
    val startedAt: Instant,
    /** Null while it runs. */
    val finishedAt: Instant?,
)

/**
 * [Running], rolling back included (its [UpdateRun.step] is then [UpdateRunStep.RollingBack]), or how it ended:
 * [Succeeded], [RolledBack] to the version before, [Failed] before anything changed, or [Interrupted], which
 * [UPDATE_RECOVER] finishes.
 */
enum class UpdateRunState { Running, Succeeded, RolledBack, Failed, Interrupted }

/**
 * A run's steps: the app downloads a release, or in git mode builds the branch's latest commit, the helper does the
 * rest; [RollingBack] is outside a successful run's.
 */
enum class UpdateRunStep { Downloading, Building, Checking, BackingUp, Installing, Restarting, RollingBack }

/** Why a run failed, was rolled back or was refused, as a code the screen words. */
enum class UpdateRunReason {
    SwitchedOff,
    Busy,
    Interrupted,
    BadRequest,
    DownloadMissing,
    BuildFailed,
    TooLarge,
    NoSpace,
    NoPinnedKeys,
    BadSignature,
    ChecksumMismatch,
    NotNewer,
    SameCommit,
    WrongArchitecture,
    UnsafeArchive,
    MigrationsMissing,
    RollbackUnsafe,
    BackupFailed,
    InstallFailed,
    StartFailed,
    Unhealthy,
    RollbackFailed,

    /** A reason a newer server gave that this app doesn't know; the screen words it generically. */
    Unknown,
}

/*
 * The answers as read off the wire. The generated client has a class of its own for each route's copy of the same
 * shapes, so they are read once here instead and mapped by one set of functions.
 */

/** `GET /updates` and `POST /updates/check`. */
@Serializable
internal data class UpdatesOverviewBody(
    val installMethod: InstallMethodBody,
    val running: RunningBody,
    val repository: String?,
    // A server from before git mode sends neither: it updates from releases.
    val source: SourceBody = SourceBody.Release,
    val git: GitBody? = null,
    val check: CheckBody,
    val latest: ReleaseBody?,
    val newer: Boolean,
    // A server from before `older` doesn't send it.
    val older: Boolean = false,
    val sameTrack: Boolean,
    val availability: AvailabilityBody,
    val run: UpdateRunBody?,
)

/** `GET /updates/run` and `POST /updates/install`. */
@Serializable
internal data class UpdatesBody(
    val availability: AvailabilityBody,
    val run: UpdateRunBody?,
)

@Serializable
internal enum class InstallMethodBody {
    @SerialName("script")
    Script,

    @SerialName("container")
    Container,
}

@Serializable
internal enum class SourceBody {
    @SerialName("release")
    Release,

    @SerialName("git")
    Git,
}

@Serializable
internal data class GitBody(
    val repository: String,
    val branch: String,
    val latestCommit: String?,
    val latestVersion: String?,
    val checkedAt: Instant?,
    val failure: String?,
    val buildWarning: String?,
    // A server from before switching branches sends none of these.
    val branches: List<String> = emptyList(),
    val allowedBranches: String = "*",
    val returnedToMain: ReturnedToMainBody? = null,
)

@Serializable
internal data class ReturnedToMainBody(
    val branch: String,
    val at: Instant,
)

@Serializable
internal data class RunningBody(
    val version: String,
    val architecture: ArchitectureBody,
    // Defaulted, so an older server's answer, without them, still reads.
    val commit: String? = null,
    val branch: String? = null,
)

@Serializable
internal enum class ArchitectureBody {
    @SerialName("x64")
    X64,

    @SerialName("arm64")
    Arm64,
}

@Serializable
internal data class CheckBody(
    val enabled: Boolean,
    val lastCheckedAt: Instant?,
    val lastFailedAt: Instant?,
    val failure: CheckFailureBody?,
)

@Serializable
internal enum class CheckFailureBody {
    @SerialName("network")
    Network,

    @SerialName("bad-answer")
    BadAnswer,

    @SerialName("rate-limited")
    RateLimited,
}

@Serializable
internal data class ReleaseBody(
    val version: String,
    val url: String,
    val notes: String,
    val publishedAt: Instant,
)

@Serializable
internal enum class AvailabilityBody {
    @SerialName("available")
    Available,

    @SerialName("switched-off")
    SwitchedOff,

    @SerialName("checks-off")
    ChecksOff,

    @SerialName("unsupported")
    Unsupported,
}

@Serializable
internal data class UpdateRunBody(
    val requestId: String,
    val fromVersion: String,
    val toVersion: String,
    val state: RunStateBody,
    val step: RunStepBody,
    val reason: RunReasonBody?,
    val startedAt: Instant,
    val finishedAt: Instant?,
)

@Serializable
internal enum class RunStateBody {
    @SerialName("running")
    Running,

    @SerialName("succeeded")
    Succeeded,

    @SerialName("rolled-back")
    RolledBack,

    @SerialName("failed")
    Failed,

    @SerialName("interrupted")
    Interrupted,
}

@Serializable
internal enum class RunStepBody {
    @SerialName("downloading")
    Downloading,

    @SerialName("building")
    Building,

    @SerialName("checking")
    Checking,

    @SerialName("backing-up")
    BackingUp,

    @SerialName("installing")
    Installing,

    @SerialName("restarting")
    Restarting,

    @SerialName("rolling-back")
    RollingBack,
}

@Serializable(with = RunReasonBodySerializer::class)
internal enum class RunReasonBody(
    val wire: String?,
) {
    SwitchedOff("switched-off"),
    Busy("busy"),
    Interrupted("interrupted"),
    BadRequest("bad-request"),
    DownloadMissing("download-missing"),
    BuildFailed("build-failed"),
    TooLarge("too-large"),
    NoSpace("no-space"),
    NoPinnedKeys("no-pinned-keys"),
    BadSignature("bad-signature"),
    ChecksumMismatch("checksum-mismatch"),
    NotNewer("not-newer"),
    SameCommit("same-commit"),
    WrongArchitecture("wrong-architecture"),
    UnsafeArchive("unsafe-archive"),
    MigrationsMissing("migrations-missing"),
    RollbackUnsafe("rollback-unsafe"),
    BackupFailed("backup-failed"),
    InstallFailed("install-failed"),
    StartFailed("start-failed"),
    Unhealthy("unhealthy"),
    RollbackFailed("rollback-failed"),

    /** Any reason this app doesn't know, such as one a newer server added. */
    Unknown(null),
}

/** Reads a reason by its wire name, and any name it doesn't know as [RunReasonBody.Unknown], so a new reason doesn't fail the run's parsing. */
internal object RunReasonBodySerializer : KSerializer<RunReasonBody> {
    override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("RunReason", PrimitiveKind.STRING)

    override fun deserialize(decoder: Decoder): RunReasonBody {
        val wire = decoder.decodeString()
        return RunReasonBody.entries.firstOrNull { it.wire == wire } ?: RunReasonBody.Unknown
    }

    override fun serialize(
        encoder: Encoder,
        value: RunReasonBody,
    ) = encoder.encodeString(value.wire ?: "unknown")
}

internal fun UpdatesOverviewBody.toOverview(): UpdatesOverview =
    UpdatesOverview(
        installMethod =
            when (installMethod) {
                InstallMethodBody.Script -> InstallMethod.Script
                InstallMethodBody.Container -> InstallMethod.Container
            },
        running =
            RunningRelease(
                version = running.version,
                architecture =
                    when (running.architecture) {
                        ArchitectureBody.X64 -> Architecture.X64
                        ArchitectureBody.Arm64 -> Architecture.Arm64
                    },
                commit = running.commit,
                branch = running.branch,
            ),
        repository = repository,
        source =
            when (source) {
                SourceBody.Release -> UpdateSource.Release
                SourceBody.Git -> UpdateSource.Git
            },
        git =
            git?.let {
                GitSource(
                    repository = it.repository,
                    branch = it.branch,
                    latestCommit = it.latestCommit,
                    latestVersion = it.latestVersion,
                    checkedAt = it.checkedAt,
                    failure = it.failure,
                    buildWarning = it.buildWarning,
                    branches = it.branches,
                    allowedBranches = it.allowedBranches,
                    returnedToMain = it.returnedToMain?.let { returned -> ReturnedToMain(returned.branch, returned.at) },
                )
            },
        check =
            ReleaseCheck(
                enabled = check.enabled,
                lastCheckedAt = check.lastCheckedAt,
                lastFailedAt = check.lastFailedAt,
                failure =
                    when (check.failure) {
                        null -> null
                        CheckFailureBody.Network -> ReleaseCheckFailure.Network
                        CheckFailureBody.BadAnswer -> ReleaseCheckFailure.BadAnswer
                        CheckFailureBody.RateLimited -> ReleaseCheckFailure.RateLimited
                    },
            ),
        latest = latest?.let { Release(it.version, it.url, it.notes, it.publishedAt) },
        newer = newer,
        older = older,
        sameTrack = sameTrack,
        availability = availability.toAvailability(),
        run = run?.toRun(),
    )

private fun AvailabilityBody.toAvailability(): UpdateAvailability =
    when (this) {
        AvailabilityBody.Available -> UpdateAvailability.Available
        AvailabilityBody.SwitchedOff -> UpdateAvailability.SwitchedOff
        AvailabilityBody.ChecksOff -> UpdateAvailability.ChecksOff
        AvailabilityBody.Unsupported -> UpdateAvailability.Unsupported
    }

internal fun UpdateRunBody.toRun(): UpdateRun =
    UpdateRun(
        requestId = requestId,
        fromVersion = fromVersion,
        toVersion = toVersion,
        state =
            when (state) {
                RunStateBody.Running -> UpdateRunState.Running
                RunStateBody.Succeeded -> UpdateRunState.Succeeded
                RunStateBody.RolledBack -> UpdateRunState.RolledBack
                RunStateBody.Failed -> UpdateRunState.Failed
                RunStateBody.Interrupted -> UpdateRunState.Interrupted
            },
        step =
            when (step) {
                RunStepBody.Downloading -> UpdateRunStep.Downloading
                RunStepBody.Building -> UpdateRunStep.Building
                RunStepBody.Checking -> UpdateRunStep.Checking
                RunStepBody.BackingUp -> UpdateRunStep.BackingUp
                RunStepBody.Installing -> UpdateRunStep.Installing
                RunStepBody.Restarting -> UpdateRunStep.Restarting
                RunStepBody.RollingBack -> UpdateRunStep.RollingBack
            },
        reason = reason?.let { UpdateRunReason.valueOf(it.name) },
        startedAt = startedAt,
        finishedAt = finishedAt,
    )
