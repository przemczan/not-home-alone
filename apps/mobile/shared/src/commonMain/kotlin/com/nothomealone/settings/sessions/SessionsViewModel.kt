package com.nothomealone.settings.sessions

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.auth.SessionEnded
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.NonCancellable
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
import kotlinx.coroutines.withContext

/**
 * The member's sessions (design 5.6), this phone first, then the others by last use. "End session" ends
 * another device's at once and its card leaves, coming back with a snackbar when that fails. "End all
 * sessions" asks first, then ends every one and signs this phone out, which opens sign-in (1.3).
 */
class SessionsViewModel(
    private val repository: SessionsRepository,
    private val sessionEnded: SessionEnded,
) : ViewModel() {
    /** The sessions ended, or being ended, here: their cards are gone before the list loads again. */
    private val ended = MutableStateFlow<Set<String>>(emptySet())
    private val endAll = MutableStateFlow(EndAllProgress())
    private val noticeChannel = Channel<SessionsNotice>(Channel.BUFFERED)

    /** What the screen tells the member once, as a snackbar. */
    val notices: Flow<SessionsNotice> = noticeChannel.receiveAsFlow()

    val uiState: StateFlow<SessionsUiState> =
        combine(repository.sessions, ended, endAll) { sessions, ended, endAll ->
            SessionsUiState(
                sessions = sessions.shown(ended),
                confirmingEndAll = endAll.confirming,
                endingAll = endAll.ending,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), SessionsUiState())

    /** Pull to refresh and "Try again". */
    suspend fun refresh() = repository.refresh()

    /** "End session" on another device's card; this phone's has none. */
    fun onEndSession(session: OwnSession) {
        if (session.current || session.id in ended.value) return
        ended.update { it + session.id }
        viewModelScope.launch {
            try {
                repository.endSession(session.id)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                // Ended elsewhere meanwhile, as by another device or a timeout: it is gone, as asked.
                if (exception is ApiProblemException && exception.problem.type == NOT_FOUND) {
                    repository.refresh()
                    return@launch
                }
                ended.update { it - session.id }
                noticeChannel.send(SessionsNotice.EndFailed(exception))
            }
        }
    }

    /** "End all sessions": the dialog asks first. */
    fun onEndAllSessions() {
        endAll.update { if (it.ending) it else it.copy(confirming = true) }
    }

    /** The dialog's Cancel, Back or a tap outside it. */
    fun onEndAllDismissed() {
        endAll.update { it.copy(confirming = false) }
    }

    /** The dialog's confirm: ends every session, then this phone's on the phone too. */
    fun onEndAllConfirmed() {
        if (endAll.value.ending) return
        endAll.value = EndAllProgress(ending = true)
        viewModelScope.launch {
            try {
                repository.endAllSessions()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                endAll.value = EndAllProgress()
                noticeChannel.send(SessionsNotice.EndFailed(exception))
                return@launch
            }
            // The server's session is gone already, so only the phone is cleared, without asking the server
            // again; the screen leaves as it is, which mustn't cut the clearing short.
            withContext(NonCancellable) { sessionEnded.sessionEnded() }
        }
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
        const val NOT_FOUND = "/problems/not-found"
    }
}

private data class EndAllProgress(
    val confirming: Boolean = false,
    val ending: Boolean = false,
)

/** This phone first, then the others by last use, without those ended here. */
private fun LoadState<List<OwnSession>>.shown(ended: Set<String>): LoadState<List<OwnSession>> {
    if (this !is LoadState.Content) return this
    val shown =
        data
            .filterNot { it.id in ended }
            .sortedWith(compareByDescending<OwnSession> { it.current }.thenByDescending { it.lastUsedAt })
    return copy(data = shown)
}

data class SessionsUiState(
    /** The sessions in the order the screen shows them. */
    val sessions: LoadState<List<OwnSession>> = LoadState.Loading,
    /** "Sign out everywhere?" is asked. */
    val confirmingEndAll: Boolean = false,
    /** Every session is being ended; the phone signs out once they are. */
    val endingAll: Boolean = false,
)

/** A snackbar on Sessions. */
sealed interface SessionsNotice {
    /** A session, or all of them, couldn't be ended: the server refused, or couldn't be reached. */
    data class EndFailed(
        val cause: Exception,
    ) : SessionsNotice
}
