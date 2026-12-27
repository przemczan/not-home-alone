package com.nothomealone.location

import androidx.compose.runtime.Composable
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.checkin.CheckInPosition
import com.nothomealone.location.checkin.CheckInRefusal
import com.nothomealone.location.checkin.CheckInUiState
import com.nothomealone.location.phone.LocationFix
import com.nothomealone.location.reminders.RemindersUiState
import com.nothomealone.location.reminders.sendingForOwnReminders
import com.nothomealone.location.setup.MissingSetting
import com.nothomealone.location.sharing.LocationSharingUiState
import com.nothomealone.location.ui.map.LocationMapActions
import com.nothomealone.location.ui.map.LocationMapContent
import com.nothomealone.location.ui.map.MapPanel
import com.nothomealone.location.ui.map.MapPanelsUiState
import com.nothomealone.location.ui.map.rememberMapPanels
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * The panels of the family map's dock in the design (docs/mobile-app/design/new-design.html, Location), in light and
 * dark, on a 360 × 780 dp phone, as `screenshots/screens/<name>-<light|dark>.png`: the member's own sharing, for Anna, a
 * Parent, and for Ola, a Child without control, and check-in. Each is the map's Content with a panel open, at a fixed
 * now, in UTC.
 */
@OptIn(ExperimentalTestApi::class)
class YourLocationScreenshotTest {
    /** A [panel] open over the map, after [act] on it. */
    private class Scene(
        val panel: MapPanel?,
        val sharing: LocationSharingUiState = sharingState(),
        val missing: List<MissingSetting> = emptyList(),
        val checkIn: CheckInUiState = CheckInUiState(),
        val reminders: RemindersUiState = RemindersUiState(),
        val fontScale: Float = 1f,
        val act: ComposeUiTest.() -> Unit = {},
    )

    /** Anna's check-in, her position known, to Tomek and Jan, as her own recipients, chat on. */
    private val annasCheckIn =
        CheckInUiState(
            canCheckIn = true,
            recipients =
                LoadState.Content(
                    listOf(LocationStates.ola, LocationStates.tomek, LocationStates.jan, LocationStates.ewa),
                    LocationStates.LOADED_AT,
                ),
            picked = listOf("m3", "m4"),
            position = CheckInPosition.Found(LocationFix(52.2297, 21.0122, 12.0, LocationStates.NOW)),
            mayPostToChat = true,
        )

    private val scenes: Map<String, Scene> =
        mapOf(
            "location-options" to Scene(MapPanel.YourLocation),
            "location-options-paused" to Scene(MapPanel.YourLocation, sharingState(LocationStates.annasPause)),
            "location-options-paused-own-reminders" to
                Scene(MapPanel.YourLocation, sharingState(LocationStates.annasPause), reminders = sendingForOwnReminders),
            "location-map-off-own-reminders" to
                Scene(null, sharingState(LocationStates.annasSharing.copy(stopped = true)), reminders = sendingForOwnReminders),
            "location-options-text-200" to Scene(MapPanel.YourLocation, fontScale = 2f),
            "location-options-child-without-control" to
                Scene(MapPanel.YourLocation, sharingState(LocationStates.olasSharing, me = LocationStates.olaSignedIn)),
            "location-who-sees-you" to Scene(MapPanel.WhoSeesYou),
            "location-share-for-a-while" to Scene(MapPanel.ShareForAWhile),
            "location-pause" to Scene(MapPanel.Pause),
            "location-pause-own-reminders" to Scene(MapPanel.Pause, reminders = sendingForOwnReminders),
            "location-pause-another-time" to Scene(MapPanel.Pause) { onNode(hasText("Another time")).performClick() },
            "location-check-ins-go-to" to Scene(MapPanel.CheckInsGoTo),
            "location-may-stop" to Scene(MapPanel.MayStop, missing = listOf(MissingSetting.Background, MissingSetting.BatteryOptimisation)),
            "location-check-in" to Scene(MapPanel.CheckIn, checkIn = annasCheckIn),
            "location-check-in-finding" to
                Scene(MapPanel.CheckIn, checkIn = annasCheckIn.copy(position = CheckInPosition.Finding)),
            "location-check-in-refused" to
                Scene(MapPanel.CheckIn, checkIn = annasCheckIn.copy(refusal = CheckInRefusal.Failed)),
        )

    @Composable
    private fun Draw(scene: Scene) {
        LocationMapContent(
            uiState = mapState(),
            map = LoadState.Content(LocationStates.readyMap, LocationStates.LOADED_AT),
            panelsUiState =
                MapPanelsUiState(
                    scene.sharing,
                    scene.missing,
                    backgroundOption = "Allow all the time",
                    checkIn = scene.checkIn,
                    reminders = scene.reminders,
                ),
            canSetUpMap = false,
            now = LocationStates.NOW,
            renderers = plainRenderers,
            actions = LocationMapActions(onCheckIn = {}),
            timeZone = TimeZone.UTC,
            panels = rememberMapPanels(scene.panel),
        )
    }

    @Test
    fun yourLocationLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent { LocationHost(mode) { WithFontScale(scene.fontScale) { Draw(scene) } } }
                        waitForIdle()
                        scene.act(this)
                        waitForIdle()
                        onRoot().captureRoboImage(path)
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
