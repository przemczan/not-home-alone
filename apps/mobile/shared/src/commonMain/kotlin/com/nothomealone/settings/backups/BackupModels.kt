package com.nothomealone.settings.backups

import com.nothomealone.api.models.GetBackups200ResponseFailing
import com.nothomealone.api.models.GetBackups200ResponseLastArchive
import com.nothomealone.settings.InstallMethod
import kotlinx.datetime.LocalDate
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlin.time.Instant

/** Settings › Backups, as `GET /backups` and `POST /backups` answer it. */
data class BackupStatus(
    val installMethod: InstallMethod,
    /** The daily backup failing, which leads the page; null while it works. */
    val failing: BackupFailing?,
    val lastSnapshot: LastSnapshot?,
    /** When the daily backup runs next; null when it isn't scheduled. */
    val nextRunAt: Instant?,
    /** The snapshots kept on the server, newest first. */
    val snapshots: List<Snapshot>,
    /** The folder off the server; null until `backup-target` sets one. */
    val target: BackupTarget?,
    val lastArchive: LastArchive?,
    val dataVolume: DataVolume,
)

/** The daily backup of [day], the family's day, failed for [context]. */
data class BackupFailing(
    val context: BackupFailedContext,
    val day: LocalDate,
) {
    /** The backup was made; only its copy off the server failed. */
    val onlyCopy: Boolean get() = context != BackupFailedContext.SnapshotFailed
}

/** Why the daily backup failed, as the `backup-failed` notification says it. */
enum class BackupFailedContext { TargetMissing, NotMounted, NotWritable, OutOfSpace, SnapshotFailed }

/** Why a snapshot was taken. */
enum class SnapshotKind { Daily, Manual, PreUpdate, PreRestore }

/** How a snapshot or a copy off the server went; only a copy is ever [Skipped]. */
enum class BackupOutcome { Ok, Failed, Skipped }

data class LastSnapshot(
    val at: Instant,
    val kind: SnapshotKind,
    val outcome: BackupOutcome,
    /** Why it failed, in English; null when it was taken. */
    val reason: String?,
    /** Null when it failed. */
    val bytes: Long?,
)

data class Snapshot(
    val name: String,
    val kind: SnapshotKind,
    val takenAt: Instant,
    /** The snapshot's folder on the server, which the restore command takes. */
    val path: String,
    val bytes: Long,
)

data class BackupTarget(
    val folder: String,
    /** Null when it can't be read. */
    val freeBytes: Long?,
)

data class LastArchive(
    val at: Instant,
    val outcome: BackupOutcome,
    /** A [BackupFailedContext]'s value such as `not-mounted`, or another reason in English; null when it worked. */
    val reason: String?,
)

data class DataVolume(
    /** Null when it can't be read. */
    val freeBytes: Long?,
    /** The free space uploads must leave. */
    val reserveBytes: Long,
) {
    val belowReserve: Boolean get() = freeBytes != null && freeBytes < reserveBytes
}

/*
 * The answer as read off the wire. GET and POST /backups answer the same status, but the generated client has a
 * class of its own for each route's copy, so both are read here into one shape and mapped once; the parts the
 * generated client has one class for are its own.
 */

@Serializable
internal data class BackupStatusBody(
    val installMethod: InstallMethodBody,
    val failing: GetBackups200ResponseFailing?,
    val lastSnapshot: LastSnapshotBody?,
    val nextRunAt: Instant?,
    val snapshots: List<SnapshotBody>,
    val target: TargetBody?,
    val lastArchive: GetBackups200ResponseLastArchive?,
    val dataVolume: DataVolumeBody,
)

@Serializable
internal enum class InstallMethodBody {
    @SerialName("script")
    Script,

    @SerialName("container")
    Container,
}

@Serializable
internal enum class SnapshotKindBody {
    @SerialName("daily")
    Daily,

    @SerialName("manual")
    Manual,

    @SerialName("pre-update")
    PreUpdate,

    @SerialName("pre-restore")
    PreRestore,
}

@Serializable
internal enum class SnapshotOutcomeBody {
    @SerialName("ok")
    Ok,

    @SerialName("failed")
    Failed,
}

@Serializable
internal data class LastSnapshotBody(
    val at: Instant,
    val kind: SnapshotKindBody,
    val outcome: SnapshotOutcomeBody,
    val reason: String?,
    val bytes: Long?,
)

@Serializable
internal data class SnapshotBody(
    val name: String,
    val kind: SnapshotKindBody,
    val takenAt: Instant,
    val path: String,
    val bytes: Long,
)

@Serializable
internal data class TargetBody(
    val folder: String,
    val freeBytes: Long?,
)

@Serializable
internal data class DataVolumeBody(
    val freeBytes: Long?,
    val reserveBytes: Long,
)

internal fun BackupStatusBody.toBackupStatus(): BackupStatus =
    BackupStatus(
        installMethod =
            when (installMethod) {
                InstallMethodBody.Script -> InstallMethod.Script
                InstallMethodBody.Container -> InstallMethod.Container
            },
        failing = failing?.let { BackupFailing(it.context.toContext(), LocalDate.parse(it.day)) },
        lastSnapshot =
            lastSnapshot?.let {
                val outcome = if (it.outcome == SnapshotOutcomeBody.Ok) BackupOutcome.Ok else BackupOutcome.Failed
                LastSnapshot(it.at, it.kind.toKind(), outcome, it.reason, it.bytes)
            },
        nextRunAt = nextRunAt,
        snapshots = snapshots.map { Snapshot(it.name, it.kind.toKind(), it.takenAt, it.path, it.bytes) },
        target = target?.let { BackupTarget(it.folder, it.freeBytes) },
        lastArchive = lastArchive?.let { LastArchive(it.at, it.outcome.toOutcome(), it.reason) },
        dataVolume = DataVolume(dataVolume.freeBytes, dataVolume.reserveBytes),
    )

private fun GetBackups200ResponseFailing.Context.toContext(): BackupFailedContext =
    when (this) {
        GetBackups200ResponseFailing.Context.targetMinusMissing -> BackupFailedContext.TargetMissing
        GetBackups200ResponseFailing.Context.notMinusMounted -> BackupFailedContext.NotMounted
        GetBackups200ResponseFailing.Context.notMinusWritable -> BackupFailedContext.NotWritable
        GetBackups200ResponseFailing.Context.outMinusOfMinusSpace -> BackupFailedContext.OutOfSpace
        GetBackups200ResponseFailing.Context.snapshotMinusFailed -> BackupFailedContext.SnapshotFailed
    }

private fun SnapshotKindBody.toKind(): SnapshotKind =
    when (this) {
        SnapshotKindBody.Daily -> SnapshotKind.Daily
        SnapshotKindBody.Manual -> SnapshotKind.Manual
        SnapshotKindBody.PreUpdate -> SnapshotKind.PreUpdate
        SnapshotKindBody.PreRestore -> SnapshotKind.PreRestore
    }

private fun GetBackups200ResponseLastArchive.Outcome.toOutcome(): BackupOutcome =
    when (this) {
        GetBackups200ResponseLastArchive.Outcome.ok -> BackupOutcome.Ok
        GetBackups200ResponseLastArchive.Outcome.failed -> BackupOutcome.Failed
        GetBackups200ResponseLastArchive.Outcome.skipped -> BackupOutcome.Skipped
    }

/** The [BackupFailedContext] an archive's [LastArchive.reason] names, or null for a reason in English. */
fun archiveReasonContext(reason: String): BackupFailedContext? =
    when (reason) {
        "target-missing" -> BackupFailedContext.TargetMissing
        "not-mounted" -> BackupFailedContext.NotMounted
        "not-writable" -> BackupFailedContext.NotWritable
        "out-of-space" -> BackupFailedContext.OutOfSpace
        else -> null
    }
