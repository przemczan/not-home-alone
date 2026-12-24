package com.nothomealone.settings.signinmethods.ui

import com.nothomealone.auth.passkeys.NativePasskeyResult
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.profile.SignedInFixture
import com.nothomealone.settings.signinmethods.data.AddedAuthenticatorApp
import com.nothomealone.settings.signinmethods.data.AddedPasskey
import com.nothomealone.settings.signinmethods.data.PasskeyItem
import com.nothomealone.settings.signinmethods.data.PasswordRejection
import com.nothomealone.settings.signinmethods.data.RecoveryCodesState
import com.nothomealone.settings.signinmethods.data.SignInMethods
import com.nothomealone.settings.signinmethods.data.SignInMethodsProblemTypes
import com.nothomealone.settings.signinmethods.data.SignInMethodsRefusal
import com.nothomealone.settings.signinmethods.data.SignInMethodsRepository
import com.nothomealone.settings.signinmethods.data.SsoLinkItem
import com.nothomealone.settings.signinmethods.data.SsoProvider
import com.nothomealone.settings.signinmethods.data.SsoProviderKind
import com.nothomealone.settings.signinmethods.data.TotpEnrolment
import com.nothomealone.settings.signinmethods.data.TotpItem
import com.nothomealone.shell.confirm.ConfirmedAct
import com.nothomealone.shell.confirm.RecentSignInResult
import com.nothomealone.shell.confirm.RecentSignInRunner
import com.nothomealone.states.OfflineState
import com.nothomealone.ui.StartedViewModels
import io.ktor.http.Headers
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import java.nio.file.Files
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Clock
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Duration.Companion.seconds
import kotlin.time.Instant

/**
 * The member's methods in memory: each write goes to [calls], unless [failure] says why the server refuses it.
 * A passkey is made in the app while [inApp] is true, and the phone's prompt answers as [passkeyPrompt] says.
 */
class FakeSignInMethodsRepository(
    initial: SignInMethods,
) : SignInMethodsRepository {
    val state = MutableStateFlow<LoadState<SignInMethods>>(LoadState.Content(initial, LOADED_AT))
    val providerState = MutableStateFlow<LoadState<List<SsoProvider>>>(LoadState.Content(emptyList(), LOADED_AT))
    val calls = mutableListOf<String>()
    var failure: Exception? = null
    var refreshes = 0
    var firstRecoveryCodes: List<String>? = null
    val inApp = MutableStateFlow(false)
    var passkeyPrompt: NativePasskeyResult<Unit> = NativePasskeyResult.Done(Unit)

    /** While given and not complete, the prompt is open. */
    var passkeyPromptOpen: CompletableDeferred<Unit>? = null

    /** While given and not complete, new recovery codes are being made. */
    var makingCodes: CompletableDeferred<Unit>? = null
    private var enrolments = 0

    override val methods = state
    override val providers = providerState
    override val passkeysInApp = inApp

    override suspend fun addPasskey(name: String): NativePasskeyResult<AddedPasskey> {
        failure?.let { throw it }
        passkeyPromptOpen?.await()
        return when (passkeyPrompt) {
            is NativePasskeyResult.Done -> {
                calls += "add passkey $name"
                NativePasskeyResult.Done(AddedPasskey(PasskeyItem("pk-new", name, LOADED_AT, null), firstRecoveryCodes))
            }

            NativePasskeyResult.Cancelled -> {
                NativePasskeyResult.Cancelled
            }

            NativePasskeyResult.HandOff -> {
                NativePasskeyResult.HandOff
            }
        }
    }

    override suspend fun refresh() {
        refreshes++
    }

    override suspend fun startAuthenticatorApp(): TotpEnrolment {
        failure?.let { throw it }
        enrolments++
        calls += "start"
        return enrolment(enrolments)
    }

    override suspend fun addAuthenticatorApp(
        enrolmentToken: String,
        code: String,
        name: String,
    ): AddedAuthenticatorApp {
        failure?.let { throw it }
        calls += "add $enrolmentToken $code $name"
        return AddedAuthenticatorApp(TotpItem("totp-new", name, LOADED_AT, null), firstRecoveryCodes)
    }

    override suspend fun removeSecondFactor(secondFactorId: String) = write("remove $secondFactorId")

    override suspend fun renamePasskey(
        passkeyId: String,
        name: String,
    ) = write("rename $passkeyId $name")

    override suspend fun makeNewRecoveryCodes(): List<String> {
        makingCodes?.await()
        write("new codes")
        return CODES
    }

    override suspend fun changePassword(password: String) = write("password $password")

    override suspend fun removePassword() = write("remove password")

    override suspend fun unlink(linkId: String) = write("unlink $linkId")

    private fun write(call: String) {
        failure?.let { throw it }
        calls += call
    }

    companion object {
        val LOADED_AT: Instant = Instant.parse("2026-12-16T10:00:00Z")
        val CODES = List(10) { "code-$it" }

        /** The [number]th setup, which lasts 15 minutes from the test's start. */
        fun enrolment(number: Int) =
            TotpEnrolment(
                enrolmentToken = "token-$number",
                qrCode = "data:image/svg+xml;base64,",
                setupKey = "KEY$number",
                otpauthUri = "otpauth://totp/NotHomeAlone:anna?secret=KEY$number",
                expiresAt = LOADED_AT + 15.minutes,
            )
    }
}

/** Answers "Confirm it's you" as [answer] says, or makes the write at once when it is null. */
class FakeRecentSignIn : RecentSignInRunner {
    var answer: RecentSignInResult<Nothing>? = null
    val webPaths = mutableListOf<String>()

    override suspend fun <T> run(
        webPath: String,
        act: ConfirmedAct?,
        write: suspend () -> T,
    ): RecentSignInResult<T> {
        webPaths += webPath
        return answer ?: RecentSignInResult.Done(write())
    }
}

@OptIn(ExperimentalCoroutinesApi::class)
class SignInMethodsViewModelTest {
    private val directory = Files.createTempDirectory("sign-in-methods-view-model-test")
    private val opened = mutableListOf<String>()
    private val openedExternally = mutableListOf<String>()
    private var appsOpenLinks = true
    private val browser =
        object : BrowserLauncher {
            override fun openInTab(url: String): Boolean {
                opened += url
                return true
            }

            override fun openExternally(url: String): Boolean {
                openedExternally += url
                return appsOpenLinks
            }
        }

    private val passkey = PasskeyItem("pk-1", "Pixel", FakeSignInMethodsRepository.LOADED_AT, null)
    private val laptop = PasskeyItem("pk-2", "Laptop", FakeSignInMethodsRepository.LOADED_AT, null)
    private val app = TotpItem("totp-1", "Aegis", FakeSignInMethodsRepository.LOADED_AT, null)
    private val google = SsoProvider("google", SsoProviderKind.Google, "Google")
    private val googleLink =
        SsoLinkItem(
            "link-1",
            "google",
            SsoProviderKind.Google,
            "Google",
            true,
            "anna@example.com",
            FakeSignInMethodsRepository.LOADED_AT,
            null,
        )

    /** Anna, an admin, with a password, two passkeys, an authenticator app and 8 recovery codes. */
    private val anna =
        SignInMethods(
            hasPassword = true,
            passkeys = listOf(passkey, laptop),
            linkedSignIns = emptyList(),
            authenticatorApps = listOf(app),
            recoveryCodes = RecoveryCodesState.Available(8),
            secondFactorRequired = true,
        )

    private val recentSignIn = FakeRecentSignIn()
    private lateinit var repository: FakeSignInMethodsRepository
    private lateinit var fixture: SignedInFixture
    private val notices = mutableListOf<SignInMethodsNotice>()

    private val viewModels = StartedViewModels()

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        viewModels.end()
        Dispatchers.resetMain()
        directory.toFile().deleteRecursively()
    }

    private suspend fun TestScope.model(
        methods: SignInMethods = anna,
        secondFactorEnrolmentRequired: Boolean = false,
        recoveryCodesRequired: Boolean = false,
    ): SignInMethodsViewModel {
        repository = FakeSignInMethodsRepository(methods)
        fixture = SignedInFixture(backgroundScope, directory)
        fixture.secondFactorEnrolmentRequired = secondFactorEnrolmentRequired
        fixture.recoveryCodesRequired = recoveryCodesRequired
        fixture.signIn()
        val scheduler = testScheduler
        val clock =
            object : Clock {
                override fun now(): Instant = FakeSignInMethodsRepository.LOADED_AT + scheduler.currentTime.milliseconds
            }
        val model =
            viewModels.add(
                SignInMethodsViewModel(repository, fixture.auth, recentSignIn, browser, clock, OfflineState(JvmNetworkMonitor())),
            )
        // Keeps the state flow live, as the screen does.
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.notices.collect { notices += it } }
        return model
    }

    private val SignInMethodsViewModel.overlay get() = uiState.value.overlay

    private fun problem(
        type: String,
        vararg reasons: String,
    ) = ApiProblemException(ApiProblem(type = type, title = "Refused", status = 409, reasons = reasons.toList()), Headers.Empty)

    /** The session was read again after a write, on the fixture's server, in real time. */
    private suspend fun awaitProfileRead() =
        withContext(Dispatchers.Default) {
            withTimeout(5_000) {
                while (fixture.requests.toList().none { it.method == "GET" && it.path == "/api/v1/session" }) delay(10)
            }
        }

    private fun SignInMethodsViewModel.addApp(code: String = "123456") {
        onAddAuthenticatorApp("Authenticator app")
        onAuthenticatorAppCodeChanged(code)
    }

    @Test
    fun addingAnAppOpensItsPanelAndTheFirstGoesOnToItsCodes() =
        runTest {
            val model = model()
            repository.firstRecoveryCodes = FakeSignInMethodsRepository.CODES

            model.onAddAuthenticatorApp("Authenticator app")
            val panel = assertIs<SignInMethodsOverlay.AddAuthenticatorApp>(model.overlay)
            assertEquals("Authenticator app", panel.name)
            model.onAuthenticatorAppCodeChanged("12 3a45")
            assertFalse(assertIs<SignInMethodsOverlay.AddAuthenticatorApp>(model.overlay).canAdd)
            model.onAuthenticatorAppCodeChanged("1234567")
            assertEquals("123456", assertIs<SignInMethodsOverlay.AddAuthenticatorApp>(model.overlay).code)

            model.onAuthenticatorAppNameChanged("  Phone ")
            model.onAddAuthenticatorAppConfirmed()

            assertEquals(listOf("start", "add token-1 123456 Phone"), repository.calls)
            assertEquals(FakeSignInMethodsRepository.CODES, assertIs<SignInMethodsOverlay.RecoveryCodes>(model.overlay).codes)
            assertEquals(listOf<SignInMethodsNotice>(SignInMethodsNotice.AuthenticatorAppAdded), notices)
            assertTrue(recentSignIn.webPaths.all { it == "/account/sign-in-methods" })
            awaitProfileRead()
        }

    @Test
    fun anotherAppClosesThePanelWithASnackbarOnly() =
        runTest {
            val model = model()

            model.addApp()
            model.onAddAuthenticatorAppConfirmed()

            assertNull(model.overlay)
            assertEquals(listOf<SignInMethodsNotice>(SignInMethodsNotice.AuthenticatorAppAdded), notices)
        }

    @Test
    fun theRecoveryCodesCloseOnlyOnceSaved() =
        runTest {
            val model = model()
            model.onOpenRecoveryCodes()
            model.onMakeNewRecoveryCodes()
            assertIs<SignInMethodsOverlay.RecoveryCodes>(model.overlay)

            model.onDismiss()
            assertIs<SignInMethodsOverlay.RecoveryCodes>(model.overlay)

            model.onRecoveryCodesSaved()
            assertNull(model.overlay)
            assertEquals(listOf("new codes"), repository.calls)
        }

    @Test
    fun aChangeThatEndsLaterLeavesTheRecoveryCodesOpen() =
        runTest {
            val model = model(recoveryCodesRequired = true)
            repository.inApp.value = true
            val codes = CompletableDeferred<Unit>().also { repository.makingCodes = it }
            val prompt = CompletableDeferred<Unit>().also { repository.passkeyPromptOpen = it }
            model.onSaveRecoveryCodes()
            model.onAddPasskey("Passkey")
            model.onCreatePasskey()

            codes.complete(Unit)
            runCurrent()
            assertIs<SignInMethodsOverlay.RecoveryCodes>(model.overlay)
            prompt.complete(Unit)
            runCurrent()

            assertIs<SignInMethodsOverlay.RecoveryCodes>(model.overlay)
            assertEquals(listOf("new codes", "add passkey Passkey"), repository.calls)
            model.onRecoveryCodesSaved()
            assertNull(model.overlay)
        }

    @Test
    fun closingGoesBackOneLayerAtATime() =
        runTest {
            val model = model()
            // The ways to add closed before it opened, and still are what it goes back to.
            model.addApp()
            model.onEnterAuthenticatorAppCode()

            model.onDismiss()
            val key = assertIs<SignInMethodsOverlay.AddAuthenticatorApp>(model.overlay)
            assertFalse(key.enteringCode)
            assertEquals("123456", key.code)
            model.onDismiss()
            assertEquals(SignInMethodsOverlay.AddMethod, model.overlay)
            model.onDismiss()
            assertNull(model.overlay)

            model.onOpen(SignInMethod.Passkey(passkey))
            model.onRemove(SignInMethod.Passkey(passkey))
            model.onDismiss()
            assertEquals(SignInMethodsOverlay.Method(SignInMethod.Passkey(passkey)), model.overlay)
        }

    @Test
    fun aWrongCodeIsClearedAndSaysSo() =
        runTest {
            val model = model()
            model.addApp()
            repository.failure = problem(SignInMethodsProblemTypes.SECOND_FACTOR_FAILED, "wrong-code")

            model.onAddAuthenticatorAppConfirmed()

            val panel = assertIs<SignInMethodsOverlay.AddAuthenticatorApp>(model.overlay)
            assertTrue(panel.wrongCode)
            assertEquals("", panel.code)
            assertFalse(panel.adding)
            model.onAuthenticatorAppCodeChanged("1")
            assertFalse(assertIs<SignInMethodsOverlay.AddAuthenticatorApp>(model.overlay).wrongCode)
            assertTrue(notices.isEmpty())
        }

    @Test
    fun anExpiredSetupStartsAgainWithTheNameKept() =
        runTest {
            val model = model()
            model.addApp()
            model.onAuthenticatorAppNameChanged("Phone")
            repository.failure = problem(SignInMethodsProblemTypes.SECOND_FACTOR_FAILED, "enrolment-expired")

            model.onAddAuthenticatorAppConfirmed()
            val expired = assertIs<SignInMethodsOverlay.AddAuthenticatorApp>(model.overlay)
            assertTrue(expired.expired)
            assertEquals("", expired.code)

            repository.failure = null
            model.onRestartAuthenticatorApp()

            val restarted = assertIs<SignInMethodsOverlay.AddAuthenticatorApp>(model.overlay)
            assertFalse(restarted.expired)
            assertEquals("token-2", restarted.enrolment.enrolmentToken)
            assertEquals("Phone", restarted.name)
        }

    @Test
    fun theSetupExpiresWhenItsTimeIsUp() =
        runTest {
            val model = model()
            model.addApp()

            advanceTimeBy(15.minutes - 1.seconds)
            assertFalse(assertIs<SignInMethodsOverlay.AddAuthenticatorApp>(model.overlay).expired)
            advanceTimeBy(2.seconds)
            runCurrent()

            val panel = assertIs<SignInMethodsOverlay.AddAuthenticatorApp>(model.overlay)
            assertTrue(panel.expired)
            assertFalse(panel.canAdd)
        }

    @Test
    fun openInAuthenticatorAppHandsTheLinkOnOrSaysNoAppTakesIt() =
        runTest {
            val model = model()
            model.addApp()

            model.onOpenInAuthenticatorApp()
            appsOpenLinks = false
            model.onOpenInAuthenticatorApp()

            assertEquals(List(2) { FakeSignInMethodsRepository.enrolment(1).otpauthUri }, openedExternally)
            assertEquals(listOf<SignInMethodsNotice>(SignInMethodsNotice.NoAuthenticatorApp), notices)
        }

    @Test
    fun aShortPasswordIsRefusedHereAndABreachedOneByTheServer() =
        runTest {
            val model = model()
            model.onChangePassword()
            assertEquals(SignInMethodsOverlay.Password(setting = false), model.overlay)

            model.onSavePassword("short")
            assertEquals(setOf(PasswordRejection.TooShort), assertIs<SignInMethodsOverlay.Password>(model.overlay).rejections)
            assertTrue(repository.calls.isEmpty())

            repository.failure = problem(SignInMethodsProblemTypes.PASSWORD_REJECTED, "breached")
            model.onSavePassword("correct horse battery")
            val panel = assertIs<SignInMethodsOverlay.Password>(model.overlay)
            assertEquals(setOf(PasswordRejection.Breached), panel.rejections)
            assertFalse(panel.saving)

            model.onPasswordEdited()
            assertEquals(emptySet(), assertIs<SignInMethodsOverlay.Password>(model.overlay).rejections)
            assertTrue(notices.isEmpty())
        }

    @Test
    fun aMemberWithNoPasswordSetsOne() =
        runTest {
            val model = model(methods = anna.copy(hasPassword = false))
            model.onChangePassword()
            assertEquals(SignInMethodsOverlay.Password(setting = true), model.overlay)

            model.onSavePassword("correct horse battery")

            assertNull(model.overlay)
            assertEquals(listOf("password correct horse battery"), repository.calls)
            assertEquals(listOf<SignInMethodsNotice>(SignInMethodsNotice.PasswordChanged), notices)
            awaitProfileRead()
        }

    @Test
    fun theOnlyWayOfSigningInCantBeRemoved() =
        runTest {
            val model = model(methods = anna.copy(passkeys = emptyList(), authenticatorApps = emptyList(), secondFactorRequired = false))

            model.onRemove(SignInMethod.Password)

            assertNull(model.overlay)
        }

    @Test
    fun thePasswordIsRemovedAfterTheQuestion() =
        runTest {
            val model = model()
            model.onRemove(SignInMethod.Password)
            assertEquals(SignInMethodsOverlay.Confirm(SignInMethod.Password), model.overlay)

            model.onConfirmed()

            assertNull(model.overlay)
            assertEquals(listOf("remove password"), repository.calls)
            assertEquals(listOf<SignInMethodsNotice>(SignInMethodsNotice.PasswordRemoved), notices)
        }

    @Test
    fun aPasskeyIsRenamed() =
        runTest {
            val model = model()
            model.onRenamePasskey(passkey)
            model.onPasskeyNameChanged("  ")
            assertFalse(assertIs<SignInMethodsOverlay.RenamePasskey>(model.overlay).canSave)

            model.onPasskeyNameChanged("Work phone ")
            model.onSavePasskeyName()

            assertNull(model.overlay)
            assertEquals(listOf("rename pk-1 Work phone"), repository.calls)
            assertEquals(listOf<SignInMethodsNotice>(SignInMethodsNotice.PasskeyRenamed), notices)
        }

    @Test
    fun anAdminsLastSecondFactorRefusedByTheServerSaysWhy() =
        runTest {
            val model = model()
            model.onRemove(SignInMethod.Passkey(passkey))
            assertEquals(SignInMethodsOverlay.Confirm(SignInMethod.Passkey(passkey)), model.overlay)
            repository.failure = problem(SignInMethodsProblemTypes.LAST_SECOND_FACTOR)

            model.onConfirmed()

            assertNull(model.overlay)
            assertEquals(
                listOf<SignInMethodsNotice>(
                    SignInMethodsNotice.NotRemoved(SignInMethod.Passkey(passkey), SignInMethodsRefusal.LastSecondFactor),
                ),
                notices,
            )
            assertEquals(1, repository.refreshes)
        }

    @Test
    fun anAdminsLastSecondFactorIsntOffered() =
        runTest {
            val model = model(methods = anna.copy(passkeys = emptyList()))

            model.onRemove(SignInMethod.AuthenticatorApp(app))

            assertNull(model.overlay)
        }

    @Test
    fun removingTheLastAppOfAMemberWhoIsntAnAdminSaysTheSecondStepGoes() =
        runTest {
            val model = model(methods = anna.copy(passkeys = emptyList(), secondFactorRequired = false))

            model.onRemove(SignInMethod.AuthenticatorApp(app))
            assertEquals(SignInMethodsOverlay.Confirm(SignInMethod.AuthenticatorApp(app), turnsSecondStepOff = true), model.overlay)
            model.onConfirmed()

            assertEquals(listOf("remove totp-1"), repository.calls)
            assertEquals(listOf<SignInMethodsNotice>(SignInMethodsNotice.AuthenticatorAppRemoved), notices)
        }

    @Test
    fun theLastSignInMethodRefusedByTheServerSaysWhy() =
        runTest {
            val model = model(methods = anna.copy(linkedSignIns = listOf(googleLink)))
            model.onRemove(SignInMethod.LinkedAccount(googleLink))
            repository.failure = problem(SignInMethodsProblemTypes.LAST_SIGN_IN_METHOD)

            model.onConfirmed()

            assertEquals(
                listOf<SignInMethodsNotice>(
                    SignInMethodsNotice.NotRemoved(SignInMethod.LinkedAccount(googleLink), SignInMethodsRefusal.LastSignInMethod),
                ),
                notices,
            )
        }

    @Test
    fun cancellingConfirmItsYouLeavesTheQuestionAsItWas() =
        runTest {
            val model = model()
            model.onRemove(SignInMethod.Passkey(laptop))
            recentSignIn.answer = RecentSignInResult.Cancelled

            model.onConfirmed()

            assertEquals(SignInMethodsOverlay.Confirm(SignInMethod.Passkey(laptop)), model.overlay)
            assertTrue(repository.calls.isEmpty())
            assertTrue(notices.isEmpty())
        }

    @Test
    fun goingOnOnTheWebClosesThePanelAndReloadsOnReturn() =
        runTest {
            val model = model()
            model.onRenamePasskey(passkey)
            model.onPasskeyNameChanged("Work phone")
            recentSignIn.answer = RecentSignInResult.HandedOff

            model.onSavePasskeyName()
            assertNull(model.overlay)
            assertEquals(0, repository.refreshes)

            model.onResumed()
            assertEquals(1, repository.refreshes)
            model.onResumed()
            assertEquals(1, repository.refreshes)
        }

    @Test
    fun aPasskeyIsMadeInTheAppAndNamedInItsPanel() =
        runTest {
            val model = model()
            repository.inApp.value = true

            model.onAddPasskey("Passkey")
            assertEquals(SignInMethodsOverlay.AddPasskey(name = "Passkey"), model.overlay)
            model.onAddPasskeyNameChanged("  ")
            assertFalse(assertIs<SignInMethodsOverlay.AddPasskey>(model.overlay).canAdd)
            model.onAddPasskeyNameChanged("Work phone ")
            model.onCreatePasskey()

            assertNull(model.overlay)
            assertEquals(listOf("add passkey Work phone"), repository.calls)
            assertEquals(listOf<SignInMethodsNotice>(SignInMethodsNotice.PasskeyAdded), notices)
            assertEquals(listOf("/account/sign-in-methods"), recentSignIn.webPaths)
            assertTrue(opened.isEmpty())
            awaitProfileRead()
        }

    @Test
    fun theFirstPasskeyGoesOnToItsRecoveryCodes() =
        runTest {
            val model = model(methods = anna.copy(passkeys = emptyList(), authenticatorApps = emptyList()))
            repository.inApp.value = true
            repository.firstRecoveryCodes = FakeSignInMethodsRepository.CODES

            model.onAddPasskey("Passkey")
            model.onCreatePasskey()

            assertEquals(FakeSignInMethodsRepository.CODES, assertIs<SignInMethodsOverlay.RecoveryCodes>(model.overlay).codes)
            assertEquals(listOf<SignInMethodsNotice>(SignInMethodsNotice.PasskeyAdded), notices)
        }

    @Test
    fun closingThePasskeyPromptLeavesThePanelAsItWas() =
        runTest {
            val model = model()
            repository.inApp.value = true
            repository.passkeyPrompt = NativePasskeyResult.Cancelled

            model.onAddPasskey("Passkey")
            model.onCreatePasskey()

            assertEquals(SignInMethodsOverlay.AddPasskey(name = "Passkey"), model.overlay)
            assertTrue(repository.calls.isEmpty())
            assertTrue(notices.isEmpty())
            assertTrue(opened.isEmpty())
            model.onDismiss()
            assertNull(model.overlay)
        }

    @Test
    fun thePanelStaysWhileThePasskeyIsMade() =
        runTest {
            val model = model()
            repository.inApp.value = true
            model.onAddPasskey("Passkey")
            val prompt = CompletableDeferred<Unit>()
            repository.passkeyPromptOpen = prompt

            model.onCreatePasskey()
            val adding = assertIs<SignInMethodsOverlay.AddPasskey>(model.overlay)
            assertTrue(adding.adding)
            assertFalse(adding.canAdd)
            model.onDismiss()
            assertEquals(adding, model.overlay)

            prompt.complete(Unit)
            runCurrent()
            assertNull(model.overlay)
            assertEquals(listOf<SignInMethodsNotice>(SignInMethodsNotice.PasskeyAdded), notices)
        }

    @Test
    fun cancellingConfirmItsYouLeavesThePasskeyPanelAsItWas() =
        runTest {
            val model = model()
            repository.inApp.value = true
            model.onAddPasskey("Passkey")
            recentSignIn.answer = RecentSignInResult.Cancelled

            model.onCreatePasskey()

            assertEquals(SignInMethodsOverlay.AddPasskey(name = "Passkey"), model.overlay)
            assertTrue(repository.calls.isEmpty())
        }

    @Test
    fun aPasskeyThePhoneCantMakeIsAddedOnTheWebInstead() =
        runTest {
            val model = model()
            repository.inApp.value = true
            repository.passkeyPrompt = NativePasskeyResult.HandOff

            model.onAddPasskey("Passkey")
            model.onCreatePasskey()

            assertNull(model.overlay)
            assertEquals(listOf("https://home.example/account/sign-in-methods"), opened)
            assertTrue(notices.isEmpty())
            model.onResumed()
            assertEquals(1, repository.refreshes)
        }

    @Test
    fun aPasskeyTheServerRefusesLeavesThePanelWithASnackbar() =
        runTest {
            val model = model()
            repository.inApp.value = true
            model.onAddPasskey("Passkey")
            val refused = problem("/problems/passkey-failed")
            repository.failure = refused

            model.onCreatePasskey()

            assertEquals(SignInMethodsOverlay.AddPasskey(name = "Passkey"), model.overlay)
            assertEquals(listOf<SignInMethodsNotice>(SignInMethodsNotice.Failed(refused)), notices)
        }

    @Test
    fun passkeysAndProvidersAreAddedOnTheWeb() =
        runTest {
            val model = model()

            model.onAddPasskey("Passkey")
            assertNull(model.overlay)
            model.onLinkProvider()
            model.onSetUpProvider()

            assertEquals(
                listOf(
                    "https://home.example/account/sign-in-methods",
                    "https://home.example/account/sign-in-methods",
                    "https://home.example/settings/sign-in",
                ),
                opened,
            )
            model.onResumed()
            assertEquals(1, repository.refreshes)
        }

    @Test
    fun theProvidersToLinkLeaveOutThoseLinked() =
        runTest {
            val github = SsoProvider("github", SsoProviderKind.GitHub, "GitHub")
            val model = model(methods = anna.copy(linkedSignIns = listOf(googleLink)))
            repository.providerState.value = LoadState.Content(listOf(google, github), FakeSignInMethodsRepository.LOADED_AT)

            assertEquals(listOf(github), model.uiState.value.providersToLink)
            assertFalse(model.uiState.value.noProvider)
        }

    @Test
    fun withNoProviderAndNothingLinkedItSaysWhereTheyComeFrom() =
        runTest {
            val model = model()

            assertTrue(model.uiState.value.noProvider)
            assertTrue(model.uiState.value.isAdmin)
        }

    @Test
    fun theSecondStepBannerGoesOnceTheSessionSaysSo() =
        runTest {
            val model = model(secondFactorEnrolmentRequired = true)
            assertEquals(SecondStepBanner.AddSecondStep, model.uiState.value.banner)
            fixture.secondFactorEnrolmentRequired = false

            model.addApp()
            model.onAddAuthenticatorAppConfirmed()

            withContext(Dispatchers.Default) { withTimeout(5_000) { model.uiState.first { it.banner == null } } }
        }

    @Test
    fun theRecoveryCodesBannerMakesThemAtOnce() =
        runTest {
            val model = model(recoveryCodesRequired = true)
            assertEquals(SecondStepBanner.SaveRecoveryCodes, model.uiState.value.banner)
            fixture.recoveryCodesRequired = false

            model.onSaveRecoveryCodes()

            assertEquals(FakeSignInMethodsRepository.CODES, assertIs<SignInMethodsOverlay.RecoveryCodes>(model.overlay).codes)
            assertEquals(listOf("new codes"), repository.calls)
            withContext(Dispatchers.Default) { withTimeout(5_000) { model.uiState.first { it.banner == null } } }
        }
}
