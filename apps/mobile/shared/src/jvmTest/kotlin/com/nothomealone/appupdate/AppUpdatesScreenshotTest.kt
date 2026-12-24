package com.nothomealone.appupdate

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.data.cache.LoadState
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * App updates (docs/mobile-app/decisions/0026) in light and dark, on a 360 × 780 dp phone, those whose key ends in
 * `text-200` at 200% text, as `screenshots/screens/<key>-<light|dark>.png`.
 */
@OptIn(ExperimentalTestApi::class)
class AppUpdatesScreenshotTest {
    private class Scene(
        val uiState: AppUpdatesUiState,
        val opened: String? = null,
        val offline: Boolean = false,
    )

    private val failed =
        AppUpdatesStates.list.copy(step = InstallStep.Failed(InstallFailure.NotVerified(ReleaseVerificationFailure.BadSignature)))
    private val asking = AppUpdatesStates.list.copy(step = InstallStep.AskingPermission)

    private val scenes =
        mapOf(
            "app-updates" to Scene(AppUpdatesStates.list),
            "app-updates-text-200" to Scene(AppUpdatesStates.list),
            "app-updates-betas" to Scene(AppUpdatesStates.withBetas),
            "app-updates-betas-text-200" to Scene(AppUpdatesStates.withBetas),
            "app-updates-downloading" to Scene(AppUpdatesStates.downloading),
            "app-updates-downloading-text-200" to Scene(AppUpdatesStates.downloading),
            "app-updates-permission" to Scene(asking),
            "app-updates-permission-text-200" to Scene(asking),
            "app-updates-failed" to Scene(failed),
            "app-updates-version" to Scene(AppUpdatesStates.list, opened = "0.4.0"),
            "app-updates-older-version" to Scene(AppUpdatesStates.list, opened = "0.2.0"),
            "app-updates-up-to-date" to Scene(AppUpdatesStates.upToDate),
            "app-updates-offline" to Scene(AppUpdatesStates.list, offline = true),
            "app-updates-load-failed" to
                Scene(AppUpdatesUiState(installedVersion = "0.3.0", versions = LoadState.Error(GitHubRefusedException(403)))),
        )

    @Test
    fun everyStateLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    capture(scene, mode, fontScale = if (key.endsWith("text-200")) 2f else 1f, path = path)
                } catch (error: AssertionError) {
                    failures += "$path: ${error.message}"
                } catch (error: Exception) {
                    fail("$path couldn't be rendered", error)
                }
            }
        }
        assertTrue(failures.isEmpty(), "These screenshots differ from the recorded ones:\n${failures.joinToString("\n")}")
    }

    private fun capture(
        scene: Scene,
        mode: ThemeMode,
        fontScale: Float,
        path: String,
    ) = runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
        setContent {
            NhaTheme(mode) {
                WithFontScale(fontScale) {
                    AppUpdatesContent(
                        uiState = scene.uiState,
                        actions = AppUpdatesActions(),
                        offline = scene.offline,
                        timeZone = TimeZone.UTC,
                    )
                }
            }
        }
        waitForIdle()
        if (scene.opened != null) onNode(hasText(scene.opened) and hasClickAction()).performClick()
        waitForIdle()
        onAllNodes(isRoot()).onFirst().captureRoboImage(path)
    }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
    }
}
