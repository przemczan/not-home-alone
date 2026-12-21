package com.nothomealone.location

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.location.setup.MissingSetting
import com.nothomealone.location.setup.SharingMayStopCardContent
import com.nothomealone.location.sharing.LocationSharingActions
import com.nothomealone.location.sharing.LocationSharingUiState
import com.nothomealone.location.sharing.YourLocationCapsuleContent
import com.nothomealone.location.sharing.YourLocationCapsuleState
import com.nothomealone.location.sharing.YourLocationContent
import com.nothomealone.location.sharing.YourLocationMode
import com.nothomealone.location.sharing.rememberYourLocationSheets
import com.nothomealone.ui.components.BottomSheetValue
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * Redesign B.3: the capsule on, paused and off over the map's place, and Your location for Anna, a Parent, and Ola, a
 * Child without control and with it, with its pause and share-for-a-while sheets over it and "Sharing may stop" above it,
 * in light and dark, as `screenshots/screens/<design number>-<name>-<light|dark>.png`, at a fixed now, in UTC.
 */
@OptIn(ExperimentalTestApi::class)
class YourLocationScreenshotTest {
    private class Scene(
        val height: Int,
        val content: @Composable () -> Unit,
    )

    private fun capsule(state: YourLocationCapsuleState) =
        Scene(CAPSULE_HEIGHT) {
            // The muted fill stands in for the map the capsule floats over.
            Box(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.muted).padding(NhaSpacing.space3)) {
                YourLocationCapsuleContent(state = state, onClick = {}, timeZone = TimeZone.UTC)
            }
        }

    private fun yourLocation(
        uiState: LocationSharingUiState,
        pauseOpen: Boolean = false,
        shareOpen: Boolean = false,
        topCard: @Composable () -> Unit = {},
    ) = Scene(HEIGHT) {
        Box(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.card)) {
            YourLocationContent(
                uiState = uiState,
                actions = LocationSharingActions(),
                snackbar = rememberSnackbarHostState(),
                onClose = {},
                sheets =
                    rememberYourLocationSheets(
                        pause = rememberBottomSheetState(if (pauseOpen) BottomSheetValue.Expanded else BottomSheetValue.Hidden),
                        share = rememberBottomSheetState(if (shareOpen) BottomSheetValue.Expanded else BottomSheetValue.Hidden),
                    ),
                timeZone = TimeZone.UTC,
                topCard = topCard,
            )
        }
    }

    private val annaOn =
        YourLocationCapsuleState(
            mode = YourLocationMode.On,
            pausedUntil = null,
            seeing = listOf(LocationStates.tomek, LocationStates.ewa, LocationStates.jan),
            viewOnly = false,
            now = LocationStates.NOW,
        )

    private val scenes: Map<String, Scene> =
        mapOf(
            "B.3-location-capsule-on" to capsule(annaOn),
            "B.3-location-capsule-paused" to
                capsule(annaOn.copy(mode = YourLocationMode.Paused, pausedUntil = LocationStates.annasPause.pausedUntil)),
            "B.3-location-capsule-off" to capsule(annaOn.copy(mode = YourLocationMode.Off)),
            "B.3-location-your-location" to yourLocation(sharingState()),
            "B.3-location-your-location-child-without-control" to
                yourLocation(sharingState(LocationStates.olasSharing, me = LocationStates.olaSignedIn)),
            "B.3-location-your-location-child-with-control" to
                yourLocation(sharingState(LocationStates.olasSharing.copy(decidesOwnLocation = true), me = LocationStates.olaSignedIn)),
            "B.3-location-pause-sheet" to yourLocation(sharingState(), pauseOpen = true),
            "B.3-location-share-for-a-while-sheet" to yourLocation(sharingState(), shareOpen = true),
            "6.5-location-may-stop-your-location" to
                yourLocation(
                    sharingState(),
                    topCard = {
                        SharingMayStopCardContent(
                            listOf(MissingSetting.Background, MissingSetting.BatteryOptimisation),
                            backgroundOption = "Allow all the time",
                            onFix = {},
                        )
                    },
                ),
        )

    @Test
    fun yourLocationLooksAsRecorded() {
        val failures = mutableListOf<String>()
        val systemTimeZone = java.util.TimeZone.getDefault()
        java.util.TimeZone.setDefault(java.util.TimeZone.getTimeZone("UTC"))
        try {
            scenes.forEach { (key, scene) ->
                listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                    val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                    try {
                        runDesktopComposeUiTest(width = WIDTH, height = scene.height) {
                            setContent { LocationHost(mode) { scene.content() } }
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
        } finally {
            java.util.TimeZone.setDefault(systemTimeZone)
        }
        assertTrue(failures.isEmpty(), "These screenshots differ from the recorded ones:\n${failures.joinToString("\n")}")
    }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
        const val CAPSULE_HEIGHT = 96
    }
}
