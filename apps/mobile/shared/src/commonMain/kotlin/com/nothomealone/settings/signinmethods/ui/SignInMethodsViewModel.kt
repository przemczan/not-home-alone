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
import com.nothomealone.settings.signinmethods.data.SsoLinkItem
import com.nothomealone.settings.signinmethods.data.TOTP_CODE_LENGTH
import com.nothomealone.settings.signinmethods.data.TotpEnrolment
import com.nothomealone.settings.signinmethods.data.TotpItem
import com.nothomealone.settings.signinmethods.data.canRemovePasskey
import com.nothomealone.settings.signinmethods.data.canRemovePassword
import com.nothomealone.settings.signinmethods.data.canRemoveSecondFactor
import com.nothomealone.settings.signinmethods.data.canUnlink
import com.nothomealone.settings.signinmethods.data.passwordLengthRejection
import com.nothomealone.settings.signinmethods.data.providersToLink
import com.nothomealone.settings.signinmethods.data.toSignInMethodsRefusal
import com.nothomealone.shell.confirm.RecentSignInResult
import com.nothomealone.shell.confirm.RecentSignInRunner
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
 * Account › Sign-in methods (designs 13.1–13.13): the member's password, passkeys, linked sign-ins,
 * authenticator apps and recovery codes, and the 13.9 alert while an admin still needs a second step.
 * Every change runs through [recentSignIn], which asks the member to confirm it's them when their last
 * sign-in is too old (13.6, 13.7); once made, the session is read again, so the alert goes by itself.
 * A passkey is made with the phone's passkey prompt where the server trusts the app's passkeys, and on the
 * web otherwise, as a provider is linked; the page reloads when the member is back from a hand-off.
 */
class SignInMethodsViewModel(
    private val repository: SignInMethodsRepository,
    private val authRepository: AuthRepository,
    private val recentSignIn: RecentSignInRunner,
    private val browserLauncher: BrowserLauncher,
    private val clock: Clock,
) : ViewModel() {
    private val overlay = MutableStateFlow<SignInMethodsOverlay?>(null)
    private val starting = MutableStateFlow(Starting())
    private val noticeChannel = Channel<SignInMethodsNotice>(Channel.BUFFERED)

    /** Ends the open setup at its expiry (13.13). */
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
            combine(starting, repository.passkeysInApp, ::Pair),
        ) {
            methods,
            providers,
            session,
            overlay,
            (starting, passkeysInApp),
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
            )
        }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), SignInMethodsUiState())

    private val currentMethods: SignInMethods? get() = (uiState.value.methods as? LoadState.Content)?.data

    /** Pull to refresh and "Try again": the methods, the providers, and the session's flags. */
    suspend fun refresh() {
        repository.refresh()
        authRepository.refreshProfile()
    }

    /** The screen is back in front: after a hand-off, what the member changed on the web shows. */
    fun onResumed() {
        if (!handedOff) return
        handedOff = false
        viewModelScope.launch { refresh() }
    }

    // Authenticator apps (13.2, 13.13)

    /** "Add app", or the "Add a second step" alert's button: asks for a setup key, then opens 13.2 named [defaultName]. */
    fun onAddAuthenticatorApp(defaultName: String) {
        if (starting.value.authenticatorApp || overlay.value != null) return
        starting.update { it.copy(authenticatorApp = true) }
        viewModelScope.launch {
            val enrolment =
                try {
                    attempt(onFailure = { noticeChannel.send(SignInMethodsNotice.Failed(it)) }) { repository.startAuthenticatorApp() }
                } finally {
                    starting.update { it.copy(authenticatorApp = false) }
                }
            if (enrolment != null) {
                show(SignInMethodsOverlay.AddAuthenticatorApp(enrolment, name = defaultName.take(SECOND_FACTOR_NAME_MAX_LENGTH)))
                watchExpiry(enrolment)
            }
        }
    }

    fun onAuthenticatorAppNameChanged(name: String) {
        updateAddApp { it.copy(name = name.take(SECOND_FACTOR_NAME_MAX_LENGTH)) }
    }

    /** Keeps the digits only, at most 6; a new code clears "That code is wrong". */
    fun onAuthenticatorAppCodeChanged(code: String) {
        updateAddApp { it.copy(code = code.filter(Char::isDigit).take(TOTP_CODE_LENGTH), wrongCode = false) }
    }

    /** "Open in authenticator app": the `otpauth://` link goes to whichever app takes it. */
    fun onOpenInAuthenticatorApp() {
        val sheet = overlay.value as? SignInMethodsOverlay.AddAuthenticatorApp ?: return
        if (!browserLauncher.openExternally(sheet.enrolment.otpauthUri)) {
            noticeChannel.trySend(SignInMethodsNotice.NoAuthenticatorApp)
        }
    }

    /** "Add app": the first app goes on to its recovery codes (13.3). */
    fun onAddAuthenticatorAppConfirmed() {
        val sheet = overlay.value as? SignInMethodsOverlay.AddAuthenticatorApp ?: return
        if (!sheet.canAdd) return
        overlay.value = sheet.copy(adding = true)
        viewModelScope.launch {
            val added =
                attempt(onFailure = { addFailed(sheet.enrolment, it) }) {
                    repository.addAuthenticatorApp(sheet.enrolment.enrolmentToken, sheet.code, sheet.name.trim())
                } ?: return@launch
            show(added.recoveryCodes?.let { SignInMethodsOverlay.RecoveryCodes(it) })
            noticeChannel.send(SignInMethodsNotice.AuthenticatorAppAdded)
        }
    }

    /** "Start again" on an expired setup: a new key and QR code, with the name kept. */
    fun onRestartAuthenticatorApp() {
        val sheet = overlay.value as? SignInMethodsOverlay.AddAuthenticatorApp ?: return
        if (sheet.restarting || sheet.adding) return
        overlay.value = sheet.copy(restarting = true)
        viewModelScope.launch {
            val enrolment =
                attempt(onFailure = {
                    updateAddApp { current -> current.copy(restarting = false) }
                    noticeChannel.send(SignInMethodsNotice.Failed(it))
                }) { repository.startAuthenticatorApp() } ?: return@launch
            updateAddApp { it.copy(enrolment = enrolment, code = "", wrongCode = false, expired = false, restarting = false) }
            watchExpiry(enrolment)
        }
    }

    /** "Remove" on an app; an admin's last second factor stays (the card says why instead). */
    fun onRemoveAuthenticatorApp(app: TotpItem) {
        val methods = currentMethods ?: return
        if (!methods.canRemoveSecondFactor()) return
        val last = methods.authenticatorApps.size == 1 && !methods.secondFactorRequired
        show(SignInMethodsOverlay.Confirm(ConfirmTarget.AuthenticatorApp(app, turnsSecondStepOff = last)))
    }

    // Recovery codes (13.3, 13.10)

    /** "Make new codes": asks first. */
    fun onMakeNewRecoveryCodes() {
        show(SignInMethodsOverlay.Confirm(ConfirmTarget.NewRecoveryCodes))
    }

    /** The "Finish your second step" alert's "Save your recovery codes": makes them at once, as the web does. */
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

    /** "I saved my recovery codes". */
    fun onRecoveryCodesSavedChanged(saved: Boolean) {
        overlay.update { (it as? SignInMethodsOverlay.RecoveryCodes)?.copy(saved = saved) ?: it }
    }

    // Password (13.5)

    /** "Change password", or "Set password" for a member with none. */
    fun onChangePassword() {
        val methods = currentMethods ?: return
        show(SignInMethodsOverlay.Password(setting = !methods.hasPassword))
    }

    /** The member edits the password: the last one's errors go. */
    fun onPasswordEdited() {
        overlay.update { (it as? SignInMethodsOverlay.Password)?.copy(rejections = emptySet()) ?: it }
    }

    /** The sheet's "Change password" or "Set password": its length is checked here first, as on the web. */
    fun onSavePassword(password: String) {
        val sheet = overlay.value as? SignInMethodsOverlay.Password ?: return
        if (sheet.saving) return
        passwordLengthRejection(password)?.let { rejection ->
            overlay.value = sheet.copy(rejections = setOf(rejection))
            return
        }
        overlay.value = sheet.copy(saving = true, rejections = emptySet())
        viewModelScope.launch {
            attempt(onFailure = ::passwordFailed) { repository.changePassword(password) } ?: return@launch
            show(null)
            noticeChannel.send(SignInMethodsNotice.PasswordChanged)
        }
    }

    /** The bin on the Password card; it isn't there while the password is the only way to sign in. */
    fun onRemovePassword() {
        if (currentMethods?.canRemovePassword() != true) return
        show(SignInMethodsOverlay.Confirm(ConfirmTarget.Password))
    }

    // Passkeys (13.11, 13.12)

    /** Tapping a passkey opens its sheet. */
    fun onOpenPasskey(passkey: PasskeyItem) {
        show(SignInMethodsOverlay.Passkey(passkey, name = passkey.name))
    }

    fun onPasskeyNameChanged(name: String) {
        overlay.update { (it as? SignInMethodsOverlay.Passkey)?.copy(name = name.take(SECOND_FACTOR_NAME_MAX_LENGTH)) ?: it }
    }

    /** "Save name". */
    fun onSavePasskeyName() {
        val sheet = overlay.value as? SignInMethodsOverlay.Passkey ?: return
        if (!sheet.canSave) return
        overlay.value = sheet.copy(saving = true)
        viewModelScope.launch {
            attempt(onFailure = {
                overlay.update { current -> (current as? SignInMethodsOverlay.Passkey)?.copy(saving = false) ?: current }
                noticeChannel.send(SignInMethodsNotice.Failed(it))
            }) { repository.renamePasskey(sheet.passkey.id, sheet.name.trim()) } ?: return@launch
            show(null)
            noticeChannel.send(SignInMethodsNotice.PasskeyRenamed)
        }
    }

    /** "Remove passkey" on its sheet: the sheet closes and the dialog asks. */
    fun onRemovePasskey(passkey: PasskeyItem) {
        if (currentMethods?.canRemovePasskey() != true) return
        show(SignInMethodsOverlay.Confirm(ConfirmTarget.Passkey(passkey)))
    }

    /**
     * "Add passkey": opens 13.14's sheet named [defaultName] when the phone makes passkeys for this server, and
     * hands off to the web otherwise.
     */
    fun onAddPasskey(defaultName: String) {
        if (!uiState.value.passkeysInApp) return handOff(SignInMethodsWebPaths.SIGN_IN_METHODS)
        if (overlay.value != null) return
        show(SignInMethodsOverlay.AddPasskey(name = defaultName.take(SECOND_FACTOR_NAME_MAX_LENGTH)))
    }

    fun onAddPasskeyNameChanged(name: String) {
        updateAddPasskey { it.copy(name = name.take(SECOND_FACTOR_NAME_MAX_LENGTH)) }
    }

    /**
     * "Create passkey": the phone's prompt makes it and the server adds it, after a recent sign-in when needed.
     * The member's first second step goes on to its recovery codes (13.3); a closed prompt leaves the sheet as it
     * was; and when the phone can't make the passkey after all, the sheet closes and the web takes over.
     */
    fun onCreatePasskey() {
        val sheet = overlay.value as? SignInMethodsOverlay.AddPasskey ?: return
        if (!sheet.canAdd) return
        overlay.value = sheet.copy(adding = true)
        viewModelScope.launch {
            val result =
                attempt(onFailure = {
                    updateAddPasskey { current -> current.copy(adding = false) }
                    noticeChannel.send(SignInMethodsNotice.Failed(it))
                }) { repository.addPasskey(sheet.name.trim()) } ?: return@launch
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

    // Linked sign-ins (13.4)

    /** "Link {{provider}}", whichever the provider: its sign-in returns to the web, where the link is made. */
    fun onLinkProvider() = handOff(SignInMethodsWebPaths.SIGN_IN_METHODS)

    /** An admin's "Set up a provider", on the empty Linked sign-ins card. */
    fun onSetUpProvider() = handOff(SignInMethodsWebPaths.SETTINGS_SIGN_IN)

    /** "Unlink"; the only way of signing in stays. */
    fun onUnlink(link: SsoLinkItem) {
        if (currentMethods?.canUnlink() != true) return
        show(SignInMethodsOverlay.Confirm(ConfirmTarget.LinkedSignIn(link)))
    }

    // Dialogs and sheets

    /** The dialog's confirming button: Remove, Unlink or Make new codes. */
    fun onConfirmed() {
        val dialog = overlay.value as? SignInMethodsOverlay.Confirm ?: return
        if (dialog.working) return
        overlay.value = dialog.copy(working = true)
        val target = dialog.target
        viewModelScope.launch {
            when (target) {
                is ConfirmTarget.Passkey -> {
                    remove(target, SignInMethodsNotice.PasskeyRemoved) { repository.removeSecondFactor(target.passkey.id) }
                }

                is ConfirmTarget.AuthenticatorApp -> {
                    remove(target, SignInMethodsNotice.AuthenticatorAppRemoved) { repository.removeSecondFactor(target.app.id) }
                }

                ConfirmTarget.Password -> {
                    remove(target, SignInMethodsNotice.PasswordRemoved) { repository.removePassword() }
                }

                is ConfirmTarget.LinkedSignIn -> {
                    remove(target, SignInMethodsNotice.Unlinked) { repository.unlink(target.link.id) }
                }

                ConfirmTarget.NewRecoveryCodes -> {
                    val codes =
                        attempt(onFailure = {
                            show(null)
                            noticeChannel.send(SignInMethodsNotice.Failed(it))
                        }) { repository.makeNewRecoveryCodes() } ?: return@launch
                    show(SignInMethodsOverlay.RecoveryCodes(codes))
                }
            }
        }
    }

    /**
     * Cancel, Close, System back or a swipe on the open sheet or dialog, and the codes sheet's "Done". Answers
     * whether it closed: the codes sheet stays until they're ticked as saved, and nothing closes mid-change.
     */
    fun onDismiss(): Boolean {
        val current = overlay.value ?: return true
        val stays =
            when (current) {
                is SignInMethodsOverlay.RecoveryCodes -> !current.canDismiss
                is SignInMethodsOverlay.AddAuthenticatorApp -> current.adding
                is SignInMethodsOverlay.Password -> current.saving
                is SignInMethodsOverlay.Passkey -> current.saving
                is SignInMethodsOverlay.AddPasskey -> current.adding
                is SignInMethodsOverlay.Confirm -> current.working
            }
        if (!stays) show(null)
        return !stays
    }

    // Helpers

    /**
     * Makes [write] after a recent sign-in when needed. Made, the session is read again, so the 13.9 alert
     * goes, and its value comes back; null when the member cancelled (the sheet or dialog stays as it was),
     * went on on the web (it closes; the page reloads when they're back), or it failed, which [onFailure] tells.
     */
    private suspend fun <T : Any> attempt(
        onFailure: suspend (Exception) -> Unit,
        write: suspend () -> T,
    ): T? {
        val result =
            try {
                recentSignIn.run(SignInMethodsWebPaths.SIGN_IN_METHODS, write)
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
        target: ConfirmTarget,
        removed: SignInMethodsNotice,
        write: suspend () -> Unit,
    ) {
        attempt(onFailure = { removeFailed(target, it) }, write) ?: return
        show(null)
        noticeChannel.send(removed)
    }

    /** The dialog closes; a refusal says what kept it, and the cards load again as they were out of date. */
    private suspend fun removeFailed(
        target: ConfirmTarget,
        exception: Exception,
    ) {
        show(null)
        val refusal = (exception as? ApiProblemException)?.toSignInMethodsRefusal()
        if (refusal == SignInMethodsRefusal.LastSecondFactor || refusal == SignInMethodsRefusal.LastSignInMethod) {
            noticeChannel.send(SignInMethodsNotice.NotRemoved(target, refusal))
            repository.refresh()
        } else {
            noticeChannel.send(SignInMethodsNotice.Failed(exception))
        }
    }

    /** A wrong code is cleared with the web's message; an expired setup shows 13.13. */
    private suspend fun addFailed(
        enrolment: TotpEnrolment,
        exception: Exception,
    ) {
        val failure = ((exception as? ApiProblemException)?.toSignInMethodsRefusal() as? SignInMethodsRefusal.SecondFactorFailed)?.failure
        updateAddApp { sheet ->
            if (sheet.enrolment != enrolment) return@updateAddApp sheet
            when (failure) {
                SecondFactorFailure.WrongCode -> sheet.copy(adding = false, code = "", wrongCode = true)
                SecondFactorFailure.EnrolmentExpired -> sheet.copy(adding = false, code = "", wrongCode = false, expired = true)
                null -> sheet.copy(adding = false)
            }
        }
        if (failure == null) noticeChannel.send(SignInMethodsNotice.Failed(exception))
    }

    /** Too short, too long, breached or unchanged stays in the sheet, under the field; anything else is a snackbar. */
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
                updateAddApp { sheet ->
                    if (sheet.enrolment == enrolment) sheet.copy(code = "", wrongCode = false, expired = true) else sheet
                }
            }
    }

    private fun show(next: SignInMethodsOverlay?) {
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

/** The same sheet or dialog with no change under way, as after "Confirm it's you" was cancelled. */
private fun SignInMethodsOverlay.idle(): SignInMethodsOverlay =
    when (this) {
        is SignInMethodsOverlay.AddAuthenticatorApp -> copy(adding = false, restarting = false)
        is SignInMethodsOverlay.Password -> copy(saving = false)
        is SignInMethodsOverlay.Passkey -> copy(saving = false)
        is SignInMethodsOverlay.AddPasskey -> copy(adding = false)
        is SignInMethodsOverlay.Confirm -> copy(working = false)
        is SignInMethodsOverlay.RecoveryCodes -> this
    }
