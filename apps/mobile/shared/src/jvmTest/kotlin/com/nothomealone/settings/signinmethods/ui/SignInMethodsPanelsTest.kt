package com.nothomealone.settings.signinmethods.ui

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.platform.ClipEntry
import androidx.compose.ui.platform.Clipboard
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.platform.NativeClipboard
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.error
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.v2.runComposeUiTest
import androidx.datastore.preferences.core.edit
import com.nothomealone.SystemBack
import com.nothomealone.clickOnUiThread
import com.nothomealone.settings.signinmethods.data.SignInMethods
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import java.awt.datatransfer.DataFlavor
import java.awt.datatransfer.StringSelection
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** What opens from the dock of Sign-in methods, driven as the ViewModel drives it. */
@OptIn(ExperimentalTestApi::class)
class SignInMethodsPanelsTest {
    private val events = mutableListOf<String>()
    private val clipboard = RecordingClipboard()
    private val back = SystemBack()
    private var uiState by mutableStateOf(SignInMethodsStates.loaded())

    private val actions =
        SignInMethodsActions(
            onRemove = { events += "remove" },
            onConfirmed = { events += "confirmed" },
            onDismiss = {
                events += "dismiss"
                uiState = uiState.copy(overlay = null)
            },
            onOpen = { method ->
                events += "open"
                uiState = uiState.copy(overlay = SignInMethodsOverlay.Method(method))
            },
            onRenamePasskey = { events += "rename" },
            onAddPasskeyNameChanged = { name -> change<SignInMethodsOverlay.AddPasskey> { it.copy(name = name) } },
            onCreatePasskey = { events += "create" },
            onSavePassword = { events += "save $it" },
            onAuthenticatorAppCodeChanged = { code ->
                change<SignInMethodsOverlay.AddAuthenticatorApp> { it.copy(code = code.filter(Char::isDigit), wrongCode = false) }
            },
            onAddAuthenticatorAppConfirmed = { events += "add" },
            onRestartAuthenticatorApp = { events += "restart" },
            onMakeNewRecoveryCodes = { events += "new codes" },
            onShareCodes = { events += "share $it" },
            onRecoveryCodesSaved = { events += "saved" },
        )

    private inline fun <reified T : SignInMethodsOverlay> change(edit: (T) -> T) {
        uiState = uiState.copy(overlay = edit(uiState.overlay as T))
    }

    private fun button(text: String): SemanticsMatcher = hasText(text) and hasRole(Role.Button)

    private fun ComposeUiTest.show(
        overlay: SignInMethodsOverlay,
        methods: SignInMethods = SignInMethodsStates.anna,
    ) {
        uiState = SignInMethodsStates.loaded(methods).copy(overlay = overlay)
        setContent {
            back.Provide {
                CompositionLocalProvider(LocalClipboard provides clipboard) {
                    NhaTheme { SignInMethodsContent(uiState, actions, rememberSnackbarHostState(), SignInMethodsStates.clock) }
                }
            }
        }
        waitForIdle()
    }

    @Test
    fun aPasskeyIsRenamedOrRemoved() =
        runComposeUiTest {
            show(SignInMethodsOverlay.Method(SignInMethod.Passkey(SignInMethodsStates.pixel)))

            onNode(hasText("Passkey · added 12 December")).assertExists()
            // Each opens once the passkey's panel closed, over it again, so Back returns there.
            clickOnUiThread(button("Rename"))
            waitUntil { "rename" in events }
            clickOnUiThread(button("Remove the passkey"))
            waitUntil { "remove" in events }
            assertEquals(listOf("dismiss", "open", "rename", "dismiss", "open", "remove"), events)

            uiState = uiState.copy(overlay = SignInMethodsOverlay.Confirm(SignInMethod.Passkey(SignInMethodsStates.pixel)))
            waitFor(hasText("Remove Pixel 8?"))
            clickOnUiThread(button("Remove the passkey"))
            assertEquals("confirmed", events.last())
        }

    @Test
    fun whatMustStaySaysWhy() =
        runComposeUiTest {
            show(SignInMethodsOverlay.Method(SignInMethod.Password), SignInMethodsStates.tomek)

            onNode(hasText("Your password is your only way of signing in, so it can't be removed.")).assertExists()
            onNode(button("Remove the password")).assertDoesNotExist()
            onNode(button("Change the password")).assertExists()

            uiState =
                SignInMethodsStates
                    .loaded(SignInMethodsStates.anna.copy(passkeys = emptyList()))
                    .copy(overlay = SignInMethodsOverlay.Method(SignInMethod.AuthenticatorApp(SignInMethodsStates.aegis)))
            waitFor(hasText("As an admin, you must keep at least one passkey or authenticator app. Add another before removing this one."))
            onNode(button("Remove the app")).assertDoesNotExist()
        }

    @Test
    fun theAppIsAddedOnceTheCodeHoldsSixDigits() =
        runComposeUiTest {
            show(SignInMethodsOverlayStates.enteringCode.copy(code = "", wrongCode = true))
            val code = hasSetTextAction() and hasContentDescription("Code from the app")

            onNode(hasText("That code is wrong. Check that the app's time is right and enter the code it shows now.")).assertExists()
            onNode(code).performTextInput("123 45")
            waitForIdle()
            onNode(button("Add the app")).assertIsNotEnabled()
            onNode(code).performTextInput("6")
            waitForIdle()
            clickOnUiThread(button("Add the app"))
            assertEquals(listOf("add"), events)

            uiState = uiState.copy(overlay = SignInMethodsOverlayStates.expired)
            waitFor(hasText("This QR code expired. Start again to get a new one."))
            clickOnUiThread(button("Start again"))
            assertEquals("restart", events.last())
        }

    @Test
    fun aNewPasskeyIsNamedThenMadeWhileThePanelWaits() =
        runComposeUiTest {
            show(SignInMethodsOverlay.AddPasskey(name = "Passkey"))
            val name = hasSetTextAction() and hasContentDescription("Name")

            onNode(name).performTextReplacement("  ")
            waitForIdle()
            onNode(button("Make the passkey")).assertIsNotEnabled()
            onNode(name).performTextReplacement("Work phone")
            waitForIdle()
            clickOnUiThread(button("Make the passkey"))
            assertEquals(listOf("create"), events)

            change<SignInMethodsOverlay.AddPasskey> { it.copy(adding = true) }
            waitForIdle()
            onNode(button("Waiting for your device…")).assertIsNotEnabled()
        }

    @Test
    fun aTypedPasswordIsSavedAndClosingAsksFirst() =
        runComposeUiTest {
            show(SignInMethodsOverlay.Password(setting = false))

            onNode(hasSetTextAction()).performTextInput("correct horse battery")
            waitForIdle()
            clickOnUiThread(button("Save the password"))
            assertEquals(listOf("save correct horse battery"), events)

            clickOnUiThread(hasContentDescription("Close"))
            waitFor(button("Discard the changes"))
            clickOnUiThread(button("Discard the changes"))
            assertEquals("dismiss", events.last())
        }

    @Test
    fun theCodesAreCopiedAndSharedAndOnlyTheirButtonClosesThem() =
        runComposeUiTest {
            show(SignInMethodsOverlay.RecoveryCodes(SignInMethodsOverlayStates.codes))
            val text = SignInMethodsOverlayStates.codes.joinToString("\n")

            clickOnUiThread(button("Copy all"))
            waitFor(button("Copied"))
            clickOnUiThread(button("Share"))
            assertEquals(listOf(text), clipboard.copied)
            assertEquals(listOf("share $text"), events)

            runOnUiThread { back.press() }
            waitForIdle()
            onNode(hasContentDescription("Close")).assertDoesNotExist()
            onNode(hasText("Save your recovery codes")).assertExists()
            clickOnUiThread(button("I've saved the codes"))
            assertEquals("saved", events.last())
            assertTrue("dismiss" !in events)
        }

    /** The clipboard, which keeps each text copied. */
    @OptIn(ExperimentalComposeUiApi::class)
    private class RecordingClipboard : Clipboard {
        val copied = mutableListOf<String>()

        override suspend fun getClipEntry(): ClipEntry? = null

        override suspend fun setClipEntry(clipEntry: ClipEntry?) {
            val selection = clipEntry?.nativeClipEntry as StringSelection
            copied += selection.getTransferData(DataFlavor.stringFlavor) as String
        }

        @Suppress("OVERRIDE_DEPRECATION")
        override val nativeClipboard: NativeClipboard get() = error("The tests have no system clipboard")
    }
}
