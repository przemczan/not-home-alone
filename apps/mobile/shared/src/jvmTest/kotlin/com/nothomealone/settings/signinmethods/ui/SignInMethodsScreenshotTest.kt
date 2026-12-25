package com.nothomealone.settings.signinmethods.ui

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
import com.nothomealone.data.cache.LoadState
import com.nothomealone.settings.signinmethods.data.PasswordRejection
import com.nothomealone.settings.signinmethods.data.RecoveryCodesState
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.add
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * Sign-in methods and what opens from its dock, in light and dark on a 360 × 780 dp phone, as
 * `screenshots/screens/<scene>-<light|dark>.png`. Anna's server trusts the app's passkeys; Tomek's is on the LAN, so his
 * passkey is made on the web.
 */
@OptIn(ExperimentalTestApi::class)
class SignInMethodsScreenshotTest {
    private class Scene(
        val uiState: SignInMethodsUiState = SignInMethodsStates.loaded(),
        val overlay: SignInMethodsOverlay? = null,
        val fontScale: Float = 1f,
    )

    private val tomek =
        SignInMethodsStates.loaded(methods = SignInMethodsStates.tomek, providersToLink = emptyList(), passkeysInApp = false)
    private val fewCodes =
        SignInMethodsStates.loaded(methods = SignInMethodsStates.anna.copy(recoveryCodes = RecoveryCodesState.Available(2)))
    private val pixel = SignInMethod.Passkey(SignInMethodsStates.pixel)
    private val codes = SignInMethodsOverlay.RecoveryCodes(SignInMethodsOverlayStates.codes)

    private val scenes: Map<String, Scene> =
        mapOf(
            "13.1-sign-in-methods" to Scene(),
            "13.1-sign-in-methods-text-200" to Scene(fontScale = 2f),
            "13.1-sign-in-methods-loading" to Scene(SignInMethodsUiState()),
            "13.1-only-password" to Scene(tomek),
            "13.1-only-password-text-200" to Scene(tomek, fontScale = 2f),
            "13.1-add-method" to Scene(overlay = SignInMethodsOverlay.AddMethod),
            "13.1-add-method-text-200" to Scene(SignInMethodsStates.noProvider(), SignInMethodsOverlay.AddMethod, fontScale = 2f),
            "13.2-authenticator-app-key" to Scene(overlay = SignInMethodsOverlayStates.addApp),
            "13.2-authenticator-app-key-text-200" to Scene(overlay = SignInMethodsOverlayStates.addApp, fontScale = 2f),
            "13.2-authenticator-app-code" to Scene(overlay = SignInMethodsOverlayStates.enteringCode),
            "13.3-save-recovery-codes" to Scene(overlay = codes),
            "13.3-save-recovery-codes-text-200" to Scene(overlay = codes, fontScale = 2f),
            "13.4-linked-account" to
                Scene(overlay = SignInMethodsOverlay.Method(SignInMethod.LinkedAccount(SignInMethodsStates.google))),
            "13.5-password" to Scene(tomek, SignInMethodsOverlay.Method(SignInMethod.Password)),
            "13.5-change-password" to
                Scene(overlay = SignInMethodsOverlay.Password(setting = false, rejections = setOf(PasswordRejection.Breached))),
            "13.5-change-password-text-200" to Scene(overlay = SignInMethodsOverlay.Password(setting = false), fontScale = 2f),
            "13.8-sign-in-methods-error" to Scene(SignInMethodsUiState(methods = LoadState.Error(IllegalStateException()))),
            "13.9-sign-in-methods-second-step" to Scene(tomek.copy(banner = SecondStepBanner.AddSecondStep)),
            "13.10-few-recovery-codes" to Scene(fewCodes),
            "13.10-recovery-codes-left" to Scene(fewCodes, SignInMethodsOverlay.RecoveryCodesLeft()),
            "13.10-recovery-codes-left-text-200" to Scene(fewCodes, SignInMethodsOverlay.RecoveryCodesLeft(), fontScale = 2f),
            "13.11-passkey" to Scene(overlay = SignInMethodsOverlay.Method(pixel)),
            "13.11-passkey-text-200" to Scene(overlay = SignInMethodsOverlay.Method(pixel), fontScale = 2f),
            "13.11-rename-passkey" to
                Scene(overlay = SignInMethodsOverlay.RenamePasskey(SignInMethodsStates.pixel, name = "Pixel 8")),
            "13.12-remove-passkey" to Scene(overlay = SignInMethodsOverlay.Confirm(pixel)),
            "13.13-authenticator-setup-expired" to Scene(overlay = SignInMethodsOverlayStates.expired),
            "13.14-add-passkey" to Scene(overlay = SignInMethodsOverlay.AddPasskey(name = "Passkey")),
        )

    @Test
    fun everyStateLooksAsRecorded() {
        val qrDrawn = loadQrCode()
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent {
                            NhaTheme(mode) {
                                WithFontScale(scene.fontScale) {
                                    SignInMethodsContent(
                                        uiState = scene.uiState.copy(overlay = scene.overlay),
                                        actions = SignInMethodsActions(),
                                        snackbar = rememberSnackbarHostState(),
                                        clock = SignInMethodsStates.clock,
                                    )
                                }
                            }
                        }
                        waitForIdle()
                        // The spinner shows only once loading takes a moment.
                        if ("-loading-" in path) mainClock.advanceTimeBy(400)
                        // Coil decodes off the UI thread; the QR code is in its memory cache, so it comes at once.
                        if (scene.overlay == SignInMethodsOverlayStates.addApp) Thread.sleep(QR_SETTLE_MILLIS)
                        waitForIdle()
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

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
        const val QR_SETTLE_MILLIS = 500L
    }
}
