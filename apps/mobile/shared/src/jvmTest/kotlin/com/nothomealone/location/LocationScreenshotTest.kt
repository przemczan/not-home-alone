package com.nothomealone.location

import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.checkin.CheckInActions
import com.nothomealone.location.checkin.CheckInPosition
import com.nothomealone.location.checkin.CheckInSheet
import com.nothomealone.location.checkin.CheckInUiState
import com.nothomealone.location.data.SharingState
import com.nothomealone.location.map.FamilyMapRenderers
import com.nothomealone.location.map.FamilyMapSpec
import com.nothomealone.location.map.MapSource
import com.nothomealone.location.phone.LocationFix
import com.nothomealone.location.places.LocationPlacesActions
import com.nothomealone.location.places.LocationPlacesContent
import com.nothomealone.location.places.PlaceActions
import com.nothomealone.location.places.PlaceContent
import com.nothomealone.location.places.PlaceFormActions
import com.nothomealone.location.places.PlaceFormContent
import com.nothomealone.location.places.PlaceFormUiState
import com.nothomealone.location.places.PlaceUiState
import com.nothomealone.location.places.PlacesUiState
import com.nothomealone.location.setup.LocationSetupActions
import com.nothomealone.location.setup.LocationSetupContent
import com.nothomealone.location.setup.LocationSetupUiState
import com.nothomealone.location.setup.MissingSetting
import com.nothomealone.location.setup.PhoneMaker
import com.nothomealone.location.setup.PhoneReadiness
import com.nothomealone.location.setup.SetupStep
import com.nothomealone.location.setup.SharingMayStopBannerContent
import com.nothomealone.location.setup.SharingMayStopCardContent
import com.nothomealone.location.sharing.LocationSharingActions
import com.nothomealone.location.sharing.LocationSharingContent
import com.nothomealone.location.sharing.LocationSharingUiState
import com.nothomealone.location.ui.history.LocationHistoryActions
import com.nothomealone.location.ui.history.LocationHistoryContent
import com.nothomealone.location.ui.history.LocationHistoryUiState
import com.nothomealone.location.ui.map.LocateStep
import com.nothomealone.location.ui.map.LocationMapActions
import com.nothomealone.location.ui.map.LocationMapContent
import com.nothomealone.location.ui.map.LocationMapUiState
import com.nothomealone.location.ui.map.MemberLocate
import com.nothomealone.ui.components.BottomSheetValue
import com.nothomealone.ui.components.SheetStop
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail
import kotlin.time.Duration.Companion.minutes

/**
 * Location's Map tab (design 1.1, 1.2, 1.3 "No answer yet", 2.1, 2.2, 2.3 and 2.5, with its sheet's stops, a card dragged to
 * the lowest stop, the member's own card and "The map couldn't load" of location-fixes 1.2 to 1.5 and 4.2, as `fixes-…`), a
 * member's history (1.4), the Sharing tab with its
 * sheets and confirm (3.1 to 3.5 and 3.7), the Places tab, a place, its form and its delete confirm (4.1 to 4.4), Check in and its
 * sheet (5.1), and the Android
 * setup's steps and "Sharing may stop" (6.1 to 6.5)
 * in light and dark, on a 360 × 780 dp phone, as `screenshots/screens/<design number>-<name>-<light|dark>.png`: their Content with a fixed
 * state, at a fixed now, in UTC, the map drawn by the plain renderer.
 */
@OptIn(ExperimentalTestApi::class)
class LocationScreenshotTest {
    private fun mapTab(
        uiState: LocationMapUiState,
        map: FamilyMapSpec = LocationStates.readyMap,
        canSetUpMap: Boolean = false,
        banner: @Composable () -> Unit = {},
        checkIn: CheckInUiState? = null,
        checkInOpen: Boolean = false,
        stop: SheetStop = SheetStop.Lowest,
        renderers: FamilyMapRenderers = plainRenderers,
    ): @Composable () -> Unit =
        {
            OnMapTab {
                LocationMapContent(
                    uiState = uiState,
                    map = LoadState.Content(map, LocationStates.LOADED_AT),
                    canSetUpMap = canSetUpMap,
                    now = LocationStates.NOW,
                    renderers = renderers,
                    actions = LocationMapActions(onCheckIn = checkIn?.let { {} }),
                    timeZone = TimeZone.UTC,
                    whoSeesYou = listOf("Tomek", "Ewa", "Jan", "Ola"),
                    initialStop = stop,
                    banner = banner,
                )
            }
            if (checkIn != null) {
                val state = rememberBottomSheetState(if (checkInOpen) BottomSheetValue.Expanded else BottomSheetValue.Hidden)
                CheckInSheet(state = state, uiState = checkIn, actions = CheckInActions())
            }
        }

    /** Design 5.1: Anna's check-in, her position known, to Tomek and Jan, as her own recipients, chat on. */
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

    private val history: @Composable () -> Unit = {
        LocationHistoryContent(
            uiState =
                LocationHistoryUiState(
                    today = LocationStates.TODAY,
                    day = LocationStates.TODAY,
                    member = LocationStates.ola,
                    positions = LoadState.Content(LocationStates.olasDay, LocationStates.LOADED_AT),
                    historyDays = 7,
                ),
            map = LoadState.Content(LocationStates.readyMap, LocationStates.LOADED_AT),
            renderers = plainRenderers,
            actions = LocationHistoryActions(),
            timeZone = TimeZone.UTC,
        )
    }

    private fun sharingTab(
        uiState: LocationSharingUiState,
        pauseOpen: Boolean = false,
        shareOpen: Boolean = false,
        topCard: @Composable () -> Unit = {},
    ): @Composable () -> Unit =
        {
            OnSharingTab {
                LocationSharingContent(
                    uiState = uiState,
                    actions = LocationSharingActions(),
                    snackbar = rememberSnackbarHostState(),
                    pauseSheet = rememberBottomSheetState(if (pauseOpen) BottomSheetValue.Expanded else BottomSheetValue.Hidden),
                    shareSheet = rememberBottomSheetState(if (shareOpen) BottomSheetValue.Expanded else BottomSheetValue.Hidden),
                    timeZone = TimeZone.UTC,
                    topCard = topCard,
                )
            }
        }

    /** Design 6's [step] on [phone], numbered [number] of [count] where it is numbered. */
    private fun setup(
        step: SetupStep,
        number: Int?,
        phone: PhoneReadiness = PhoneReadiness(),
        count: Int = 4,
    ): @Composable () -> Unit =
        {
            LocationSetupContent(
                uiState =
                    LocationSetupUiState(
                        step = step,
                        number = number,
                        numberedCount = count,
                        atStart = PhoneReadiness(batteryOptimised = true, unusedAppRestrictions = true),
                        phone = phone,
                        backgroundOption = "Allow all the time",
                        childWithoutControl = false,
                    ),
                actions = LocationSetupActions(),
            )
        }

    private fun placesTab(uiState: PlacesUiState): @Composable () -> Unit =
        { OnPlacesTab { LocationPlacesContent(uiState = uiState, actions = LocationPlacesActions()) } }

    private fun place(uiState: PlaceUiState): @Composable () -> Unit =
        {
            PlaceContent(
                uiState = uiState,
                map = LoadState.Content(LocationStates.readyMap, LocationStates.LOADED_AT),
                renderers = plainRenderers,
                actions = PlaceActions(),
            )
        }

    /** Design 4.2's new place, or 4.4's School at [radius] when [editing], the pin at Ola's school. */
    private fun placeForm(
        name: String,
        editing: Boolean,
        radius: Int,
    ): @Composable () -> Unit =
        {
            PlaceFormContent(
                uiState =
                    PlaceFormUiState(
                        editing = editing,
                        place = LoadState.Content(LocationStates.school, LocationStates.LOADED_AT),
                        start = LocationStates.school.centre,
                        centre = LocationStates.school.centre,
                        radiusMeters = radius,
                    ),
                name = remember { TextFieldState(name) },
                map = LoadState.Content(LocationStates.readyMap, LocationStates.LOADED_AT),
                renderers = plainRenderers,
                actions = PlaceFormActions(),
            )
        }

    /** Location-fixes 1.5: Anna paused until 18:00, her dot from this phone a minute ago. */
    private val annaPaused =
        LocationStates.sharing.map { onMap ->
            if (onMap.isYou) onMap.copy(sharing = SharingState.Paused, pausedUntil = LocationStates.annasPause.pausedUntil) else onMap
        }

    /** This phone's own reading a minute ago, near Anna's last shared position. */
    private val thisPhone = LocationFix(52.2301, 21.0110, 12.0, LocationStates.NOW - 1.minutes)

    /** Every setting "Sharing may stop" names (design 6.5). */
    private val everythingMissing =
        listOf(MissingSetting.Background, MissingSetting.BatteryOptimisation, MissingSetting.LocationOff, MissingSetting.BatterySaver)

    private val scenes: Map<String, @Composable () -> Unit> =
        mapOf(
            "1.1-location-map" to mapTab(mapState()),
            "1.2-location-member-card" to mapTab(mapState(selected = "m2"), stop = SheetStop.Middle),
            "1.3-location-locate-no-answer" to
                mapTab(
                    mapState(selected = "m4").copy(
                        locates = mapOf("m4" to MemberLocate(LocateStep.NoAnswer, shownAt = LocationStates.NOW - 12.minutes)),
                    ),
                    stop = SheetStop.Middle,
                ),
            "1.4-location-history" to history,
            "5.1-location-check-in" to mapTab(mapState(), checkIn = annasCheckIn),
            "5.1-location-check-in-sheet" to mapTab(mapState(), checkIn = annasCheckIn, checkInOpen = true),
            "2.1-location-member-states" to mapTab(mapState(LocationStates.everyState), stop = SheetStop.Middle),
            "2.2-location-off-card" to mapTab(mapState(LocationStates.everyState, selected = "m2"), stop = SheetStop.Middle),
            "2.3-location-nobody-shares" to mapTab(mapState(emptyList()), stop = SheetStop.Middle),
            "2.5-location-map-not-set-up" to mapTab(mapState(), map = LocationStates.mapNotSetUp),
            "2.5-location-map-not-set-up-admin" to mapTab(mapState(), map = LocationStates.mapNotSetUp, canSetUpMap = true),
            "3.1-location-sharing" to sharingTab(sharingState()),
            "3.2-location-pause-sheet" to sharingTab(sharingState(), pauseOpen = true),
            "3.3-location-sharing-paused" to sharingTab(sharingState(LocationStates.annasPause)),
            "3.4-location-share-for-a-while-sheet" to sharingTab(sharingState(), shareOpen = true),
            "3.5-location-delete-history" to sharingTab(sharingState(askingToDeleteHistory = true)),
            "3.7-location-sharing-child-without-control" to
                sharingTab(sharingState(LocationStates.olasSharing, me = LocationStates.olaSignedIn)),
            "4.1-location-places" to placesTab(placesState()),
            "4.1-location-places-empty" to placesTab(placesState(emptyList())),
            "4.2-location-new-place" to placeForm(name = "Ewa's", editing = false, radius = 150),
            "4.3-location-place" to place(schoolState()),
            "4.4-location-edit-place" to placeForm(name = "School", editing = true, radius = 300),
            "4.4-location-delete-place" to place(schoolState(askingToDelete = true)),
            "6.1-location-setup-location" to setup(SetupStep.Location, number = 1),
            "6.2-location-setup-background" to setup(SetupStep.Background, number = 2),
            "6.3-location-setup-battery" to setup(SetupStep.Battery, number = 3, phone = PhoneReadiness(unusedAppRestrictions = true)),
            "6.4-location-setup-xiaomi" to setup(SetupStep.Maker, number = 4, phone = PhoneReadiness(maker = PhoneMaker.Xiaomi)),
            "6.4-location-setup-physical-activity" to setup(SetupStep.PhysicalActivity, number = null),
            "6.5-location-may-stop-map" to
                mapTab(mapState(), banner = { SharingMayStopBannerContent(MissingSetting.Background, onFix = {}) }),
            "fixes-1.2-location-list-middle" to mapTab(mapState(), checkIn = annasCheckIn, stop = SheetStop.Middle),
            "fixes-1.2-location-list-top" to mapTab(mapState(LocationStates.everyState), stop = SheetStop.Top),
            "fixes-1.3-location-card-lowest" to mapTab(mapState(selected = "m2")),
            "fixes-1.5-location-your-card" to mapTab(mapState(selected = "m1", phoneFix = thisPhone), stop = SheetStop.Middle),
            "fixes-1.5-location-your-card-paused" to
                mapTab(mapState(annaPaused, selected = "m1", phoneFix = thisPhone), stop = SheetStop.Middle),
            "fixes-4.2-location-map-failed" to mapTab(mapState(), renderers = failingRenderers),
            "fixes-4.2-location-map-failed-admin" to
                mapTab(
                    mapState(),
                    map = LocationStates.readyMap.copy(source = MapSource.MapTiler),
                    canSetUpMap = true,
                    renderers = failingRenderers,
                ),
            "6.5-location-may-stop-sharing" to
                sharingTab(
                    sharingState(),
                    topCard = { SharingMayStopCardContent(everythingMissing, backgroundOption = "Allow all the time", onFix = {}) },
                ),
        )

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        val systemTimeZone = java.util.TimeZone.getDefault()
        java.util.TimeZone.setDefault(java.util.TimeZone.getTimeZone("UTC"))
        try {
            scenes.forEach { (key, scene) ->
                listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                    val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                    try {
                        runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                            setContent { LocationHost(mode) { scene() } }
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
    }
}
