package com.nothomealone.settings

import androidx.compose.runtime.Composable
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.admin.FamilyRow
import com.nothomealone.clickOnUiThread
import com.nothomealone.settings.signinmethods.ui.SecondStepBanner
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.version.AppUpdateSource
import io.github.takahirom.roborazzi.captureRoboImage
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * Settings, what opens from its dock, About and the licences in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/<design number>-<name>-<light|dark>.png`, for Anna, an admin, Tomek, a Parent, and an admin
 * who still needs a second step.
 */
@OptIn(ExperimentalTestApi::class)
class SettingsScreenshotTest {
    private class Scene(
        val fontScale: Float = 1f,
        val act: ComposeUiTest.() -> Unit = {},
        val content: @Composable () -> Unit,
    )

    private fun settings(
        uiState: SettingsUiState,
        fontScale: Float = 1f,
        act: ComposeUiTest.() -> Unit = {},
    ) = Scene(fontScale, act) { SettingsContent(uiState = uiState, actions = SettingsActions(), clock = SettingsStates.clock) }

    private fun about(
        uiState: AboutUiState,
        fontScale: Float = 1f,
        act: ComposeUiTest.() -> Unit = {},
    ) = Scene(fontScale, act) {
        AboutContent(uiState = uiState, actions = AboutActions(), snackbar = rememberSnackbarHostState(), libraryCount = 212)
    }

    private fun licences(
        libraries: List<OpenSourceLibrary>?,
        unavailable: Boolean = false,
        fontScale: Float = 1f,
        act: ComposeUiTest.() -> Unit = {},
    ) = Scene(fontScale, act) { LicencesContent(libraries, onBack = {}, onOpen = {}, unavailable = unavailable) }

    /** Opens what the row named [text] opens, as a tap on the phone does, which leaves no focus ring behind. */
    private fun open(text: String): ComposeUiTest.() -> Unit = { clickOnUiThread(hasText(text) and hasRole(Role.Button)) }

    private val anna = SettingsStates.anna

    /** An admin who still needs a second step acts as a Parent: Members only. */
    private val secondStep = anna.copy(familyRows = listOf(FamilyRow.Members), secondStepBanner = SecondStepBanner.AddSecondStep)
    private val apk = SettingsStates.about.copy(updateSource = AppUpdateSource.Download, maySeeServerUpdates = true)

    private val scenes: Map<String, Scene> =
        mapOf(
            "5.1-settings" to settings(anna),
            "5.1-settings-text-200" to settings(anna, fontScale = 2f),
            "5.1-settings-offline" to settings(anna.copy(glance = SettingsGlance(), offline = true)),
            "5.1-settings-find" to settings(anna, act = { onNode(hasSetTextAction()).performTextInput("not") }),
            "5.8-settings-parent" to settings(SettingsStates.tomek),
            "13.9-settings-second-step" to settings(secondStep),
            "13.9-settings-second-step-text-200" to settings(secondStep, fontScale = 2f),
            "5.4-theme" to settings(anna, act = open("Theme")),
            "5.4-theme-text-200" to settings(anna, fontScale = 2f, act = open("Theme")),
            "5.5-language" to settings(anna, act = open("Language")),
            "5.7-about" to about(apk),
            "5.7-about-text-200" to about(apk, fontScale = 2f),
            "5.7-about-store" to about(SettingsStates.about),
            "5.7-about-copy" to about(apk) { clickOnUiThread(hasContentDescription("More options")) },
            "5.7-about-share" to about(apk.copy(sharing = SettingsStates.sharedApk)),
            "5.7-about-share-text-200" to about(apk.copy(sharing = SettingsStates.sharedApk), fontScale = 2f),
            "5.7-licences" to licences(SettingsStates.libraries),
            "5.7-licences-text-200" to licences(SettingsStates.libraries, fontScale = 2f),
            "5.7-licences-find" to licences(SettingsStates.libraries, act = { onNode(hasSetTextAction()).performTextInput("a") }),
            "5.7-licences-loading" to licences(libraries = null),
            "5.7-licences-unavailable" to licences(libraries = null, unavailable = true),
            "5.7-licence" to licences(SettingsStates.libraries, act = open("Accompanist")),
            "5.7-licence-text-200" to licences(SettingsStates.libraries, fontScale = 2f, act = open("Accompanist")),
            "5.7-map-data" to Scene { DataLicencesContent(onBack = {}, onOpen = {}) },
            "5.7-map-data-source" to Scene(act = open("Protomaps")) { DataLicencesContent(onBack = {}, onOpen = {}) },
        )

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent { SettingsHost(mode) { WithFontScale(scene.fontScale) { scene.content() } } }
                        waitForIdle()
                        // The spinner shows only once loading takes a moment.
                        if ("-loading-" in path) mainClock.advanceTimeBy(400)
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
