package com.nothomealone.settings.signinmethods.ui

import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.profile.SignedInFixture
import com.nothomealone.settings.signinmethods.data.RecoveryCodesState
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import io.ktor.http.Headers
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import java.nio.file.Files
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlin.time.Clock

/** Sign-in methods (13.1–13.10) on its content with fixed states, seen on 16 December 2026 in Warsaw. */
@OptIn(ExperimentalTestApi::class)
class SignInMethodsScreenTest {
    private val events = mutableListOf<String>()

    private val actions =
        SignInMethodsActions(
            onRefresh = { events += "refresh" },
            onAddAuthenticatorApp = { events += "add app $it" },
            onRemoveAuthenticatorApp = { events += "remove ${it.name}" },
            onMakeNewRecoveryCodes = { events += "new codes" },
            onSaveRecoveryCodes = { events += "save codes" },
            onChangePassword = { events += "change password" },
            onRemovePassword = { events += "remove password" },
            onOpenPasskey = { events += "open ${it.name}" },
            onAddPasskey = { events += "add passkey $it" },
            onLinkProvider = { events += "link ${it.name}" },
            onSetUpProvider = { events += "set up provider" },
            onUnlink = { events += "unlink ${it.providerName}" },
        )

    private fun ComposeUiTest.show(uiState: SignInMethodsUiState) {
        setContent {
            NhaTheme {
                SignInMethodsContent(
                    uiState = uiState,
                    actions = actions,
                    snackbar = rememberSnackbarHostState(),
                    now = SignInMethodsStates.now,
                    timeZone = SignInMethodsStates.timeZone,
                )
            }
        }
        waitForIdle()
    }

    private fun button(text: String) = hasText(text) and hasRole(Role.Button)

    private fun ComposeUiTest.click(matcher: SemanticsMatcher) {
        onNode(matcher).performScrollTo().performClick()
        waitForIdle()
    }

    // Its position, unclipped: the last cards are below the screen's edge.
    private fun ComposeUiTest.top(matcher: SemanticsMatcher): Float =
        onNode(matcher, useUnmergedTree = true)
            .fetchSemanticsNode()
            .positionInRoot.y

    @Test
    fun theCardsFollowTheWebsOrder() =
        runComposeUiTest {
            show(SignInMethodsStates.loaded())

            val tops =
                listOf("Password", "Passkeys", "Linked sign-ins", "Authenticator apps", "Recovery codes")
                    .map { top(hasText(it) and isHeading()) }
            assertEquals(tops.sorted(), tops)
            listOf(
                "Added 12 December · last used today",
                "Added 3 November · last used 14 December",
                "anna.nowak@gmail.com",
                "Linked 2 November · last used 10 December",
                "8 of 10 left",
            ).forEach { onNode(hasText(it), useUnmergedTree = true).assertExists() }
        }

    @Test
    fun theHandOffsCallTheirActions() =
        runComposeUiTest {
            show(SignInMethodsStates.loaded())

            click(button("Add passkey"))
            click(button("Link GitHub"))
            click(button("Pixel 8"))
            click(button("Add app"))
            click(button("Make new codes"))

            assertEquals(listOf("add passkey Passkey", "link GitHub", "open Pixel 8", "add app Authenticator app", "new codes"), events)
        }

    @Test
    fun anAdminWithNoProviderSetsOneUpOnTheWeb() =
        runComposeUiTest {
            show(SignInMethodsStates.noProvider())

            onNode(hasText("No sign-in providers yet"), useUnmergedTree = true).assertExists()
            click(button("Set up a provider"))

            assertEquals(listOf("set up provider"), events)
        }

    @Test
    fun anyoneElseIsToldToAskAnAdmin() =
        runComposeUiTest {
            show(SignInMethodsStates.noProvider(isAdmin = false))

            onNode(
                hasText("Ask an admin to set up Google or another provider. Then you can link it here and sign in with it."),
                useUnmergedTree = true,
            ).assertExists()
            onNode(button("Set up a provider")).assertDoesNotExist()
        }

    @Test
    fun thePasswordCantBeRemovedWhileItIsTheOnlyWayIn() =
        runComposeUiTest {
            show(SignInMethodsStates.loaded(methods = SignInMethodsStates.tomek, providersToLink = emptyList()))

            onNode(hasContentDescription("Remove password")).assertDoesNotExist()
            onNode(
                hasText("Your password is your only way of signing in, so it can't be removed."),
                useUnmergedTree = true,
            ).assertExists()
            click(button("Change password"))
            assertEquals(listOf("change password"), events)
        }

    @Test
    fun thePasswordGoesWhileAnotherWayStays() =
        runComposeUiTest {
            show(SignInMethodsStates.loaded())

            onNode(hasContentDescription("Remove password")).performScrollTo().performClick()

            assertEquals(listOf("remove password"), events)
        }

    @Test
    fun anAdminsLastSecondStepAndTheOnlyLinkStay() =
        runComposeUiTest {
            val onlyGoogle =
                SignInMethodsStates.anna.copy(
                    hasPassword = false,
                    passkeys = emptyList(),
                    linkedSignIns = listOf(SignInMethodsStates.google),
                )
            show(SignInMethodsStates.loaded(methods = onlyGoogle, providersToLink = emptyList()))

            onNode(button("Unlink")).performScrollTo().assertIsNotEnabled()
            onNode(hasContentDescription("Remove Aegis")).performScrollTo().assertIsNotEnabled()
            listOf(
                "This is your only way of signing in, so it can't be unlinked. Set a password or link another sign-in first.",
                "As an admin, you must keep at least one passkey or authenticator app. Add another before removing this one.",
            ).forEach { onNode(hasText(it), useUnmergedTree = true).assertExists() }
        }

    @Test
    fun anotherSignInCanBeUnlinked() =
        runComposeUiTest {
            show(SignInMethodsStates.loaded())

            onNode(button("Unlink")).performScrollTo().assertIsEnabled().performClick()

            assertEquals(listOf("unlink Google"), events)
        }

    @Test
    fun fewCodesLeftWarn() =
        runComposeUiTest {
            show(SignInMethodsStates.loaded(methods = SignInMethodsStates.anna.copy(recoveryCodes = RecoveryCodesState.Available(3))))

            onNode(hasText("You're running out of recovery codes. Make new ones and save them."), useUnmergedTree = true).assertExists()
        }

    @Test
    fun theAlertAddsASecondStepHere() =
        runComposeUiTest {
            show(
                SignInMethodsStates.loaded(
                    methods = SignInMethodsStates.tomek,
                    providersToLink = emptyList(),
                    banner = SecondStepBanner.AddSecondStep,
                ),
            )

            click(button("Add a passkey or app"))

            assertEquals(listOf("add app Authenticator app"), events)
        }

    @Test
    fun theOtherAlertSavesTheCodes() =
        runComposeUiTest {
            show(SignInMethodsStates.loaded(banner = SecondStepBanner.SaveRecoveryCodes))

            click(button("Save your recovery codes"))

            assertEquals(listOf("save codes"), events)
        }

    @Test
    fun aFailedLoadSaysSoAndTriesAgain() =
        runComposeUiTest {
            val refused = ApiProblemException(ApiProblem(type = "about:blank", title = "Refused", status = 500), Headers.Empty)
            show(SignInMethodsUiState(methods = LoadState.Error(refused)))

            onNode(hasText("Couldn't load your sign-in methods."), useUnmergedTree = true).assertExists()
            click(button("Try again"))
            waitFor(hasText("Try again"))

            assertEquals(listOf("refresh"), events)
        }

    @Test
    fun theHandOffsOpenTheWebPagesThroughTheViewModel() =
        runComposeUiTest {
            val opened = mutableListOf<String>()
            val browser =
                object : BrowserLauncher {
                    override fun openInTab(url: String): Boolean {
                        opened += url
                        return true
                    }

                    override fun openExternally(url: String): Boolean = true
                }
            val directory = Files.createTempDirectory("sign-in-methods-screen-test")
            val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
            try {
                val repository = FakeSignInMethodsRepository(SignInMethodsStates.anna.copy(linkedSignIns = emptyList()))
                repository.providerState.value = LoadState.Content(listOf(SignInMethodsStates.github), SignInMethodsStates.now)
                val fixture = SignedInFixture(scope, directory)
                runBlocking { fixture.signIn() }
                val model = SignInMethodsViewModel(repository, fixture.auth, FakeRecentSignIn(), browser, Clock.System)
                setContent {
                    NhaTheme {
                        val uiState by model.uiState.collectAsState()
                        SignInMethodsContent(
                            uiState = uiState,
                            actions = model.screenActions(onBack = {}),
                            snackbar = rememberSnackbarHostState(),
                            now = SignInMethodsStates.now,
                            timeZone = SignInMethodsStates.timeZone,
                        )
                    }
                }
                waitFor(button("Link GitHub"))

                click(button("Add passkey"))
                click(button("Link GitHub"))
                repository.providerState.value = LoadState.Content(emptyList(), SignInMethodsStates.now)
                waitFor(button("Set up a provider"))
                click(button("Set up a provider"))

                val origin = fixture.server.origin
                assertEquals(
                    listOf("$origin/account/sign-in-methods", "$origin/account/sign-in-methods", "$origin/settings/sign-in"),
                    opened,
                )
                assertTrue(origin.startsWith("https://"))
            } finally {
                scope.cancel()
                directory.toFile().deleteRecursively()
            }
        }
}
