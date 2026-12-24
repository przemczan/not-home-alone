package com.nothomealone.settings.signinmethods.ui

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.clickOnUiThread
import com.nothomealone.data.cache.LoadState
import com.nothomealone.settings.signinmethods.data.RecoveryCodesState
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test
import kotlin.test.assertEquals

/** The list of ways to sign in and what adding one offers, on its content with fixed states, seen on 16 December 2026 in Warsaw. */
@OptIn(ExperimentalTestApi::class)
class SignInMethodsScreenTest {
    private val events = mutableListOf<String>()
    private var uiState by mutableStateOf(SignInMethodsUiState())

    private val actions =
        SignInMethodsActions(
            onRefresh = { events += "refresh" },
            onAddMethod = { events += "add" },
            onOpen = { events += "open $it" },
            onAddAuthenticatorApp = { events += "add app $it" },
            onOpenRecoveryCodes = { events += "codes" },
            onSaveRecoveryCodes = { events += "save codes" },
            onChangePassword = { events += "password" },
            onAddPasskey = { events += "add passkey $it" },
            onLinkProvider = { events += "link ${it.name}" },
            onSetUpProvider = { events += "set up provider" },
            onDismiss = { uiState = uiState.copy(overlay = null) },
        )

    private fun ComposeUiTest.show(shown: SignInMethodsUiState) {
        uiState = shown
        setContent {
            NhaTheme { SignInMethodsContent(uiState, actions, rememberSnackbarHostState(), SignInMethodsStates.clock) }
        }
        waitForIdle()
    }

    private fun button(text: String) = hasText(text) and hasRole(Role.Button)

    private fun ComposeUiTest.click(matcher: SemanticsMatcher) {
        clickOnUiThread(matcher)
        waitForIdle()
    }

    @Test
    fun eachWayIsUnderItsSectionAndOpens() =
        runComposeUiTest {
            show(SignInMethodsStates.loaded())

            onNode(hasText("4 ways to sign in")).assertExists()
            listOf(
                "Pixel 8" to "Used today",
                "Laptop" to "Used 14 December",
                "Password" to "With your username",
                "Google" to "anna.nowak@gmail.com",
                "Aegis" to "Used 10 December",
                "Recovery codes" to "8 of 10 left",
            ).forEach { (name, about) -> onNode(button(name) and hasText(about)).assertExists() }

            click(button("Google"))
            click(button("Recovery codes"))
            click(button("Add a way to sign in"))
            assertEquals(listOf("open ${SignInMethod.LinkedAccount(SignInMethodsStates.google)}", "codes", "add"), events)
        }

    @Test
    fun oneWithOnlyAPasswordIsOfferedAPasskeyAndTheOtherWays() =
        runComposeUiTest {
            show(SignInMethodsStates.loaded(methods = SignInMethodsStates.tomek, providersToLink = emptyList()))

            onNode(hasText("Only your password")).assertExists()
            click(button("Add a passkey"))
            click(hasContentDescription("Add another way to sign in"))

            assertEquals(listOf("add passkey Passkey", "add"), events)
        }

    @Test
    fun whatNeedsDoingComesFirst() =
        runComposeUiTest {
            var uiState by mutableStateOf(SignInMethodsStates.loaded(banner = SecondStepBanner.AddSecondStep))
            setContent {
                NhaTheme { SignInMethodsContent(uiState, actions, rememberSnackbarHostState(), SignInMethodsStates.clock) }
            }
            click(hasText("Add a second step") and hasClickAction())

            uiState = SignInMethodsStates.loaded(banner = SecondStepBanner.SaveRecoveryCodes)
            waitForIdle()
            click(hasText("Finish your second step") and hasClickAction())

            uiState = SignInMethodsStates.loaded(methods = SignInMethodsStates.anna.copy(recoveryCodes = RecoveryCodesState.Available(3)))
            waitForIdle()
            click(hasText("Few recovery codes left") and hasClickAction())

            assertEquals(listOf("add", "save codes", "codes"), events)
        }

    @Test
    fun addingOffersEveryWayTheMemberDoesNotHave() =
        runComposeUiTest {
            show(
                SignInMethodsStates
                    .loaded(methods = SignInMethodsStates.anna.copy(hasPassword = false))
                    .copy(overlay = SignInMethodsOverlay.AddMethod),
            )

            // Each closes the panel first, so it is opened again for the next.
            listOf("Add a passkey", "Set a password", "Authenticator app", "GitHub account").forEach { way ->
                uiState = uiState.copy(overlay = SignInMethodsOverlay.AddMethod)
                waitForIdle()
                click(button(way))
            }

            // What opens in the app does so over the ways to add, so Back returns to them.
            assertEquals(
                listOf("add", "add passkey Passkey", "add", "password", "add app Authenticator app", "link GitHub"),
                events,
            )
        }

    @Test
    fun withNoProviderAnAdminSetsOneUpAndAnyoneElseAsksThem() =
        runComposeUiTest {
            show(SignInMethodsStates.noProvider().copy(overlay = SignInMethodsOverlay.AddMethod))
            click(button("Set up a provider"))
            assertEquals(listOf("set up provider"), events)

            uiState = SignInMethodsStates.noProvider(isAdmin = false).copy(overlay = SignInMethodsOverlay.AddMethod)
            waitForIdle()
            onNode(button("Set up a provider")).assertDoesNotExist()
            onNode(
                hasText("Ask an admin to set up Google or another provider. Then you can link it here and sign in with it."),
            ).assertExists()
        }

    @Test
    fun aFailedLoadSaysSoAndTriesAgain() =
        runComposeUiTest {
            show(SignInMethodsUiState(methods = LoadState.Error(IllegalStateException())))

            onNode(hasText("Your sign-in methods didn't load")).assertExists()
            click(button("Try again"))

            assertEquals(listOf("refresh"), events)
        }
}
