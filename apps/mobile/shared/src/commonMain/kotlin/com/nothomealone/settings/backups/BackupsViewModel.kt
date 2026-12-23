package com.nothomealone.settings.backups

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.states.OfflineState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * Settings › Backups: whether backups work, as the server says, and Back up now. Once a snapshot is taken the new status
 * shows and a snackbar says so. If it can't be taken, the screen says why until the next try, as the web's page does.
 */
class BackupsViewModel(
    private val repository: BackupsRepository,
    offlineState: OfflineState,
) : ViewModel() {
    private val local = MutableStateFlow(LocalState())
    private val noticeChannel = Channel<BackupsNotice>(Channel.BUFFERED)

    /** What the screen tells the admin once, as a snackbar. */
    val notices: Flow<BackupsNotice> = noticeChannel.receiveAsFlow()

    val uiState: StateFlow<BackupsUiState> =
        combine(repository.status, local, offlineState.offline) { status, local, offline ->
            BackupsUiState(
                status = status,
                backingUp = local.backingUp,
                backUpNowError = local.backUpNowError,
                offline = offline != null,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), BackupsUiState())

    /** Pull to refresh, "Try again" and coming back to the screen. */
    suspend fun refresh() = repository.refresh()

    /** "Back up now": takes a snapshot, unless one is being taken already. */
    fun backUpNow() {
        if (local.value.backingUp) return
        local.update { it.copy(backingUp = true, backUpNowError = null) }
        viewModelScope.launch {
            try {
                // The repository puts the new status in the cache, which the screen then shows.
                repository.backUpNow()
                noticeChannel.send(BackupsNotice.SnapshotTaken)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                local.update { it.copy(backUpNowError = exception.toBackUpNowError()) }
            } finally {
                local.update { it.copy(backingUp = false) }
            }
        }
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

private data class LocalState(
    val backingUp: Boolean = false,
    val backUpNowError: BackUpNowError? = null,
)

private fun Exception.toBackUpNowError(): BackUpNowError =
    when ((this as? ApiProblemException)?.problem?.type) {
        BackupProblems.BUSY -> BackUpNowError.Busy
        BackupProblems.FAILED -> BackUpNowError.Failed
        else -> BackUpNowError.Other(this)
    }

data class BackupsUiState(
    val status: LoadState<BackupStatus> = LoadState.Loading,
    /** "Back up now" is taking a snapshot. */
    val backingUp: Boolean = false,
    /** Why the last "Back up now" failed, shown until the next try. */
    val backUpNowError: BackUpNowError? = null,
    val offline: Boolean = false,
)

/** Why "Back up now" failed. */
sealed interface BackUpNowError {
    /** "A backup is already running. Try again once it is done." */
    data object Busy : BackUpNowError

    /** "The snapshot failed. The server's log says why." */
    data object Failed : BackUpNowError

    /** The server refused otherwise, or couldn't be reached. */
    data class Other(
        val cause: Exception,
    ) : BackUpNowError
}

/** A snackbar on Settings › Backups. */
sealed interface BackupsNotice {
    /** "Snapshot taken." */
    data object SnapshotTaken : BackupsNotice
}
