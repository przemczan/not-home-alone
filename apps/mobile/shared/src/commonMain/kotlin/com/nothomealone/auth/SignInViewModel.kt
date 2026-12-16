package com.nothomealone.auth

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.version.VersionGate
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json

/** Where the sign-in on a confirmed server stands. */
enum class SignInStep {
    /** Design 1.3: the server's card and "Sign in in your browser"; also while the browser is open. */
    Ready,

    /** Design 1.5: the code came back and is being swapped. */
    Finishing,

    /** Design 1.6: the same words whatever went wrong. */
    Failed,
}

data class SignInUiState(
    val server: ServerAddress,
    /** The server's release from `/api/meta`, null until a check answered. */
    val release: String?,
    val step: SignInStep,
)

/**
 * Design 1.3 to 1.6: opens the server's `/app-sign-in` in the browser with a new PKCE pair, reads the
 * code the app link brings back, and swaps it (accounts-and-access 0016, architecture 0007).
 */
class SignInViewModel(
    private val savedState: SavedStateHandle,
    private val authRepository: AuthRepository,
    private val appSignIn: AppSignIn,
    private val browserLauncher: BrowserLauncher,
    private val appLinkInbox: AppLinkInbox,
    private val versionGate: VersionGate,
) : ViewModel() {
    private val step = MutableStateFlow(SignInStep.Ready)
    private var finishing: Job? = null

    /** Null once the session has no server to sign in to, as the app then shows design 1.1 instead. */
    val uiState: StateFlow<SignInUiState?> =
        combine(authRepository.session, versionGate.meta, step) { session, meta, step ->
            (session as? SessionState.SignedOut)?.let { SignInUiState(it.server, meta?.release, step) }
        }.stateIn(viewModelScope, SharingStarted.Eagerly, null)

    init {
        viewModelScope.launch { appLinkInbox.links.collect(::onAppLink) }
    }

    /** "Sign in in your browser" and "Try again": a new PKCE pair and `state` each time. */
    fun onSignIn() {
        val server = signedOutServer() ?: return
        val started = appSignIn.start(server)
        pending = started.pending
        step.value = SignInStep.Ready
        if (!browserLauncher.openInTab(started.browserUrl)) step.value = SignInStep.Failed
    }

    /** System back on design 1.5: stops the swap and returns to 1.3. */
    fun onCancelFinishing() {
        finishing?.cancel()
        finishing = null
        pending = null
        step.value = SignInStep.Ready
    }

    /** "Change", "Change server", and system back on 1.3 and 1.6: back to design 1.1. */
    fun onChangeServer() {
        pending = null
        step.value = SignInStep.Ready
        viewModelScope.launch {
            authRepository.changeServer()
            // The release and any prompt were this server's; the next one is checked afresh.
            versionGate.forget()
        }
    }

    private fun onAppLink(uri: String) {
        if (!appSignIn.isReturn(uri)) return
        appLinkInbox.markHandled()
        val sentFor = pending ?: return
        pending = null
        val server = signedOutServer()
        val returned = appSignIn.readReturn(uri, sentFor)
        if (returned !is SignInReturn.Code || server == null || server.host != sentFor.serverHost) {
            step.value = SignInStep.Failed
            return
        }
        step.value = SignInStep.Finishing
        finishing =
            viewModelScope.launch {
                val signedIn = authRepository.completeSignIn(server, returned.code, sentFor.codeVerifier)
                if (!signedIn) step.value = SignInStep.Failed
            }
    }

    // Read from the session itself: a link replayed at start can come before uiState's first value.
    private fun signedOutServer(): ServerAddress? = (authRepository.session.value as? SessionState.SignedOut)?.server

    /** The sign-in the browser is open for, kept in the saved state so it outlives the process. */
    private var pending: PendingSignIn?
        get() = savedState.get<String>(PENDING_KEY)?.let { json.decodeFromString(PendingSignIn.serializer(), it) }
        set(value) {
            if (value == null) {
                savedState.remove<String>(PENDING_KEY)
            } else {
                savedState[PENDING_KEY] = json.encodeToString(PendingSignIn.serializer(), value)
            }
        }

    private companion object {
        const val PENDING_KEY = "pending_sign_in"
        val json = Json
    }
}
