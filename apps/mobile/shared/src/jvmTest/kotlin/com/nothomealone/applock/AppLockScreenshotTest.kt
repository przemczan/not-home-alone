package com.nothomealone.applock

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.clickOnUiThread
import com.nothomealone.settings.AppLockSetting
import com.nothomealone.settings.SettingsActions
import com.nothomealone.settings.SettingsContent
import com.nothomealone.settings.SettingsHost
import com.nothomealone.settings.SettingsStates
import com.nothomealone.shell.signout.SignOutQuestion
import com.nothomealone.shell.signout.signOutPanel
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import java.util.Locale
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * The lock screen and the app lock's setting in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/app-lock-<name>-<light|dark>.png` (docs/mobile-app/design/app-lock.html).
 */
@OptIn(ExperimentalTestApi::class)
class AppLockScreenshotTest {
    private val systemLocale = Locale.getDefault()

    private class Scene(
        val fontScale: Float = 1f,
        val language: String = "en",
        val act: ComposeUiTest.() -> Unit = {},
        val content: @Composable () -> Unit,
    )

    private val locked = AppLockState(lockAgain = LockAgain.Default, phase = AppLockPhase.Locked)
    private val noScreenLock = locked.copy(hasScreenLock = false)

    private fun lockScreen(
        state: AppLockState = locked,
        opensSettings: Boolean = true,
        fontScale: Float = 1f,
        language: String = "en",
        question: SignOutQuestion? = null,
    ) = Scene(fontScale, language) {
        CompositionLocalProvider(LocalAppLockState provides mutableStateOf(state)) {
            AppLockContent(
                state = state,
                onUnlock = {},
                onOpenSettings = ({}).takeIf { opensSettings },
                onSignOut = {},
                onHideApp = {},
                question = question?.let { signOutPanel(it, onConfirm = {}, onCancel = {}) },
            )
        }
    }

    private fun setting(
        appLock: AppLockSetting,
        fontScale: Float = 1f,
        language: String = "en",
    ) = Scene(
        fontScale,
        language,
        act = { clickOnUiThread(hasText(if (language == "pl") "Blokada aplikacji" else "App lock") and hasRole(Role.Button)) },
    ) {
        SettingsContent(uiState = SettingsStates.anna, actions = SettingsActions(), clock = SettingsStates.clock, appLock = appLock)
    }

    private val on = AppLockSetting(lockAgain = LockAgain.AfterFiveMinutes)
    private val scenes: Map<String, Scene> =
        mapOf(
            "locked" to lockScreen(),
            "locked-text-200" to lockScreen(fontScale = 2f),
            "locked-polish" to lockScreen(language = "pl"),
            "locked-sign-out" to lockScreen(question = SignOutQuestion(unsentChanges = 0)),
            "locked-sign-out-unsent" to lockScreen(question = SignOutQuestion(unsentChanges = 3)),
            "failed" to lockScreen(locked.copy(lastTryFailed = true)),
            "failed-text-200" to lockScreen(locked.copy(lastTryFailed = true), fontScale = 2f),
            "no-screen-lock" to lockScreen(noScreenLock),
            "no-screen-lock-polish-text-200" to lockScreen(noScreenLock, fontScale = 2f, language = "pl"),
            "no-screen-lock-greyed" to lockScreen(noScreenLock, opensSettings = false),
            "setting-off" to setting(AppLockSetting()),
            "setting-on" to setting(on),
            "setting-on-text-200" to setting(on, fontScale = 2f),
            "setting-on-polish" to setting(on, language = "pl"),
            "setting-no-screenshots" to setting(on.copy(blocksScreenshots = true)),
            "setting-no-screen-lock" to setting(AppLockSetting(hasScreenLock = false)),
            "setting-no-screen-lock-text-200" to setting(AppLockSetting(hasScreenLock = false), fontScale = 2f),
        )

    @AfterTest
    fun restoreTheLocale() = Locale.setDefault(systemLocale)

    @Test
    fun everyStateLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            Locale.setDefault(Locale.forLanguageTag(scene.language))
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/app-lock-$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent {
                            SettingsHost(mode) {
                                WithFontScale(scene.fontScale) {
                                    Box(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background)) { scene.content() }
                                }
                            }
                        }
                        waitForIdle()
                        scene.act(this)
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
        assertTrue(failures.isEmpty(), "These screenshots differ from the recorded ones:\n${failures.joinToString("\n")}")
    }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
    }
}
