package com.nothomealone.settings.signinmethods.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import coil3.ImageLoader
import coil3.PlatformContext
import coil3.SingletonImageLoader
import coil3.annotation.DelicateCoilApi
import coil3.request.ImageRequest
import coil3.request.SuccessResult
import coil3.svg.SvgDecoder
import com.composeunstyled.Text
import com.nothomealone.platform.JvmTextSharer
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlinx.coroutines.runBlocking
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * The sheets and dialogs over Sign-in methods in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/<design number>-<name>-<light|dark>.png`, over the page's top bar and intro.
 */
@OptIn(ExperimentalTestApi::class)
class SignInMethodsSheetsScreenshotTest {
    private val scenes: Map<String, SignInMethodsOverlay> =
        mapOf(
            "13.2-add-authenticator-app" to SignInMethodsOverlayStates.addApp,
            "13.3-save-recovery-codes" to SignInMethodsOverlay.RecoveryCodes(SignInMethodsOverlayStates.codes, saved = true),
            "13.5-change-password" to SignInMethodsOverlay.Password(setting = false),
            "13.10-make-new-recovery-codes" to SignInMethodsOverlay.Confirm(ConfirmTarget.NewRecoveryCodes),
            "13.11-rename-passkey" to SignInMethodsOverlay.Passkey(SignInMethodsOverlayStates.pixel, name = "Pixel 8"),
            "13.12-remove-passkey" to SignInMethodsOverlay.Confirm(ConfirmTarget.Passkey(SignInMethodsOverlayStates.pixel)),
            "13.13-authenticator-setup-expired" to SignInMethodsOverlayStates.expired,
            "13.14-add-passkey" to SignInMethodsOverlay.AddPasskey(name = "Passkey"),
        )

    @Test
    fun everyStateLooksAsRecorded() {
        val qrDrawn = loadQrCode()
        val failures = mutableListOf<String>()
        scenes.forEach { (key, overlay) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent {
                            NhaTheme(mode) {
                                Page()
                                SignInMethodsOverlayHost(
                                    overlay = overlay,
                                    actions = SignInMethodsOverlayActions(),
                                    textSharer = JvmTextSharer(),
                                )
                            }
                        }
                        waitForIdle()
                        // Coil decodes off the UI thread; the QR code is in its memory cache, so it comes at once.
                        if (overlay == SignInMethodsOverlayStates.addApp) Thread.sleep(QR_SETTLE_MILLIS)
                        waitForIdle()
                        // A sheet or dialog is a popup, a root of its own over the screen's: the last root shows both.
                        onAllNodes(isRoot()).onLast().captureRoboImage(path)
                    }
                } catch (error: AssertionError) {
                    failures += "$path: ${error.message}"
                } catch (error: Exception) {
                    fail("$path couldn't be rendered", error)
                }
            }
        }
        assertTrue(qrDrawn, "The QR code's SVG didn't decode")
        assertTrue(failures.isEmpty(), "These screenshots differ from the recorded ones:\n${failures.joinToString("\n")}")
    }

    /** Coil with the app's SVG decoder; answers whether the QR code's data URL decodes. */
    @OptIn(DelicateCoilApi::class)
    private fun loadQrCode(): Boolean {
        SingletonImageLoader.setUnsafe { context -> ImageLoader.Builder(context).components { add(SvgDecoder.Factory()) }.build() }
        val loader = SingletonImageLoader.get(PlatformContext.INSTANCE)
        val request = ImageRequest.Builder(PlatformContext.INSTANCE).data(SignInMethodsOverlayStates.enrolment.qrCode).build()
        return runBlocking { loader.execute(request) } is SuccessResult
    }

    /** The page under the sheet, as the design draws it. */
    @Composable
    private fun Page() {
        Column(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background)) {
            TopBar(title = "Sign-in methods", navigation = { TopBarBackButton(onClick = {}) }, modifier = Modifier.fillMaxWidth())
            Text(
                text = "How you sign in, and the second step that proves it's you.",
                style = NhaTheme.typography.bodySm,
                color = NhaTheme.colors.mutedForeground,
                modifier = Modifier.padding(horizontal = NhaSpacing.space4),
            )
        }
    }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
        const val QR_SETTLE_MILLIS = 500L
    }
}
