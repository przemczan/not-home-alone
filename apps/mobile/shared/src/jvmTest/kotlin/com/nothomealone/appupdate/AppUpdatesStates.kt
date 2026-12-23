package com.nothomealone.appupdate

import com.nothomealone.data.cache.LoadState
import kotlin.time.Instant

/** App updates on a phone at 0.3.0: two newer versions on GitHub, this one, and an older one. */
internal object AppUpdatesStates {
    val loadedAt: Instant = Instant.parse("2027-04-02T09:00:00Z")
    private val installed = AppVersion(0, 3, 0)

    val versions: List<UpdateVersion> =
        listOf(
            appRelease("0.4.1", Instant.parse("2027-04-01T10:00:00Z")),
            appRelease("0.4.0", Instant.parse("2027-03-18T10:00:00Z")),
            appRelease("0.3.0", Instant.parse("2027-03-03T10:00:00Z")),
            appRelease("0.2.0", Instant.parse("2027-02-10T10:00:00Z")),
        ).map { it.toUpdateVersion(installed) }

    /** The list, with the newest chosen. */
    val list =
        AppUpdatesUiState(
            installedVersion = "0.3.0",
            versions = LoadState.Content(versions, loadedAt),
            chosen = AppVersion(0, 4, 1),
        )

    val downloading =
        list.copy(step = InstallStep.Downloading(DownloadProgress(received = 31L * MEGABYTE, total = 48L * MEGABYTE)))

    /** This app is the newest: nothing to choose. */
    val upToDate =
        AppUpdatesUiState(
            installedVersion = "0.4.1",
            versions = LoadState.Content(versions.take(1).map { it.copy(installed = true, choosable = false) }, loadedAt),
            chosen = null,
        )

    private const val MEGABYTE = 1024 * 1024
}
