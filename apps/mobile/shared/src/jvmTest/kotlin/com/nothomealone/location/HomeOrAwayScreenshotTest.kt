package com.nothomealone.location

import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.admin.member.MemberActions
import com.nothomealone.admin.member.MemberContent
import com.nothomealone.admin.member.MemberStates
import com.nothomealone.admin.members.MembersStates
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.HomeOrAway
import com.nothomealone.location.data.HomeOrAwayChoice
import com.nothomealone.location.data.UnknownBecause
import com.nothomealone.location.homeoraway.ChildHomeOrAwayRows
import com.nothomealone.location.homeoraway.HomeOrAwayActions
import com.nothomealone.location.homeoraway.HomeOrAwayUiState
import com.nothomealone.location.places.AddPlaceUiState
import com.nothomealone.location.places.HomeMark
import com.nothomealone.location.places.PlaceFormActions
import com.nothomealone.location.places.PlaceFormContent
import com.nothomealone.location.places.PlaceFormUiState
import com.nothomealone.location.places.PlaceFormValues
import com.nothomealone.location.places.PlacesActions
import com.nothomealone.location.places.PlacesContent
import com.nothomealone.location.places.PlacesUiState
import com.nothomealone.location.sharing.LocationSharingUiState
import com.nothomealone.location.ui.map.LocationMapActions
import com.nothomealone.location.ui.map.LocationMapContent
import com.nothomealone.location.ui.map.MapPanel
import com.nothomealone.location.ui.map.MapPanelsUiState
import com.nothomealone.location.ui.map.rememberMapPanels
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlinx.datetime.TimeZone
import java.util.Locale
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * Whether connections may know who is home (docs/integrations/design/integrations.html, Android: home or away), on a
 * 360 × 780 dp phone, as `screenshots/screens/<name>-<light|dark>.png`: the member's own choice over the map, a Child's on
 * their page, and which place is Home.
 */
@OptIn(ExperimentalTestApi::class)
class HomeOrAwayScreenshotTest {
    private class Scene(
        val fontScale: Float = 1f,
        val language: String = "en",
        val modes: List<ThemeMode> = listOf(ThemeMode.Light),
        val content: @Composable () -> Unit,
    )

    private val bothModes = listOf(ThemeMode.Light, ThemeMode.Dark)
    private val before = Locale.getDefault()

    @AfterTest
    fun resetLanguage() = Locale.setDefault(before)

    private fun loaded(
        choice: HomeOrAwayChoice = LocationStates.annaAway,
        notSaved: Boolean = false,
    ) = HomeOrAwayUiState(LoadState.Content(choice, LocationStates.LOADED_AT), notSaved)

    private fun panel(
        homeOrAway: HomeOrAwayUiState = loaded(),
        panel: MapPanel = MapPanel.HomeOrAway,
        sharing: LocationSharingUiState = sharingState(),
        fontScale: Float = 1f,
        language: String = "en",
        modes: List<ThemeMode> = listOf(ThemeMode.Light),
    ) = Scene(fontScale, language, modes) {
        LocationMapContent(
            uiState = mapState(),
            map = LoadState.Content(LocationStates.readyMap, LocationStates.LOADED_AT),
            panelsUiState = MapPanelsUiState(sharing, homeOrAway = homeOrAway),
            canSetUpMap = false,
            now = LocationStates.NOW,
            renderers = plainRenderers,
            actions = LocationMapActions(onCheckIn = {}),
            timeZone = TimeZone.UTC,
            panels = rememberMapPanels(panel),
        )
    }

    private fun places(
        uiState: PlacesUiState,
        fontScale: Float = 1f,
    ) = Scene(fontScale) {
        PlacesContent(uiState, AddPlaceUiState(), remember { TextFieldState() }, actions = PlacesActions(), timeZone = TimeZone.UTC)
    }

    private val homeMarked =
        placesState().let { state ->
            val loaded = state.places as LoadState.Content
            state.copy(places = loaded.copy(data = loaded.data.map { it.copy(isHome = it.place.id == LocationStates.HOME_ID) }))
        }

    private val unknown = LocationStates.annaAway.copy(state = HomeOrAway.Unknown, unknownBecause = UnknownBecause.NoHome)
    private val off = LocationStates.annaAway.copy(connectionsMayKnow = false, state = null)

    private val scenes: Map<String, Scene> =
        mapOf(
            "location-options-home-or-away" to panel(panel = MapPanel.YourLocation),
            "location-home-or-away" to panel(modes = bothModes),
            "location-home-or-away-not-saved" to panel(loaded(off, notSaved = true)),
            "location-home-or-away-unknown" to panel(loaded(unknown)),
            "location-home-or-away-child" to
                panel(
                    loaded(LocationStates.annaAway.copy(parentDecides = true)),
                    sharing = sharingState(LocationStates.olasSharing, me = LocationStates.olaSignedIn),
                ),
            "location-home-or-away-text-200" to panel(loaded(unknown), fontScale = 2f),
            "location-home-or-away-polish" to panel(loaded(unknown), language = "pl"),
            "location-places-home" to places(homeMarked),
            "location-places-home-text-200" to places(homeMarked, fontScale = 2f),
            "location-places-which-is-home" to places(placesState().copy(suggestedHome = LocationStates.home)),
            "location-place-edit-home" to
                Scene(modes = bothModes) {
                    val home = LocationStates.home
                    PlaceFormContent(
                        uiState =
                            PlaceFormUiState(
                                editing = true,
                                place = LoadState.Content(home, LocationStates.LOADED_AT),
                                start = home.centre,
                                centre = home.centre,
                                icon = home.icon,
                                original = PlaceFormValues("Grandma's", home.centre, home.radiusMeters, home.icon),
                                home = HomeMark(isHome = true, replaces = "Home"),
                            ),
                        name = remember { TextFieldState("Grandma's") },
                        map = LoadState.Content(LocationStates.readyMap, LocationStates.LOADED_AT),
                        renderers = plainRenderers,
                        actions = PlaceFormActions(),
                    )
                },
            "14.4-member-home-or-away" to
                Scene(modes = bothModes) {
                    MemberContent(
                        MemberStates.olasPage(),
                        MemberActions(onMessage = {}, onShowOnMap = {}),
                        rememberSnackbarHostState(),
                        clock = MembersStates.clock,
                        childSettings = { ChildHomeOrAwayRows(loaded(), "Ola", HomeOrAwayActions()) },
                    )
                },
        )

    @Test
    fun everyStateLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            Locale.setDefault(Locale.forLanguageTag(scene.language))
            scene.modes.forEach { mode ->
                val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent { LocationHost(mode) { WithFontScale(scene.fontScale) { scene.content() } } }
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
