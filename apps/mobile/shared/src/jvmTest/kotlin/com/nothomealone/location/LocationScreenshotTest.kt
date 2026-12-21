package com.nothomealone.location

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.checkin.CheckInActions
import com.nothomealone.location.checkin.CheckInPosition
import com.nothomealone.location.checkin.CheckInSheet
import com.nothomealone.location.checkin.CheckInUiState
import com.nothomealone.location.data.MemberOnMap
import com.nothomealone.location.data.SharingState
import com.nothomealone.location.map.FamilyMapRenderers
import com.nothomealone.location.map.FamilyMapSpec
import com.nothomealone.location.map.MapSource
import com.nothomealone.location.phone.LocationFix
import com.nothomealone.location.places.LocationPlacesActions
import com.nothomealone.location.places.PlaceActions
import com.nothomealone.location.places.PlaceCardContent
import com.nothomealone.location.places.PlacesSheetListContent
import com.nothomealone.location.setup.LocationSetupActions
import com.nothomealone.location.setup.LocationSetupContent
import com.nothomealone.location.setup.LocationSetupUiState
import com.nothomealone.location.setup.MissingSetting
import com.nothomealone.location.setup.PhoneMaker
import com.nothomealone.location.setup.PhoneReadiness
import com.nothomealone.location.setup.SetupStep
import com.nothomealone.location.setup.SharingMayStopBannerContent
import com.nothomealone.location.sharing.YourLocationCapsuleContent
import com.nothomealone.location.sharing.YourLocationCapsuleState
import com.nothomealone.location.sharing.YourLocationMode
import com.nothomealone.location.ui.LocationRoot
import com.nothomealone.location.ui.history.LocationHistoryActions
import com.nothomealone.location.ui.history.LocationHistoryContent
import com.nothomealone.location.ui.history.LocationHistoryUiState
import com.nothomealone.location.ui.map.LocateStep
import com.nothomealone.location.ui.map.LocationMapActions
import com.nothomealone.location.ui.map.LocationMapContent
import com.nothomealone.location.ui.map.LocationMapSlots
import com.nothomealone.location.ui.map.LocationMapUiState
import com.nothomealone.location.ui.map.MemberLocate
import com.nothomealone.location.ui.map.SheetList
import com.nothomealone.ui.components.BottomSheetValue
import com.nothomealone.ui.components.SheetStop
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail
import kotlin.time.Duration.Companion.minutes

/**
 * Location's one map (docs/location/design/redesign.html B.1 to B.4: the sheet at its lowest and middle stops, Ola's
 * card and Jan's with location off, the capsule paused and "Off, with Undo", the Places switch and a place's card on the
 * map), the states the map keeps from design 1 and 2 (1.3 "No answer yet", 2.1, 2.3 and 2.5, the list at the top stop,
 * a card dragged to the lowest stop and "The map couldn't load" of location-fixes 1.2, 1.3 and 4.2, as `fixes-…`), a
 * member's history and your own with its delete confirm (1.4), Check in's sheet (5.1), and the Android setup's steps
 * and "Sharing may stop" (6.1 to 6.5), in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/<design number>-<name>-<light|dark>.png`: their Content with a fixed state, at a fixed now, in
 * UTC, the map drawn by the plain renderer.
 */
@OptIn(ExperimentalTestApi::class)
class LocationScreenshotTest {
    /**
     * A scene to record: its [content], captured once settled, or with [frozen], once the paused clock moved on by a
     * second, as a snackbar's own time would run out while the test waits for idle.
     */
    private class Scene(
        val frozen: Boolean = false,
        val content: @Composable () -> Unit,
    )

    private fun mapScene(
        uiState: LocationMapUiState,
        map: FamilyMapSpec = LocationStates.readyMap,
        canSetUpMap: Boolean = false,
        capsule: YourLocationCapsuleState = annaOn,
        list: SheetList = SheetList.People,
        banner: @Composable () -> Unit = {},
        checkInOpen: Boolean = false,
        stop: SheetStop = SheetStop.Lowest,
        renderers: FamilyMapRenderers = plainRenderers,
        turnedOff: Boolean = false,
    ) = Scene(frozen = turnedOff) {
        LocationRoot {
            LocationMapContent(
                uiState = uiState,
                map = LoadState.Content(map, LocationStates.LOADED_AT),
                canSetUpMap = canSetUpMap,
                now = LocationStates.NOW,
                renderers = renderers,
                actions = LocationMapActions(onCheckIn = {}),
                slots =
                    LocationMapSlots(
                        capsule = { onClick, modifier ->
                            YourLocationCapsuleContent(state = capsule, onClick = onClick, modifier = modifier, timeZone = TimeZone.UTC)
                        },
                        // Off, as tapped in Your location: it closes and the map says so.
                        yourLocation = { _, onTurnedOff -> LaunchedEffect(Unit) { onTurnedOff {} } },
                        places = { modifier -> PlacesSheetListContent(placesState(), LocationPlacesActions(), modifier) },
                        placeCard = { _, modifier -> PlaceCardContent(schoolState(), PlaceActions(), modifier) },
                    ),
                timeZone = TimeZone.UTC,
                initialStop = stop,
                initialList = list,
                yourLocationOpen = turnedOff,
                banner = banner,
            )
        }
        if (checkInOpen) {
            CheckInSheet(state = rememberBottomSheetState(BottomSheetValue.Expanded), uiState = annasCheckIn, actions = CheckInActions())
        }
    }

    /** B.1: Anna's location on, Tomek, Ewa and Jan seeing her. */
    private val annaOn =
        YourLocationCapsuleState(
            mode = YourLocationMode.On,
            pausedUntil = null,
            seeing = listOf(LocationStates.tomek, LocationStates.ewa, LocationStates.jan),
            viewOnly = false,
            now = LocationStates.NOW,
        )

    /** B.1: Ola at School, Tomek and Jan sharing, Ewa paused until 18:00, and Anna herself. */
    private val family =
        LocationStates.sharing + MemberOnMap(LocationStates.ewa, SharingState.Paused, LocationStates.annasPause.pausedUntil, latest = null)

    /** B.2: Jan's location off, last seen at 14:02. */
    private val janOff =
        family.map { onMap ->
            if (onMap.member.id != "m4") {
                onMap
            } else {
                onMap.copy(sharing = SharingState.LocationOff, latest = onMap.latest?.copy(recordedAt = LocationStates.NOW - 33.minutes))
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

    /** Design 1.4: Ola's day; with [yours], Anna's own, which she may delete, the confirm open with [asking]. */
    private fun history(
        yours: Boolean = false,
        asking: Boolean = false,
    ) = Scene {
        LocationHistoryContent(
            uiState =
                LocationHistoryUiState(
                    today = LocationStates.TODAY,
                    day = LocationStates.TODAY,
                    member = if (yours) LocationStates.anna else LocationStates.ola,
                    positions = LoadState.Content(LocationStates.olasDay, LocationStates.LOADED_AT),
                    historyDays = 7,
                    isYou = yours,
                    askingToDelete = asking,
                ),
            map = LoadState.Content(LocationStates.readyMap, LocationStates.LOADED_AT),
            renderers = plainRenderers,
            actions = LocationHistoryActions(),
            timeZone = TimeZone.UTC,
        )
    }

    /** Design 6's [step] on [phone], numbered [number] of [count] where it is numbered. */
    private fun setup(
        step: SetupStep,
        number: Int?,
        phone: PhoneReadiness = PhoneReadiness(),
        count: Int = 4,
    ) = Scene {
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

    /** B.3: the family as on B.1, with Anna's own sharing [state] until 18:00 when paused, so her dot is grey. */
    private fun annaIs(state: SharingState) =
        family.map { onMap ->
            if (!onMap.isYou) {
                onMap
            } else {
                onMap.copy(
                    sharing = state,
                    pausedUntil =
                        LocationStates.annasPause.pausedUntil.takeIf {
                            state ==
                                SharingState.Paused
                        },
                )
            }
        }

    private val scenes: Map<String, Scene> =
        mapOf(
            "B.1-location-map-lowest" to mapScene(mapState(family)),
            "B.1-location-map-middle" to mapScene(mapState(family), stop = SheetStop.Middle),
            "B.2-location-person-card" to mapScene(mapState(family, selected = "m2"), stop = SheetStop.Middle),
            "B.2-location-person-card-off" to mapScene(mapState(janOff, selected = "m4"), stop = SheetStop.Middle),
            "B.3-location-paused" to
                mapScene(
                    mapState(annaIs(SharingState.Paused)),
                    capsule = annaOn.copy(mode = YourLocationMode.Paused, pausedUntil = LocationStates.annasPause.pausedUntil),
                ),
            "B.3-location-off-undo" to
                mapScene(mapState(annaIs(SharingState.NotSharing)), capsule = annaOn.copy(mode = YourLocationMode.Off), turnedOff = true),
            "B.4-location-places" to mapScene(mapState(family), list = SheetList.Places, stop = SheetStop.Middle),
            "B.4-location-place-on-map" to mapScene(mapState(family, openPlace = LocationStates.SCHOOL_ID), stop = SheetStop.Middle),
            "1.3-location-locate-no-answer" to
                mapScene(
                    mapState(selected = "m4").copy(
                        locates = mapOf("m4" to MemberLocate(LocateStep.NoAnswer, shownAt = LocationStates.NOW - 12.minutes)),
                    ),
                    stop = SheetStop.Middle,
                ),
            "1.4-location-history" to history(),
            "1.4-location-history-yours" to history(yours = true),
            "1.4-location-history-delete" to history(yours = true, asking = true),
            "5.1-location-check-in-sheet" to mapScene(mapState(), checkInOpen = true),
            "2.1-location-member-states" to mapScene(mapState(LocationStates.everyState), stop = SheetStop.Middle),
            "2.3-location-nobody-shares" to mapScene(mapState(emptyList()), stop = SheetStop.Middle),
            "2.5-location-map-not-set-up" to mapScene(mapState(), map = LocationStates.mapNotSetUp),
            "2.5-location-map-not-set-up-admin" to mapScene(mapState(), map = LocationStates.mapNotSetUp, canSetUpMap = true),
            "6.1-location-setup-location" to setup(SetupStep.Location, number = 1),
            "6.2-location-setup-background" to setup(SetupStep.Background, number = 2),
            "6.3-location-setup-battery" to setup(SetupStep.Battery, number = 3, phone = PhoneReadiness(unusedAppRestrictions = true)),
            "6.4-location-setup-xiaomi" to setup(SetupStep.Maker, number = 4, phone = PhoneReadiness(maker = PhoneMaker.Xiaomi)),
            "6.4-location-setup-physical-activity" to setup(SetupStep.PhysicalActivity, number = null),
            "6.5-location-may-stop-map" to
                mapScene(mapState(), banner = { SharingMayStopBannerContent(MissingSetting.Background, onFix = {}) }),
            "fixes-1.2-location-list-top" to mapScene(mapState(LocationStates.everyState), stop = SheetStop.Top),
            "fixes-1.3-location-card-lowest" to mapScene(mapState(selected = "m2")),
            "fixes-4.2-location-map-failed" to mapScene(mapState(), renderers = failingRenderers),
            "fixes-4.2-location-map-failed-admin" to
                mapScene(
                    mapState(),
                    map = LocationStates.readyMap.copy(source = MapSource.MapTiler),
                    canSetUpMap = true,
                    renderers = failingRenderers,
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
                            if (scene.frozen) mainClock.autoAdvance = false
                            setContent { LocationHost(mode) { scene.content() } }
                            if (scene.frozen) mainClock.advanceTimeBy(FROZEN_MILLIS) else waitForIdle()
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

        /** Long enough for a sheet to close and a snackbar to come in, well under its own time on screen. */
        const val FROZEN_MILLIS = 1_000L
    }
}
