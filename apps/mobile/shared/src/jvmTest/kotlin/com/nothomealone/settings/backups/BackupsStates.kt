package com.nothomealone.settings.backups

import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.settings.InstallMethod
import com.nothomealone.settings.PhoneClock
import io.ktor.http.Headers
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlin.time.Duration.Companion.days
import kotlin.time.Instant

/** The Nowaks' backups on 18 December 2026 in Warsaw. */
object BackupsStates {
    val timeZone = TimeZone.of("Europe/Warsaw")
    internal val clock = PhoneClock(timeZone, LocalDate(2026, 12, 18))
    val loadedAt = Instant.parse("2026-12-18T09:00:00Z")

    private const val GB = 1024L * 1024 * 1024
    private const val MB = 1024L * 1024
    private const val DAILY_KEPT = 7

    val daily =
        Snapshot(
            name = "daily-20261218T020000000Z",
            kind = SnapshotKind.Daily,
            takenAt = Instant.parse("2026-12-18T02:00:00Z"),
            path = "/var/lib/nothomealone/backups/daily-20261218T020000000Z",
            bytes = 412 * MB,
        )

    val beforeUpdate =
        Snapshot(
            name = "pre-update-20261102T201400000Z",
            kind = SnapshotKind.PreUpdate,
            takenAt = Instant.parse("2026-11-02T20:14:00Z"),
            path = "/var/lib/nothomealone/backups/pre-update-20261102T201400000Z",
            bytes = 398 * MB,
        )

    /** Every backup works, and copies to a USB disk. */
    val healthy =
        BackupStatus(
            installMethod = InstallMethod.Script,
            failing = null,
            lastSnapshot = LastSnapshot(daily.takenAt, SnapshotKind.Daily, BackupOutcome.Ok, reason = null, bytes = daily.bytes),
            nextRunAt = Instant.parse("2026-12-19T02:00:00Z"),
            snapshots = listOf(daily, beforeUpdate),
            target = BackupTarget(folder = "/mnt/usb-backup", freeBytes = 812 * GB),
            lastArchive = LastArchive(Instant.parse("2026-12-18T02:04:00Z"), BackupOutcome.Ok, reason = null),
            dataVolume = DataVolume(freeBytes = 120 * GB, reserveBytes = 5 * GB),
        )

    /** Last night's snapshot failed, no folder off the server is set, and the data volume is nearly full. */
    val failing =
        BackupStatus(
            installMethod = InstallMethod.Container,
            failing = BackupFailing(BackupFailedContext.SnapshotFailed, LocalDate(2026, 12, 18)),
            lastSnapshot =
                LastSnapshot(
                    at = Instant.parse("2026-12-18T02:00:00Z"),
                    kind = SnapshotKind.Daily,
                    outcome = BackupOutcome.Failed,
                    reason = "No space left on device",
                    bytes = null,
                ),
            nextRunAt = Instant.parse("2026-12-19T02:00:00Z"),
            snapshots = listOf(beforeUpdate),
            target = null,
            lastArchive = null,
            dataVolume = DataVolume(freeBytes = 3 * GB, reserveBytes = 5 * GB),
        )

    /** The disk with the folder was unplugged before last night's copy. */
    val diskGone =
        healthy.copy(
            failing = BackupFailing(BackupFailedContext.NotMounted, LocalDate(2026, 12, 18)),
            target = BackupTarget(folder = "/mnt/usb-backup", freeBytes = null),
            lastArchive = LastArchive(Instant.parse("2026-12-18T02:04:00Z"), BackupOutcome.Skipped, reason = "not-mounted"),
        )

    /** A server set up today, with nothing backed up yet and no folder. */
    val new = healthy.copy(lastSnapshot = null, snapshots = emptyList(), target = null, lastArchive = null)

    /** As many snapshots as the server ever keeps of each kind. */
    val many =
        healthy.copy(
            snapshots =
                List(DAILY_KEPT) { index ->
                    daily.copy(name = "daily-$index", takenAt = daily.takenAt - index.days, kind = SnapshotKind.entries[index % 2])
                } + beforeUpdate,
        )

    fun <T> content(data: T): LoadState<T> = LoadState.Content(data, loadedAt)

    fun loaded(
        status: BackupStatus = healthy,
        backingUp: Boolean = false,
        error: BackUpNowError? = null,
        offline: Boolean = false,
    ) = BackupsUiState(status = content(status), backingUp = backingUp, backUpNowError = error, offline = offline)

    fun problem(type: String) = ApiProblemException(ApiProblem(type = type, title = "Refused", status = 409), Headers.Empty)
}

/** [BackupsRepository] in memory: Back up now answers [backUpAnswer], or fails with [backUpFailure]. */
class FakeBackupsRepository(
    status: BackupStatus = BackupsStates.healthy,
) : BackupsRepository {
    val statusState = MutableStateFlow<LoadState<BackupStatus>>(BackupsStates.content(status))
    val calls = mutableListOf<String>()
    var backUpAnswer: BackupStatus = status
    var backUpFailure: Exception? = null

    /** Back up now waits for this, when set, as a snapshot takes a while. */
    var backUpGate: CompletableDeferred<Unit>? = null

    override val status: Flow<LoadState<BackupStatus>> = statusState

    override suspend fun refresh() {
        calls += "refresh"
    }

    override suspend fun backUpNow(): BackupStatus {
        calls += "back up now"
        backUpGate?.await()
        backUpFailure?.let { throw it }
        statusState.value = BackupsStates.content(backUpAnswer)
        return backUpAnswer
    }
}
