package com.nothomealone.settings.signinmethods.ui

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.platform.ClipEntry
import androidx.compose.ui.platform.Clipboard
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.platform.NativeClipboard
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.pressKey
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.SystemBack
import com.nothomealone.platform.JvmTextSharer
import com.nothomealone.settings.signinmethods.data.TOTP_CODE_LENGTH
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import java.awt.datatransfer.DataFlavor
import java.awt.datatransfer.StringSelection
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** The sheets and the dialog over Sign-in methods (13.2–13.13), driven as the ViewModel drives them. */
@OptIn(ExperimentalTestApi::class)
class SignInMethodsSheetsTest {
    private val events = mutableListOf<String>()
    private val sharer = JvmTextSharer()
    private val clipboard = RecordingClipboard()
    private val back = SystemBack()
    private var overlay: SignInMethodsOverlay? by mutableStateOf(null)

    private fun button(text: String): SemanticsMatcher = hasText(text) and hasRole(Role.Button)

    /** The host over [shown], with what the ViewModel would do with each edit and close. */
    private fun ComposeUiTest.show(shown: SignInMethodsOverlay) {
        overlay = shown
        setContent {
            back.Provide {
                CompositionLocalProvider(LocalClipboard provides clipboard) {
                    NhaTheme {
                        SignInMethodsOverlayHost(
                            overlay = overlay,
                            actions =
                                SignInMethodsOverlayActions(
                                    onAuthenticatorAppCodeChanged = { code ->
                                        overlay =
                                            (overlay as SignInMethodsOverlay.AddAuthenticatorApp).copy(
                                                code = code.filter(Char::isDigit).take(TOTP_CODE_LENGTH),
                                            )
                                    },
                                    onAddAuthenticatorApp = { events += "add" },
                                    onRestartAuthenticatorApp = { events += "restart" },
                                    onAddPasskeyNameChanged = { name ->
                                        overlay = (overlay as SignInMethodsOverlay.AddPasskey).copy(name = name)
                                    },
                                    onCreatePasskey = { events += "create ${(overlay as SignInMethodsOverlay.AddPasskey).name}" },
                                    onRecoveryCodesSavedChanged = { saved ->
                                        overlay = (overlay as SignInMethodsOverlay.RecoveryCodes).copy(saved = saved)
                                    },
                                    onDismiss = {
                                        val codes = overlay as? SignInMethodsOverlay.RecoveryCodes
                                        if (codes != null && !codes.canDismiss) {
                                            events += "kept"
                                            false
                                        } else {
                                            events += "dismissed"
                                            overlay = null
                                            true
                                        }
                                    },
                                ),
                            textSharer = sharer,
                        )
                    }
                }
            }
        }
        waitFor(hasText(titleOf(shown)))
        waitForIdle()
    }

    private fun titleOf(shown: SignInMethodsOverlay) =
        when (shown) {
            is SignInMethodsOverlay.RecoveryCodes -> "Save your recovery codes"
            is SignInMethodsOverlay.AddPasskey -> "Add a passkey"
            else -> "Add an authenticator app"
        }

    @Test
    fun addAppIsOnOnlyOnceTheCodeHoldsSixDigits() =
        runComposeUiTest {
            show(SignInMethodsOverlayStates.addApp.copy(code = ""))
            val code = onNode(hasTestTag("authenticator-app-code"))

            onNode(button("Add app")).assertIsNotEnabled()
            code.performTextInput("12345")
            waitForIdle()
            onNode(button("Add app")).assertIsNotEnabled()
            code.performTextInput("x")
            waitForIdle()
            assertEquals("12345", (overlay as SignInMethodsOverlay.AddAuthenticatorApp).code)
            onNode(button("Add app")).assertIsNotEnabled()
            code.performTextInput("6")
            waitForIdle()
            onNode(button("Add app")).assertIsEnabled().performClick()

            assertEquals(listOf("add"), events)
        }

    @Test
    fun aWrongCodeSaysSoUnderTheField() =
        runComposeUiTest {
            show(SignInMethodsOverlayStates.addApp.copy(code = "", wrongCode = true))

            onNode(
                hasText("That code is wrong. Check that the app's time is right and enter the code it shows now."),
                useUnmergedTree = true,
            ).assertExists()
        }

    @Test
    fun anExpiredSetupOffersToStartAgain() =
        runComposeUiTest {
            show(SignInMethodsOverlayStates.expired)

            onNode(hasText("This QR code expired. Start again to get a new one."), useUnmergedTree = true).assertExists()
            onNode(hasTestTag("authenticator-app-code")).assertDoesNotExist()
            onNode(button("Add app")).assertDoesNotExist()
            onNode(button("Start again")).performClick()

            assertEquals(listOf("restart"), events)
        }

    @Test
    fun aNewPasskeyIsNamedThenCreated() =
        runComposeUiTest {
            show(SignInMethodsOverlay.AddPasskey(name = "Passkey"))

            onNode(hasText("Your device asks for your fingerprint, face or screen lock."), useUnmergedTree = true).assertExists()
            onNode(hasTestTag("add-passkey-name")).assertIsFocused().performTextReplacement("  ")
            waitForIdle()
            onNode(button("Create passkey")).assertIsNotEnabled()
            onNode(hasTestTag("add-passkey-name")).performTextReplacement("Work phone")
            waitForIdle()
            onNode(button("Create passkey")).assertIsEnabled().performClick()

            assertEquals(listOf("create Work phone"), events)
        }

    @Test
    fun whileThePromptIsOpenTheSheetWaitsForTheDevice() =
        runComposeUiTest {
            show(SignInMethodsOverlay.AddPasskey(name = "Passkey", adding = true))

            onNode(button("Waiting for your device…")).assertIsNotEnabled()
            onNode(button("Create passkey")).assertDoesNotExist()
            onNode(button("Cancel")).assertIsNotEnabled()
            runOnUiThread { back.press() }
            waitForIdle()

            onNode(hasText("Add a passkey")).assertExists()
            assertTrue("dismissed" !in events)
        }

    @Test
    fun theCodesSheetIgnoresBackUntilTheyAreTicked() =
        runComposeUiTest {
            show(SignInMethodsOverlay.RecoveryCodes(SignInMethodsOverlayStates.codes))

            runOnUiThread { back.press() }
            waitForIdle()
            onNode(hasText("Save your recovery codes")).performKeyInput { pressKey(Key.Escape) }
            waitForIdle()

            onNode(hasText("Save your recovery codes")).assertExists()
            onNode(button("Done")).assertIsNotEnabled()
            assertTrue("dismissed" !in events)

            onNode(hasText("I saved my recovery codes")).performClick()
            waitForIdle()
            onNode(button("Done")).assertIsEnabled()
            runOnUiThread { back.press() }
            waitUntil(timeoutMillis = 5_000) { onAllNodes(hasText("Save your recovery codes")).fetchSemanticsNodes().isEmpty() }

            assertEquals(listOf("dismissed"), events)
        }

    @Test
    fun copyAllAndShareHandOverTheCodesOnePerLine() =
        runComposeUiTest {
            show(SignInMethodsOverlay.RecoveryCodes(SignInMethodsOverlayStates.codes))
            val text = SignInMethodsOverlayStates.codes.joinToString("\n")

            onNode(hasTestTag("recovery-codes-copy")).performClick()
            waitFor(button("Copied"))
            onNode(hasTestTag("recovery-codes-share")).performClick()
            waitForIdle()

            assertEquals(listOf(text), clipboard.copied)
            assertEquals(listOf(text), sharer.shared)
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
