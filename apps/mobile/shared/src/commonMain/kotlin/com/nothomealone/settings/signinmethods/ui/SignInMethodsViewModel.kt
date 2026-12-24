package com.nothomealone.settings.signinmethods.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.passkeys.NativePasskeyResult
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.settings.signinmethods.data.PasskeyItem
import com.nothomealone.settings.signinmethods.data.SECOND_FACTOR_NAME_MAX_LENGTH
import com.nothomealone.settings.signinmethods.data.SecondFactorFailure
import com.nothomealone.settings.signinmethods.data.SignInMethods
import com.nothomealone.settings.signinmethods.data.SignInMethodsRefusal
import com.nothomealone.settings.signinmethods.data.SignInMethodsRepository
import com.nothomealone.settings.signinmethods.data.TOTP_CODE_LENGTH
import com.nothomealone.settings.signinmethods.data.TotpEnrolment
import com.nothomealone.settings.signinmethods.data.passwordLengthRejection
import com.nothomealone.settings.signinmethods.data.providersToLink
import com.nothomealone.settings.signinmethods.data.toSignInMethodsRefusal
import com.nothomealone.shell.confirm.ConfirmedAct
import com.nothomealone.shell.confirm.RecentSignInResult
import com.nothomealone.shell.confirm.RecentSignInRunner
import com.nothomealone.states.OfflineState
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlin.time.Clock

/** The web pages Sign-in methods hands off to (the design's hand-off list): the only writes that leave the app. */
object SignInMethodsWebPaths {
    /**
     * Account › Sign-in methods, where a provider is linked, and a passkey added when the app can't make it;
     * also Confirm it's you's "Continue on the web".
     */
    const val SIGN_IN_METHODS = "/account/sign-in-methods"

    /** Settings › Sign-in, an admin's page, where a provider is set up. */
    const val SETTINGS_SIGN_IN = "/settings/sign-in"
}

/**
 * Settings › Sign-in methods: the member's password, passkeys, linked accounts, authenticator apps and recovery
 * codes, and the banner while an admin still needs a second step.
 * Every change runs through [recentSignIn], which asks the member to confirm it's them when their last
 * sign-in is too old; once made, the session is read again, so the banner goes by itself.
 * A passkey is made with the phone's passkey prompt where the server trusts the app's passkeys, and on the
 * web otherwise, as a provider is linked; the page reloads when the member is back from a hand-off.
 */
class SignInMethodsViewModel(
    private val repository: SignInMethodsRepository,
    private val authRepository: AuthRepository,
    private val recentSignIn: RecentSignInRunner,
    private val browserLauncher: BrowserLauncher,
    private val clock: Clock,
    offlineState: OfflineState,
) : ViewModel() {
    private val overlay = MutableStateFlow<SignInMethodsOverlay?>(null)

    /** What the open panel opened over, the topmost last: closing it goes back there. */
    private val behind = mutableListOf<SignInMethodsOverlay>()
    private val starting = MutableStateFlow(Starting())
    private val noticeChannel = Channel<SignInMethodsNotice>(Channel.BUFFERED)

    /** Ends the open setup at its expiry. */
    private var expiry: Job? = null

    /** A Custom Tab opened for a change made on the web: the page reloads once the member is back. */
    private var handedOff = false

    /** What the screen tells the member once, as a snackbar. */
    val notices: Flow<SignInMethodsNotice> = noticeChannel.receiveAsFlow()

    val uiState: StateFlow<SignInMethodsUiState> =
        combine(
            repository.methods,
            repository.providers,
            authRepository.session,
            overlay,
            combine(starting, repository.passkeysInApp, offlineState.offline, ::Triple),
        ) {
            methods,
            providers,
            session,
            overlay,
            (starting, passkeysInApp, offline),
            ->
            val member = (session as? SessionState.SignedIn)?.member
            val loaded = (methods as? LoadState.Content)?.data
            val enabled = (providers as? LoadState.Content)?.data
            val toLink = if (loaded != null && enabled != null) loaded.providersToLink(enabled) else emptyList()
            SignInMethodsUiState(
                methods = methods,
                providersToLink = toLink,
                noProvider = loaded != null && enabled != null && loaded.linkedSignIns.isEmpty() && toLink.isEmpty(),
                isAdmin = member?.isAdmin == true,
                banner = member?.secondStepBanner(),
                passkeysInApp = passkeysInApp,
                startingAuthenticatorApp = starting.authenticatorApp,
                makingRecoveryCodes = starting.recoveryCodes,
                overlay = overlay,
                offline = offline != null,
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), SignInMethodsUiState())

    private val currentMethods: SignInMethods? get() = (uiState.value.methods as? LoadState.Content)?.data

    /**
     * Pull to refresh and "Try again": the methods, the providers, and the session's flags. In [viewModelScope], as
     * "Try again" leaves the dock, and ends its own scope, once the first of them loads.
     */
    suspend fun refresh() =
        viewModelScope
            .launch {
                repository.refresh()
                authRepository.refreshProfile()
            }.join()

    /** The screen is back in front: after a hand-off, what the member changed on the web shows. */
    fun onResumed() {
        if (!handedOff) return
        handedOff = false
        viewModelScope.launch { refresh() }
    }

    /** "Add a way to sign in", or the banner's "Add a second step". */
    fun onAddMethod() = show(SignInMethodsOverlay.AddMethod)

    /** A tap on [method]'s row. */
    fun onOpen(method: SignInMethod) = show(SignInMethodsOverlay.Method(method))

    /** Asks before [method] goes; one that must stay says why in its panel instead. */
    fun onRemove(method: SignInMethod) {
        val methods = currentMethods ?: return
        if (!methods.canRemove(method)) return
        val lastApp = method is SignInMethod.AuthenticatorApp && methods.authenticatorApps.size == 1
        showOver(SignInMethodsOverlay.Confirm(method, turnsSecondStepOff = lastApp && !methods.secondFactorRequired))
    }

    // Authenticator apps

    /** "Authenticator app" among the ways to add: asks for a setup key, then opens its panel named [defaultName]. */
    fun onAddAuthenticatorApp(defaultName: String) {
        if (starting.value.authenticatorApp || !canStartSetup()) return
        starting.update { it.copy(authenticatorApp = true) }
        viewModelScope.launch {
            val enrolment =
                try {
                    attempt(onFailure = { noticeChannel.send(SignInMethodsNotice.Failed(it)) }) { repository.startAuthenticatorApp() }
                } finally {
                    starting.update { it.copy(authenticatorApp = false) }
                }
            // The member went on to something else meanwhile, which the setup mustn't take the place of.
            if (enrolment != null && canStartSetup()) {
                // The ways to add closed as it was tapped; Back returns to them.
                onAddMethod()
                showOver(SignInMethodsOverlay.AddAuthenticatorApp(enrolment, name = defaultName.take(SECOND_FACTOR_NAME_MAX_LENGTH)))
                watchExpiry(enrolment)
            }
        }
    }

    private fun canStartSetup() = overlay.value == null || overlay.value == SignInMethodsOverlay.AddMethod

    /** "Enter its code": the app has the key. */
    fun onEnterAuthenticatorAppCode() = updateAddApp { it.copy(enteringCode = true) }

    fun onAuthenticatorAppNameChanged(name: String) {
        updateAddApp { it.copy(name = name.take(SECOND_FACTOR_NAME_MAX_LENGTH)) }
    }

    /** Keeps the digits only, at most 6; a new code clears "That code is wrong". */
    fun onAuthenticatorAppCodeChanged(code: String) {
        updateAddApp { it.copy(code = code.filter(Char::isDigit).take(TOTP_CODE_LENGTH), wrongCode = false) }
    }

    /** "Open it on this phone": the `otpauth://` link goes to whichever app takes it. */
    fun onOpenInAuthenticatorApp() {
        val panel = overlay.value as? SignInMethodsOverlay.AddAuthenticatorApp ?: return
        if (!browserLauncher.openExternally(panel.enrolment.otpauthUri)) {
            noticeChannel.trySend(SignInMethodsNotice.NoAuthenticatorApp)
        }
    }

    /** "Add the app": the first one goes on to its recovery codes. */
    fun onAddAuthenticatorAppConfirmed() {
        val panel = overlay.value as? SignInMethodsOverlay.AddAuthenticatorApp ?: return
        if (!panel.canAdd) return
        overlay.value = panel.copy(adding = true)
        viewModelScope.launch {
            val added =
                attempt(onFailure = { addFailed(panel.enrolment, it) }) {
                    repository.addAuthenticatorApp(panel.enrolment.enrolmentToken, panel.code, panel.name.trim())
                } ?: return@launch
            show(added.recoveryCodes?.let { SignInMethodsOverlay.RecoveryCodes(it) })
            noticeChannel.send(SignInMethodsNotice.AuthenticatorAppAdded)
        }
    }

    /** "Start again" on an expired setup: a new key and QR code, with the name kept. */
    fun onRestartAuthenticatorApp() {
        val panel = overlay.value as? SignInMethodsOverlay.AddAuthenticatorApp ?: return
        if (panel.restarting || panel.adding) return
        overlay.value = panel.copy(restarting = true)
        viewModelScope.launch {
            val enrolment =
                attempt(onFailure = {
                    updateAddApp { current -> current.copy(restarting = false) }
                    noticeChannel.send(SignInMethodsNotice.Failed(it))
                }) { repository.startAuthenticatorApp() } ?: return@launch
            updateAddApp { SignInMethodsOverlay.AddAuthenticatorApp(enrolment, it.name) }
            watchExpiry(enrolment)
        }
    }

    // Recovery codes

    /** A tap on the recovery codes' row. */
    fun onOpenRecoveryCodes() = show(SignInMethodsOverlay.RecoveryCodesLeft())

    /** "Make new codes": the panel said what it does to the old ones. */
    fun onMakeNewRecoveryCodes() {
        val panel = overlay.value as? SignInMethodsOverlay.RecoveryCodesLeft ?: return
        if (panel.making) return
        overlay.value = panel.copy(making = true)
        viewModelScope.launch {
            val codes =
                attempt(onFailure = {
                    show(null)
                    noticeChannel.send(SignInMethodsNotice.Failed(it))
                }) { repository.makeNewRecoveryCodes() } ?: return@launch
            show(SignInMethodsOverlay.RecoveryCodes(codes))
        }
    }

    /** The banner's "Finish your second step": makes them at once, as the web does. */
    fun onSaveRecoveryCodes() {
        if (starting.value.recoveryCodes || overlay.value != null) return
        starting.update { it.copy(recoveryCodes = true) }
        viewModelScope.launch {
            val codes =
                try {
                    attempt(onFailure = { noticeChannel.send(SignInMethodsNotice.Failed(it)) }) { repository.makeNewRecoveryCodes() }
                } finally {
                    starting.update { it.copy(recoveryCodes = false) }
                }
            if (codes != null) show(SignInMethodsOverlay.RecoveryCodes(codes))
        }
    }

    /** "I've saved the codes": only this closes their panel. */
    fun onRecoveryCodesSaved() {
        if (overlay.value is SignInMethodsOverlay.RecoveryCodes) set(null)
    }

    // Password

    /** "Change the password", or "Set a password" for a member with none. */
    fun onChangePassword() {
        val methods = currentMethods ?: return
        showOver(SignInMethodsOverlay.Password(setting = !methods.hasPassword))
    }

    /** The member edits the password: the last one's errors go. */
    fun onPasswordEdited() {
        overlay.update { (it as? SignInMethodsOverlay.Password)?.copy(rejections = emptySet()) ?: it }
    }

    /** "Save the password": its length is checked here first, as on the web. */
    fun onSavePassword(password: String) {
        val panel = overlay.value as? SignInMethodsOverlay.Password ?: return
        if (panel.saving) return
        passwordLengthRejection(password)?.let { rejection ->
            overlay.value = panel.copy(rejections = setOf(rejection))
            return
        }
        overlay.value = panel.copy(saving = true, rejections = emptySet())
        viewModelScope.launch {
            attempt(onFailure = ::passwordFailed) { repository.changePassword(password) } ?: return@launch
            show(null)
            noticeChannel.send(SignInMethodsNotice.PasswordChanged)
        }
    }

    // Passkeys

    /** "Rename" on a passkey. */
    fun onRenamePasskey(passkey: PasskeyItem) {
        showOver(SignInMethodsOverlay.RenamePasskey(passkey, name = passkey.name))
    }

    fun onPasskeyNameChanged(name: String) {
        overlay.update { (it as? SignInMethodsOverlay.RenamePasskey)?.copy(name = name.take(SECOND_FACTOR_NAME_MAX_LENGTH)) ?: it }
    }

    /** "Save the name". */
    fun onSavePasskeyName() {
        val panel = overlay.value as? SignInMethodsOverlay.RenamePasskey ?: return
        if (!panel.canSave) return
        overlay.value = panel.copy(saving = true)
        viewModelScope.launch {
            attempt(onFailure = {
                overlay.update { current -> (current as? SignInMethodsOverlay.RenamePasskey)?.copy(saving = false) ?: current }
                noticeChannel.send(SignInMethodsNotice.Failed(it))
            }) { repository.renamePasskey(panel.passkey.id, panel.name.trim()) } ?: return@launch
            show(null)
            noticeChannel.send(SignInMethodsNotice.PasskeyRenamed)
        }
    }

    /**
     * "Add a passkey": opens its panel, named [defaultName], when the phone makes passkeys for this server, and
     * hands off to the web otherwise.
     */
    fun onAddPasskey(defaultName: String) {
        if (!uiState.value.passkeysInApp) {
            show(null)
            return handOff(SignInMethodsWebPaths.SIGN_IN_METHODS)
        }
        showOver(SignInMethodsOverlay.AddPasskey(name = defaultName.take(SECOND_FACTOR_NAME_MAX_LENGTH)))
    }

    fun onAddPasskeyNameChanged(name: String) {
        updateAddPasskey { it.copy(name = name.take(SECOND_FACTOR_NAME_MAX_LENGTH)) }
    }

    /**
     * "Make the passkey": the phone's prompt makes it and the server adds it, after a recent sign-in when needed.
     * The member's first second step goes on to its recovery codes; a closed prompt leaves the panel as it
     * was; and when the phone can't make the passkey after all, the panel closes and the web takes over.
     */
    fun onCreatePasskey() {
        val panel = overlay.value as? SignInMethodsOverlay.AddPasskey ?: return
        if (!panel.canAdd) return
        overlay.value = panel.copy(adding = true)
        viewModelScope.launch {
            val result =
                attempt(onFailure = {
                    updateAddPasskey { current -> current.copy(adding = false) }
                    noticeChannel.send(SignInMethodsNotice.Failed(it))
                }) { repository.addPasskey(panel.name.trim()) } ?: return@launch
            when (result) {
                is NativePasskeyResult.Done -> {
                    show(result.value.recoveryCodes?.let { SignInMethodsOverlay.RecoveryCodes(it) })
                    noticeChannel.send(SignInMethodsNotice.PasskeyAdded)
                }

                NativePasskeyResult.Cancelled -> {
                    updateAddPasskey { it.copy(adding = false) }
                }

                NativePasskeyResult.HandOff -> {
                    show(null)
                    handOff(SignInMethodsWebPaths.SIGN_IN_METHODS)
                }
            }
        }
    }

    // Linked accounts

    /** An account to link, whichever the provider: its sign-in returns to the web, where the link is made. */
    fun onLinkProvider() {
        show(null)
        handOff(SignInMethodsWebPaths.SIGN_IN_METHODS)
    }

    /** An admin's "Set up a provider", while there is none. */
    fun onSetUpProvider() {
        show(null)
        handOff(SignInMethodsWebPaths.SETTINGS_SIGN_IN)
    }

    // Panels

    /** The red button of the question: Remove or Unlink. */
    fun onConfirmed() {
        val question = overlay.value as? SignInMethodsOverlay.Confirm ?: return
        if (question.working) return
        overlay.value = question.copy(working = true)
        val method = question.method
        viewModelScope.launch {
            when (method) {
                is SignInMethod.Passkey -> {
                    remove(method, SignInMethodsNotice.PasskeyRemoved) { repository.removeSecondFactor(method.passkey.id) }
                }

                is SignInMethod.AuthenticatorApp -> {
                    remove(method, SignInMethodsNotice.AuthenticatorAppRemoved) { repository.removeSecondFactor(method.app.id) }
                }

                SignInMethod.Password -> {
                    remove(method, SignInMethodsNotice.PasswordRemoved) { repository.removePassword() }
                }

                is SignInMethod.LinkedAccount -> {
                    remove(method, SignInMethodsNotice.Unlinked) { repository.unlink(method.link.id) }
                }
            }
        }
    }

    /**
     * The cross, Back, a swipe down or a tap outside closes one layer: back to what the panel opened over, or from an
     * app's code to its key. The recovery codes stay until they are saved, and nothing closes mid-change.
     */
    fun onDismiss() {
        val current = overlay.value ?: return
        val stays =
            when (current) {
                is SignInMethodsOverlay.RecoveryCodes -> true
                is SignInMethodsOverlay.AddAuthenticatorApp -> current.adding
                is SignInMethodsOverlay.Password -> current.saving
                is SignInMethodsOverlay.RenamePasskey -> current.saving
                is SignInMethodsOverlay.AddPasskey -> current.adding
                is SignInMethodsOverlay.Confirm -> current.working
                is SignInMethodsOverlay.RecoveryCodesLeft -> current.making
                is SignInMethodsOverlay.Method, SignInMethodsOverlay.AddMethod -> false
            }
        when {
            stays -> {
                Unit
            }

            current is SignInMethodsOverlay.AddAuthenticatorApp && current.enteringCode && !current.expired -> {
                overlay.value = current.copy(enteringCode = false)
            }

            else -> {
                set(behind.removeLastOrNull())
            }
        }
    }

    // Helpers

    /**
     * Makes [write] after a recent sign-in when needed. Made, the session is read again, so the banner
     * goes, and its value comes back; null when the member cancelled (the panel stays as it was),
     * went on on the web (it closes; the page reloads when they're back), or it failed, which [onFailure] tells.
     */
    private suspend fun <T : Any> attempt(
        onFailure: suspend (Exception) -> Unit,
        write: suspend () -> T,
    ): T? {
        val result =
            try {
                recentSignIn.run(SignInMethodsWebPaths.SIGN_IN_METHODS, ConfirmedAct.ChangingSignInMethods, write)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (exception: Exception) {
                onFailure(exception)
                return null
            }
        return when (result) {
            is RecentSignInResult.Done -> {
                viewModelScope.launch { authRepository.refreshProfile() }
                result.value
            }

            RecentSignInResult.Cancelled -> {
                overlay.update { it?.idle() }
                null
            }

            RecentSignInResult.HandedOff -> {
                handedOff = true
                show(null)
                null
            }
        }
    }

    private suspend fun remove(
        method: SignInMethod,
        removed: SignInMethodsNotice,
        write: suspend () -> Unit,
    ) {
        attempt(onFailure = { removeFailed(method, it) }, write) ?: return
        show(null)
        noticeChannel.send(removed)
    }

    /** The question closes; a refusal says what kept the method, and the list loads again as it was out of date. */
    private suspend fun removeFailed(
        method: SignInMethod,
        exception: Exception,
    ) {
        show(null)
        val refusal = (exception as? ApiProblemException)?.toSignInMethodsRefusal()
        if (refusal == SignInMethodsRefusal.LastSecondFactor || refusal == SignInMethodsRefusal.LastSignInMethod) {
            noticeChannel.send(SignInMethodsNotice.NotRemoved(method, refusal))
            repository.refresh()
        } else {
            noticeChannel.send(SignInMethodsNotice.Failed(exception))
        }
    }

    /** A wrong code is cleared with the web's message; an expired one starts again. */
    private suspend fun addFailed(
        enrolment: TotpEnrolment,
        exception: Exception,
    ) {
        val failure = ((exception as? ApiProblemException)?.toSignInMethodsRefusal() as? SignInMethodsRefusal.SecondFactorFailed)?.failure
        updateAddApp { panel ->
            if (panel.enrolment != enrolment) return@updateAddApp panel
            when (failure) {
                SecondFactorFailure.WrongCode -> panel.copy(adding = false, code = "", wrongCode = true)
                SecondFactorFailure.EnrolmentExpired -> panel.copy(adding = false, code = "", wrongCode = false, expired = true)
                null -> panel.copy(adding = false)
            }
        }
        if (failure == null) noticeChannel.send(SignInMethodsNotice.Failed(exception))
    }

    /** Too short, too long, breached or unchanged stays in the panel, under the field; anything else is a snackbar. */
    private suspend fun passwordFailed(exception: Exception) {
        val rejected = (exception as? ApiProblemException)?.toSignInMethodsRefusal() as? SignInMethodsRefusal.PasswordRejected
        overlay.update { (it as? SignInMethodsOverlay.Password)?.copy(saving = false, rejections = rejected?.reasons.orEmpty()) ?: it }
        if (rejected == null) noticeChannel.send(SignInMethodsNotice.Failed(exception))
    }

    private fun updateAddApp(change: (SignInMethodsOverlay.AddAuthenticatorApp) -> SignInMethodsOverlay.AddAuthenticatorApp) {
        overlay.update { (it as? SignInMethodsOverlay.AddAuthenticatorApp)?.let(change) ?: it }
    }

    private fun updateAddPasskey(change: (SignInMethodsOverlay.AddPasskey) -> SignInMethodsOverlay.AddPasskey) {
        overlay.update { (it as? SignInMethodsOverlay.AddPasskey)?.let(change) ?: it }
    }

    private fun watchExpiry(enrolment: TotpEnrolment) {
        expiry?.cancel()
        expiry =
            viewModelScope.launch {
                delay(enrolment.expiresAt - clock.now())
                updateAddApp { panel ->
                    if (panel.enrolment == enrolment) panel.copy(code = "", wrongCode = false, expired = true) else panel
                }
            }
    }

    /**
     * Opens [next] by itself, or closes what is open. Recovery codes stay, whatever else ends while they show: they are
     * never shown again.
     */
    private fun show(next: SignInMethodsOverlay?) {
        if (overlay.value is SignInMethodsOverlay.RecoveryCodes && next !is SignInMethodsOverlay.RecoveryCodes) return
        behind.clear()
        set(next)
    }

    /** Opens [next] over what is open, to go back there. */
    private fun showOver(next: SignInMethodsOverlay) {
        val open = overlay.value
        // A second tap while the panel already opens.
        if (open != null && open::class == next::class) return
        open?.let { behind += it }
        set(next)
    }

    private fun set(next: SignInMethodsOverlay?) {
        if (next !is SignInMethodsOverlay.AddAuthenticatorApp) {
            expiry?.cancel()
            expiry = null
        }
        overlay.value = next
    }

    private fun handOff(path: String) {
        val origin = (authRepository.session.value as? SessionState.SignedIn)?.server?.origin ?: return
        handedOff = true
        browserLauncher.openInTab(origin + path)
    }

    private data class Starting(
        val authenticatorApp: Boolean = false,
        val recoveryCodes: Boolean = false,
    )

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}

/** The same panel with no change under way, as after "Confirm it's you" was cancelled. */
private fun SignInMethodsOverlay.idle(): SignInMethodsOverlay =
    when (this) {
        is SignInMethodsOverlay.AddAuthenticatorApp -> copy(adding = false, restarting = false)
        is SignInMethodsOverlay.Password -> copy(saving = false)
        is SignInMethodsOverlay.RenamePasskey -> copy(saving = false)
        is SignInMethodsOverlay.AddPasskey -> copy(adding = false)
        is SignInMethodsOverlay.Confirm -> copy(working = false)
        is SignInMethodsOverlay.RecoveryCodesLeft -> copy(making = false)
        is SignInMethodsOverlay.RecoveryCodes, is SignInMethodsOverlay.Method, SignInMethodsOverlay.AddMethod -> this
    }
