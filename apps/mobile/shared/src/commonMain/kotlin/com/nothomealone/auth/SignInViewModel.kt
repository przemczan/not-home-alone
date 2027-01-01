package com.nothomealone.auth

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.version.VersionGate
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.mapLatest
import kotlinx.coroutines.flow.onStart
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json

/** Where the sign-in on a confirmed server stands. */
enum class SignInStep {
    /**
     * The server and the ways to sign in, a passkey and Google when offered; also while the browser, the passkey prompt or the account picker is open.
     */
    Ready,

    /** The code came back, or a passkey or an account was picked, and is being swapped. */
    Finishing,

    /** The same words whatever went wrong. */
    Failed,
}

/** What the app does by itself while [SignInStep.Finishing], in this order. */
enum class SignInWork {
    /** The server checks the passkey or the account picked in the app; after the browser this is done already. */
    SigningIn,

    /** The code from the browser is being swapped for this phone's token. */
    LinkingPhone,

    /** The phone has its token and the session is loading. */
    GettingSession,
}

/** A line the sign-in screen shows after "Sign in with a passkey" or "Continue with Google" didn't sign in. */
enum class SignInNotice {
    /** Passkeys can't work in the app with this server or phone; the browser sign-in opens instead. */
    PasskeyInBrowser,

    /** The account needs a second factor; the browser sign-in opens for it. */
    SecondFactorRequired,

    /** The phone has no Google account to pick. */
    NoGoogleAccount,
}

data class SignInUiState(
    val server: ServerAddress,
    /** The server's release from `/api/meta`, null until a check answered. */
    val release: String?,
    val step: SignInStep,
    /** What is under way while [step] is [SignInStep.Finishing]. */
    val work: SignInWork = SignInWork.SigningIn,
    /** Whether the sign-in screen offers "Sign in with a passkey": the server trusts the app with its passkeys. */
    val passkeySignIn: Boolean = false,
    /** Whether the sign-in screen offers "Continue with Google": this build can, and the server allows it. */
    val googleAccountSignIn: Boolean = false,
    val notice: SignInNotice? = null,
    /**
     * The passkey couldn't be used in the app: a question in the dock tells the member sign-in goes on in the browser,
     * which opens once they continue ([SignInViewModel.onContinueInBrowser]).
     */
    val passkeyHandOff: Boolean = false,
    /** Whether someone has signed in on this phone before, whom the screen welcomes back. */
    val hasSignedIn: Boolean = false,
)

/**
 * Sign-in: opens the server's `/app-sign-in` in the browser with a new PKCE pair, reads the
 * code the app link brings back, and swaps it (accounts-and-access 0016, architecture 0007). "Sign in with a
 * passkey" signs in with Credential Manager instead when the server trusts the app (mobile-app 0025), and on
 * the Play build "Continue with Google" with the phone's Google account, when the server offers it.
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
    private val work = MutableStateFlow(SignInWork.SigningIn)
    private val notice = MutableStateFlow<SignInNotice?>(null)
    private val passkeyHandOff = MutableStateFlow(false)
    private var finishing: Job? = null

    /** Whether the server to sign in to offers "Continue with Google", asked once per server; no until it answers. */
    @OptIn(ExperimentalCoroutinesApi::class)
    private val googleAccountSignIn: Flow<Boolean> =
        authRepository.session
            .map { (it as? SessionState.SignedOut)?.server }
            .distinctUntilChanged()
            .mapLatest { server -> server != null && authRepository.offersGoogleAccountSignIn(server) }
            .onStart { emit(false) }

    /** Null once the session has no server to sign in to, as the app then shows the address screen instead. */
    val uiState: StateFlow<SignInUiState?> =
        combine(
            combine(authRepository.session, authRepository.hasSignedIn, ::Pair),
            versionGate.meta,
            combine(step, work, ::Pair),
            combine(authRepository.offersPasskeySignIn, googleAccountSignIn, ::Pair),
            combine(notice, passkeyHandOff, ::Pair),
        ) { (session, hasSignedIn), meta, (step, work), (passkey, google), (notice, handOff) ->
            (session as? SessionState.SignedOut)?.let {
                SignInUiState(it.server, meta?.release, step, work, passkey, google, notice, handOff, hasSignedIn)
            }
        }.stateIn(viewModelScope, SharingStarted.Eagerly, null)

    init {
        viewModelScope.launch { appLinkInbox.links.collect(::onAppLink) }
    }

    /** "Continue in your browser" and "Try again": a new PKCE pair and `state` each time. */
    fun onSignIn() {
        val server = signedOutServer() ?: return
        notice.value = null
        passkeyHandOff.value = false
        val started = appSignIn.start(server)
        pending = started.pending
        step.value = SignInStep.Ready
        if (!browserLauncher.openSignIn(started.browserUrl)) step.value = SignInStep.Failed
    }

    /**
     * "Continue with Google": the account picker, then signing in while the token is swapped. Closing the
     * picker returns to the sign-in screen as it was; an account that needs a second factor goes on in the browser.
     */
    fun onSignInWithGoogle() {
        val server = signedOutServer() ?: return
        if (finishing?.isActive == true) return
        notice.value = null
        pending = null
        step.value = SignInStep.Ready
        finishing =
            viewModelScope.launch {
                val result =
                    authRepository.signInWithGoogleAccount(
                        server,
                        onAccountChosen = { finish(SignInWork.SigningIn) },
                        onLinked = ::onLinked,
                    )
                when (result) {
                    GoogleAccountSignInResult.SignedIn -> {}

                    GoogleAccountSignInResult.Cancelled -> {
                        step.value = SignInStep.Ready
                    }

                    GoogleAccountSignInResult.NoAccount -> {
                        step.value = SignInStep.Ready
                        notice.value = SignInNotice.NoGoogleAccount
                    }

                    GoogleAccountSignInResult.SecondFactorRequired -> {
                        onSignIn()
                        notice.value = SignInNotice.SecondFactorRequired
                    }

                    GoogleAccountSignInResult.Failed -> {
                        step.value = SignInStep.Failed
                    }
                }
            }
    }

    /**
     * "Sign in with a passkey": the system's passkey prompt, then signing in while the token is swapped.
     * Closing the prompt returns to the sign-in screen as it was; when passkeys can't work in the app, a question says so and
     * the browser sign-in opens from it ([onContinueInBrowser]), so the member is never stuck nor left
     * wondering why the browser opened.
     */
    fun onSignInWithPasskey() {
        val server = signedOutServer() ?: return
        if (finishing?.isActive == true) return
        notice.value = null
        pending = null
        step.value = SignInStep.Ready
        finishing =
            viewModelScope.launch {
                val result =
                    authRepository.signInWithPasskey(
                        server,
                        onPasskeyChosen = { finish(SignInWork.SigningIn) },
                        onLinked = ::onLinked,
                    )
                when (result) {
                    PasskeySignInResult.SignedIn -> {}

                    PasskeySignInResult.Cancelled -> {
                        step.value = SignInStep.Ready
                    }

                    PasskeySignInResult.HandOff -> {
                        step.value = SignInStep.Ready
                        passkeyHandOff.value = true
                    }

                    PasskeySignInResult.Failed -> {
                        step.value = SignInStep.Failed
                    }
                }
            }
    }

    /** The button of the question saying the passkey couldn't be used in the app: the browser sign-in opens. */
    fun onContinueInBrowser() {
        if (!passkeyHandOff.value) return
        onSignIn()
        notice.value = SignInNotice.PasskeyInBrowser
    }

    /** The cross or Back on that question: the sign-in screen as it was, as when the member closes the passkey prompt. */
    fun onCancelHandOff() {
        passkeyHandOff.value = false
    }

    /** The dock's cross and system back while signing in: stops the swap and returns to the sign-in screen. */
    fun onCancelFinishing() {
        finishing?.cancel()
        finishing = null
        pending = null
        step.value = SignInStep.Ready
    }

    /** The server's row, "Change the server", and system back on the sign-in screens: back to the address screen. */
    fun onChangeServer() {
        finishing?.cancel()
        finishing = null
        pending = null
        notice.value = null
        passkeyHandOff.value = false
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
        notice.value = null
        val server = signedOutServer()
        val returned = appSignIn.readReturn(uri, sentFor)
        if (returned !is SignInReturn.Code || server == null || server.host != sentFor.serverHost) {
            step.value = SignInStep.Failed
            return
        }
        finish(SignInWork.LinkingPhone)
        finishing =
            viewModelScope.launch {
                val signedIn = authRepository.completeSignIn(server, returned.code, sentFor.codeVerifier, onLinked = ::onLinked)
                if (!signedIn) step.value = SignInStep.Failed
            }
    }

    private fun finish(first: SignInWork) {
        work.value = first
        step.value = SignInStep.Finishing
    }

    private fun onLinked() {
        work.value = SignInWork.GettingSession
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
