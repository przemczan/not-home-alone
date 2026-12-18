package com.nothomealone.settings.backups

import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.QueryCache
import com.nothomealone.settings.SettingsQueries
import io.ktor.util.reflect.typeInfo
import kotlinx.coroutines.flow.Flow

/** Settings › Backups' data (designs 15.1 and 15.5): whether backups work, and Back up now. Admins only. */
interface BackupsRepository {
    val status: Flow<LoadState<BackupStatus>>

    /** Pull to refresh, "Try again" and coming back to the screen. */
    suspend fun refresh()

    /**
     * Takes a snapshot now and answers the new status, which the screen then shows. Fails with an
     * [ApiProblemException] of [BackupProblems.BUSY] or [BackupProblems.FAILED], as the web's alerts say.
     */
    suspend fun backUpNow(): BackupStatus
}

/** The problems Back up now answers (packages/contracts/src/problem.ts). */
object BackupProblems {
    /** A backup or an update is running. */
    const val BUSY = "/problems/backup-busy"

    /** The snapshot failed; the server's log says why. */
    const val FAILED = "/problems/backup-failed"
}

/** [BackupsRepository] on the server's API, through the QueryCache under [SettingsQueries.BACKUPS]. */
class ApiBackupsRepository(
    private val queryCache: QueryCache,
    private val signedInApi: SignedInApi,
) : BackupsRepository {
    // Made once, so a screen collecting it again on recomposition doesn't load again after an error.
    override val status: Flow<LoadState<BackupStatus>> =
        queryCache.observe(SettingsQueries.BACKUPS) {
            signedInApi
                .api()
                .getBackups()
                .typedBody<BackupStatusBody>(typeInfo<BackupStatusBody>())
                .toBackupStatus()
        }

    override suspend fun refresh() = queryCache.refresh(SettingsQueries.BACKUPS)

    override suspend fun backUpNow(): BackupStatus {
        val status =
            signedInApi
                .api()
                .takeBackup()
                .typedBody<BackupStatusBody>(typeInfo<BackupStatusBody>())
                .toBackupStatus()
        queryCache.put(SettingsQueries.BACKUPS, status)
        return status
    }
}
