package com.nothomealone.settings.sessions

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.SessionEnded
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.shell.signout.SignOutPrompt
import com.nothomealone.shell.signout.SignOutQuestion
import com.nothomealone.states.OfflineState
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
 * The devices the member is signed in on, this phone first, then the others by last use. "Sign it out" ends another
 * device's session at once and its row leaves, coming back with a snackbar when that fails. "Sign out everywhere"
 * asks first, then ends every session and signs this phone out, which opens sign-in; so does signing out this phone.
 */
class SessionsViewModel(
    private val repository: SessionsRepository,
    private val sessionEnded: SessionEnded,
    authRepository: AuthRepository,
    offlineState: OfflineState,
) : ViewModel() {
    /** The sessions ended, or being ended, here: their rows are gone before the list loads again. */
    private val ended = MutableStateFlow<Set<String>>(emptySet())
    private val endAll = MutableStateFlow(EndAllProgress())
    private val signOutPrompt = SignOutPrompt(authRepository, viewModelScope)
    private val noticeChannel = Channel<SessionsNotice>(Channel.BUFFERED)

    /** What the screen tells the member once, as a snackbar. */
    val notices: Flow<SessionsNotice> = noticeChannel.receiveAsFlow()

    val uiState: StateFlow<SessionsUiState> =
        combine(
            repository.sessions,
            ended,
            endAll,
            signOutPrompt.question,
            offlineState.offline,
        ) { sessions, ended, endAll, signOut, offline ->
            SessionsUiState(
                sessions = sessions.shown(ended),
                confirmingEndAll = endAll.confirming,
                endingAll = endAll.ending,
                signOut = signOut,
                offline = offline != null,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), SessionsUiState())

    /** Pull to refresh and "Try again". */
    suspend fun refresh() = repository.refresh()

    /** "Sign it out" on another device; this phone's asks first, with [onSignOut]. */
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
                return@launch
            }
            noticeChannel.send(SessionsNotice.Ended(session))
        }
    }

    /** A tap on this phone: asks before it signs out. */
    fun onSignOut() = signOutPrompt.ask()

    fun onConfirmSignOut() = signOutPrompt.confirm()

    fun onCancelSignOut() = signOutPrompt.cancel()

    /** "Sign out everywhere": asks first. */
    fun onEndAllSessions() {
        endAll.update { if (it.ending) it else it.copy(confirming = true) }
    }

    /** The question's cross, Back or a tap outside it. */
    fun onEndAllDismissed() {
        endAll.update { it.copy(confirming = false) }
    }

    /** The question's red button: ends every session, then this phone's on the phone too. */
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
    /** "Sign out on this phone?", null while it isn't asked. */
    val signOut: SignOutQuestion? = null,
    val offline: Boolean = false,
)

/** A snackbar on Signed-in devices. */
sealed interface SessionsNotice {
    /** Another device is signed out. */
    data class Ended(
        val session: OwnSession,
    ) : SessionsNotice

    /** A session, or all of them, couldn't be ended: the server refused, or couldn't be reached. */
    data class EndFailed(
        val cause: Exception,
    ) : SessionsNotice
}
