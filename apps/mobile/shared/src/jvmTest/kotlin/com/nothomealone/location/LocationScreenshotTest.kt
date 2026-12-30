package com.nothomealone.location

import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.LocationStates.point
import com.nothomealone.location.data.LocationSwitch
import com.nothomealone.location.data.MemberOnMap
import com.nothomealone.location.data.PathPoint
import com.nothomealone.location.data.SharingSettings
import com.nothomealone.location.data.SharingState
import com.nothomealone.location.map.FamilyMapRenderers
import com.nothomealone.location.map.FamilyMapSpec
import com.nothomealone.location.map.LatLng
import com.nothomealone.location.map.MapSource
import com.nothomealone.location.setup.LocationSetupActions
import com.nothomealone.location.setup.LocationSetupContent
import com.nothomealone.location.setup.LocationSetupUiState
import com.nothomealone.location.setup.MissingSetting
import com.nothomealone.location.setup.PhoneMaker
import com.nothomealone.location.setup.PhoneReadiness
import com.nothomealone.location.setup.SetupPurpose
import com.nothomealone.location.setup.SetupStep
import com.nothomealone.location.setup.SetupWords
import com.nothomealone.location.setup.androidSetupWords
import com.nothomealone.location.setup.iphoneSetupWords
import com.nothomealone.location.turnon.TurnOnFor
import com.nothomealone.location.turnon.TurnOnQuestion
import com.nothomealone.location.turnon.TurnOnUiState
import com.nothomealone.location.ui.history.HistoryPanels
import com.nothomealone.location.ui.history.LocationHistoryActions
import com.nothomealone.location.ui.history.LocationHistoryContent
import com.nothomealone.location.ui.history.LocationHistoryUiState
import com.nothomealone.location.ui.map.LocationMapActions
import com.nothomealone.location.ui.map.LocationMapContent
import com.nothomealone.location.ui.map.LocationMapUiState
import com.nothomealone.location.ui.map.LocationMemberActions
import com.nothomealone.location.ui.map.LocationMemberContent
import com.nothomealone.location.ui.map.MapPanelsUiState
import com.nothomealone.ui.components.PanelView
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.components.offlineStatus
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import io.ktor.http.Headers
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail
import kotlin.time.Duration.Companion.minutes

/**
 * Location's screens in the design (docs/mobile-app/design/new-design.html, Location), in light and dark, on a
 * 360 × 780 dp phone, as `screenshots/screens/<name>-<light|dark>.png`: the family map in its three views, with a small
 * family and a big one, in each state of the member's sharing and of the map; one person; a day's history; and the
 * permission set-up. Each is its Content with a fixed state, at a fixed now, in UTC, the map drawn by the plain
 * renderer.
 */
@OptIn(ExperimentalTestApi::class)
class LocationScreenshotTest {
    /**
     * A scene to record: its [content], captured once settled, or with [frozen], once the paused clock moved on by a
     * second, as a snackbar's own time would run out while the test waits for idle.
     */
    private class Scene(
        val frozen: Boolean = false,
        val fontScale: Float = 1f,
        val content: @Composable () -> Unit,
    )

    private fun mapScene(
        uiState: LocationMapUiState,
        view: PanelView = PanelView.Folded,
        map: FamilyMapSpec = LocationStates.readyMap,
        canSetUpMap: Boolean = false,
        settings: SharingSettings = LocationStates.annasSharing,
        missing: List<MissingSetting> = emptyList(),
        words: SetupWords = androidSetupWords,
        locationOff: Boolean = false,
        renderers: FamilyMapRenderers = plainRenderers,
        fontScale: Float = 1f,
        offlineStatus: @Composable () -> ScreenStatus? = { null },
    ) = Scene(fontScale = fontScale) {
        LocationMapContent(
            uiState = uiState,
            map = LoadState.Content(map, LocationStates.LOADED_AT),
            panelsUiState =
                MapPanelsUiState(
                    sharingState(settings),
                    missing = missing,
                    setupWords = words,
                    locationOff = locationOff,
                ),
            canSetUpMap = canSetUpMap,
            now = LocationStates.NOW,
            renderers = renderers,
            actions = LocationMapActions(onCheckIn = {}),
            timeZone = TimeZone.UTC,
            initialView = view,
            offlineStatus = offlineStatus(),
        )
    }

    private fun memberScene(
        memberId: String,
        uiState: LocationMapUiState,
        view: PanelView = PanelView.Folded,
        fontScale: Float = 1f,
    ) = Scene(fontScale = fontScale) {
        LocationMemberContent(
            memberId = memberId,
            uiState = uiState,
            map = LoadState.Content(LocationStates.readyMap, LocationStates.LOADED_AT),
            canSetUpMap = false,
            now = LocationStates.NOW,
            renderers = plainRenderers,
            actions = LocationMemberActions(onMessage = {}),
            timeZone = TimeZone.UTC,
            initialView = view,
        )
    }

    /** B.1: Ola at School, Tomek and Jan sharing, Ewa paused until 18:00, and Anna herself. */
    private val family =
        LocationStates.sharing + MemberOnMap(LocationStates.ewa, SharingState.Paused, LocationStates.annasPause.pausedUntil, latest = null)

    /** A big family: Ola and Hania at School together, Jan low on battery, he and Marek on the move. */
    private val busy =
        family.map { if (it.member.id == "m4") it.moving() else it } +
            LocationStates.sharing.filterNot { it.isYou }.mapIndexed { index, onMap ->
                onMap
                    .copy(member = onMap.member.copy(id = "more-$index", displayName = listOf("Hania", "Marek", "Zosia")[index % 3]))
                    .let { if (index == 1) it.moving() else it }
            }

    private fun MemberOnMap.moving() = copy(latest = latest?.copy(moving = true))

    /** B.2: Jan's location off, last seen at 14:02. */
    private val janOff =
        family.map { onMap ->
            if (onMap.member.id != "m4") {
                onMap
            } else {
                onMap.copy(sharing = SharingState.LocationOff, latest = onMap.latest?.copy(recordedAt = LocationStates.NOW - 33.minutes))
            }
        }

    /** Ola's day at [view], or [positions] instead; with [yours], Anna's own, the delete's question open with [asking]. */
    private fun history(
        view: PanelView = PanelView.Folded,
        positions: LoadState<List<PathPoint>> = LoadState.Content(LocationStates.olasDay, LocationStates.LOADED_AT),
        day: LocalDate = LocationStates.TODAY,
        historyDays: Int = 7,
        onTheMap: List<MemberOnMap> = family,
        yours: Boolean = false,
        asking: Boolean = false,
        optionsOpen: Boolean = false,
        renderers: FamilyMapRenderers = plainRenderers,
        fontScale: Float = 1f,
    ) = Scene(frozen = positions == LoadState.Loading, fontScale = fontScale) {
        val member = if (yours) LocationStates.anna else LocationStates.ola
        LocationHistoryContent(
            memberId = member.id,
            uiState =
                LocationHistoryUiState(
                    today = LocationStates.TODAY,
                    day = day,
                    member = member,
                    positions = positions,
                    historyDays = historyDays,
                    isYou = yours,
                    askingToDelete = asking,
                ),
            mapUiState = mapState(onTheMap),
            map = LoadState.Content(LocationStates.readyMap, LocationStates.LOADED_AT),
            now = LocationStates.NOW,
            renderers = renderers,
            actions = LocationHistoryActions(onCheckIn = {}, onMessage = {}),
            timeZone = TimeZone.UTC,
            initialView = view,
            panels = remember { HistoryPanels().apply { this.optionsOpen = optionsOpen } },
        )
    }

    /** A busy day: from Home to School, the pool and back to School until now, with a time not shared in between. */
    private val busyDay =
        LoadState.Content(
            listOf(
                point("00:05", LocationStates.home.centre),
                point("00:40", LocationStates.home.centre),
                point("01:20", LocationStates.home.centre),
                point("06:50", LocationStates.home.centre),
                point("07:20", LocationStates.home.centre),
            ) + LocationStates.olasDay +
                listOf(
                    point("09:15", LocationStates.pool.centre),
                    point("09:55", LocationStates.pool.centre),
                    point("10:35", LocationStates.pool.centre),
                    point("10:50", LatLng(52.2350, 21.0200)),
                    point("11:05", LatLng(52.2330, 21.0300)),
                    point("11:40", LatLng(52.2330, 21.0300)),
                    point("13:10", LocationStates.school.centre),
                    point("13:50", LocationStates.school.centre),
                    point("14:32", LocationStates.school.centre),
                ),
            LocationStates.LOADED_AT,
        )

    private val notShared =
        LoadState.Error(ApiProblemException(ApiProblem("/problems/not-shared-with-you", "Not shared with you", 403), Headers.Empty))

    /** The permission set-up's [step] on [phone], on a phone that needs them all. */
    private fun setup(
        step: SetupStep,
        phone: PhoneReadiness = PhoneReadiness(),
        purpose: SetupPurpose = SetupPurpose.Sharing,
        words: SetupWords = androidSetupWords,
        childWithoutControl: Boolean = false,
        fontScale: Float = 1f,
        turnOnFor: TurnOnFor? = null,
    ) = Scene(fontScale = fontScale) {
        LocationSetupContent(
            uiState =
                LocationSetupUiState(
                    step = step,
                    number = step.ordinal + 1,
                    count = SetupStep.entries.size,
                    atStart = PhoneReadiness(batteryOptimised = true, unusedAppRestrictions = true),
                    phone = phone,
                    backgroundOption = "Allow all the time".takeIf { words == androidSetupWords },
                    childWithoutControl = childWithoutControl,
                    purpose = purpose,
                    words = words,
                    connections = LocationStates.annaKnown,
                    turnOn = turnOnFor?.let { TurnOnUiState(it, TurnOnQuestion(it, annasLocationOff, 1, LocationStates.annaKnown)) },
                ),
            actions = LocationSetupActions(),
        )
    }

    private val notAllowed = PhoneReadiness(location = false)

    /** Anna's one location switch is off; Tomek, Jan and Ewa were chosen before. */
    private val annasLocationOff =
        (
            sharingState(LocationStates.annasSharing.copy(location = LocationSwitch.Off, stopped = true)).sharing as LoadState.Content
        ).data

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
            "location-map" to mapScene(mapState(family)),
            "location-map-open" to mapScene(mapState(family), PanelView.Open),
            "location-map-only" to mapScene(mapState(family), PanelView.OnlyMap),
            "location-map-busy" to mapScene(mapState(busy)),
            "location-map-busy-open" to mapScene(mapState(busy), PanelView.Open),
            "location-map-paused" to mapScene(mapState(annaIs(SharingState.Paused)), settings = LocationStates.annasPause),
            "location-map-off" to
                mapScene(mapState(annaIs(SharingState.NotSharing)), settings = LocationStates.annasSharing.copy(stopped = true)),
            "location-map-offline" to mapScene(mapState(family), offlineStatus = { offlineStatus(asOf = "14:02") }),
            "location-map-text-200" to mapScene(mapState(busy), fontScale = 2f),
            "location-map-open-text-200" to mapScene(mapState(busy), PanelView.Open, fontScale = 2f),
            "location-map-phone-location-off" to mapScene(mapState(family), locationOff = true),
            "location-map-may-stop" to mapScene(mapState(family), missing = listOf(MissingSetting.Background)),
            "location-map-may-stop-iphone" to
                mapScene(
                    mapState(family),
                    missing = listOf(MissingSetting.Background, MissingSetting.BackgroundRefresh, MissingSetting.PreciseLocation),
                    words = iphoneSetupWords,
                ),
            "location-map-every-state" to mapScene(mapState(LocationStates.everyState), PanelView.Open),
            "location-map-nobody" to mapScene(mapState(emptyList()), PanelView.Open),
            "location-map-not-set-up" to mapScene(mapState(), map = LocationStates.mapNotSetUp),
            "location-map-failed-admin" to
                mapScene(
                    mapState(),
                    map = LocationStates.readyMap.copy(source = MapSource.MapTiler),
                    canSetUpMap = true,
                    renderers = failingRenderers,
                ),
            "location-member" to memberScene("m2", mapState(family)),
            "location-member-open" to memberScene("m2", mapState(family), PanelView.Open),
            "location-member-text-200" to memberScene("m2", mapState(family), fontScale = 2f),
            "location-member-open-text-200" to memberScene("m2", mapState(family), PanelView.Open, fontScale = 2f),
            "location-member-off" to memberScene("m4", mapState(janOff), PanelView.Open),
            "location-member-paused" to memberScene("m5", mapState(family), PanelView.Open),
            "location-history" to history(),
            "location-history-open" to history(PanelView.Open),
            "location-history-only-map" to history(PanelView.OnlyMap),
            "location-history-busy" to history(PanelView.Open, busyDay),
            "location-history-text-200" to history(positions = busyDay, fontScale = 2f),
            "location-history-open-text-200" to history(PanelView.Open, busyDay, fontScale = 2f),
            "location-history-options" to history(optionsOpen = true),
            "location-history-yours" to history(yours = true),
            "location-history-yours-options" to history(yours = true, optionsOpen = true),
            "location-history-delete" to history(yours = true, asking = true),
            "location-history-loading" to history(PanelView.Open, LoadState.Loading),
            "location-history-empty" to
                history(PanelView.Open, LoadState.Content(emptyList(), LocationStates.LOADED_AT), day = LocalDate(2026, 12, 16)),
            "location-history-newest-only" to
                history(PanelView.Open, LoadState.Content(emptyList(), LocationStates.LOADED_AT), historyDays = 0),
            "location-history-not-shared" to
                history(
                    PanelView.Open,
                    notShared,
                    onTheMap = listOf(LocationStates.you, MemberOnMap(LocationStates.ola, SharingState.NotSharing, null, latest = null)),
                ),
            "location-history-error" to history(PanelView.Open, LoadState.Error(IllegalStateException("offline"))),
            "location-history-map-failed" to history(renderers = failingRenderers),
            "location-setup-location" to setup(SetupStep.Location),
            "location-setup-location-child" to setup(SetupStep.Location, childWithoutControl = true),
            "location-setup-location-text-200" to setup(SetupStep.Location, fontScale = 2f),
            "location-reminders-offer" to setup(SetupStep.Location, purpose = SetupPurpose.OwnRemindersOffer),
            "location-reminders-offer-text-200" to
                setup(SetupStep.Location, purpose = SetupPurpose.OwnRemindersOffer, fontScale = 2f),
            "location-connections-offer" to setup(SetupStep.Location, purpose = SetupPurpose.ConnectionsOffer),
            "location-connections-offer-text-200" to
                setup(SetupStep.Location, purpose = SetupPurpose.ConnectionsOffer, fontScale = 2f),
            "location-turn-on" to setup(SetupStep.Location, notAllowed, purpose = SetupPurpose.TurnOn, turnOnFor = TurnOnFor.Switch),
            "location-turn-on-text-200" to
                setup(SetupStep.Location, notAllowed, purpose = SetupPurpose.TurnOn, turnOnFor = TurnOnFor.Switch, fontScale = 2f),
            "location-turn-on-reminder" to
                setup(SetupStep.Location, notAllowed, purpose = SetupPurpose.TurnOn, turnOnFor = TurnOnFor.Reminder("Buy batteries")),
            "location-turn-on-iphone" to
                setup(
                    SetupStep.Location,
                    notAllowed,
                    purpose = SetupPurpose.TurnOn,
                    turnOnFor = TurnOnFor.Switch,
                    words = iphoneSetupWords,
                ),
            "location-turn-on-background" to setup(SetupStep.Background, purpose = SetupPurpose.TurnOn),
            "location-setup-background" to setup(SetupStep.Background),
            "location-setup-background-text-200" to setup(SetupStep.Background, fontScale = 2f),
            "location-setup-location-iphone" to setup(SetupStep.Location, words = iphoneSetupWords),
            "location-setup-background-iphone" to setup(SetupStep.Background, words = iphoneSetupWords),
            "location-setup-background-iphone-text-200" to
                setup(SetupStep.Background, words = iphoneSetupWords, fontScale = 2f),
            "location-setup-battery" to setup(SetupStep.Battery, PhoneReadiness(batteryOptimised = true)),
            "location-setup-xiaomi" to setup(SetupStep.Maker, PhoneReadiness(maker = PhoneMaker.Xiaomi)),
            "location-setup-physical-activity" to setup(SetupStep.PhysicalActivity),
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
                            setContent { LocationHost(mode) { WithFontScale(scene.fontScale) { scene.content() } } }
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
