package com.nothomealone.location.ui.map

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import com.nothomealone.auth.MemberRole
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.checkin.CheckInUiState
import com.nothomealone.location.checkin.checkInPanel
import com.nothomealone.location.connections.ConnectionsChoiceUiState
import com.nothomealone.location.connections.ConnectionsChoiceViewModel
import com.nothomealone.location.connections.ConnectionsMeans
import com.nothomealone.location.connections.connectionsKnowPanel
import com.nothomealone.location.connections.saveFailureText
import com.nothomealone.location.reminders.RemindersUiState
import com.nothomealone.location.setup.MissingSetting
import com.nothomealone.location.setup.SetupWords
import com.nothomealone.location.setup.SharingSwitchedOn
import com.nothomealone.location.setup.androidSetupWords
import com.nothomealone.location.setup.mayStopPanel
import com.nothomealone.location.sharing.LocationSharingUiState
import com.nothomealone.location.sharing.LocationSharingViewModel
import com.nothomealone.location.sharing.SharingNotice
import com.nothomealone.location.sharing.YourConnections
import com.nothomealone.location.sharing.YourLocationLinks
import com.nothomealone.location.sharing.checkInsGoToPanel
import com.nothomealone.location.sharing.failureText
import com.nothomealone.location.sharing.pausePanel
import com.nothomealone.location.sharing.shareForAWhilePanel
import com.nothomealone.location.sharing.whoSeesPanel
import com.nothomealone.location.sharing.yourLocationPanel
import com.nothomealone.resources.Res
import com.nothomealone.resources.location_sharing_undo
import com.nothomealone.resources.location_your_location_off_snackbar
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.RefreshOnReturn
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.SnackbarResult
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.getString
import org.koin.compose.koinInject

/** What opens from the family map's dock, over the family. */
internal enum class MapPanel { YourLocation, WhoSeesYou, ConnectionsKnow, ShareForAWhile, Pause, CheckInsGoTo, MayStop, CheckIn }

/** The map's open panel, with those it was opened from, which Back returns to. */
@Stable
internal class MapPanels(
    initial: List<MapPanel> = emptyList(),
) {
    private var stack by mutableStateOf(initial)

    val open: MapPanel? get() = stack.lastOrNull()

    /** The open panel after those it was opened from. */
    val path: List<MapPanel> get() = stack

    /** Opens [panel] from the map, in place of any that is open. */
    fun show(panel: MapPanel) {
        stack = listOf(panel)
    }

    /** Opens the last of [path], over those before it. */
    fun show(path: List<MapPanel>) {
        stack = path
    }

    fun back() {
        stack = stack.dropLast(1)
    }

    fun close() {
        stack = emptyList()
    }

    companion object {
        /** A check-in isn't kept: it is about where the phone was when it opened. */
        val Saver: Saver<MapPanels, Any> =
            listSaver(
                save = { panels -> panels.stack.filter { it != MapPanel.CheckIn }.map { it.name } },
                restore = { names -> MapPanels(names.map(MapPanel::valueOf)) },
            )
    }
}

/** [MapPanels] kept while the map is away behind another screen; [initial] is open from the start. */
@Composable
internal fun rememberMapPanels(initial: MapPanel? = null): MapPanels =
    rememberSaveable(saver = MapPanels.Saver) { MapPanels(listOfNotNull(initial)) }

/** The one of [panels] that is open, or null, also while what it shows isn't in. */
@Composable
internal fun openPanel(
    panels: MapPanels,
    uiState: MapPanelsUiState,
    placeCount: Int,
    timeZone: TimeZone,
    actions: LocationMapActions,
    offline: Boolean,
    onShowEveryone: () -> Unit,
    onOnlyMap: () -> Unit,
): DockPanel? {
    val sharing = (uiState.sharing.sharing as? LoadState.Content)?.data
    val busy = uiState.sharing.busy
    val change = actions.sharing

    val connections =
        YourConnections(
            uiState = uiState.connections,
            means =
                ConnectionsMeans(
                    isChild = sharing?.me?.role == MemberRole.Child,
                    mayTickPlaces = sharing?.me?.role == MemberRole.Parent && sharing.canEdit,
                    offline = offline,
                    locationOff = uiState.locationOff,
                    locationAllowed = uiState.locationAllowed,
                ),
            actions = actions.connections,
        )

    // Once the panel it opens from has closed, over that panel, so Back still returns there.
    fun over(panel: MapPanel): () -> Unit {
        val path = panels.path + panel
        return { panels.show(path) }
    }
    return when (panels.open) {
        null -> {
            null
        }

        MapPanel.YourLocation -> {
            yourLocationPanel(
                uiState = uiState.sharing,
                placeCount = placeCount,
                reminders = uiState.reminders,
                connections = connections,
                timeZone = timeZone,
                actions = change,
                links =
                    YourLocationLinks(
                        onWhoSeesYou = over(MapPanel.WhoSeesYou),
                        onConnectionsKnow = over(MapPanel.ConnectionsKnow),
                        onShareForAWhile = over(MapPanel.ShareForAWhile),
                        onPause = over(MapPanel.Pause),
                        onCheckInsGoTo = over(MapPanel.CheckInsGoTo),
                        onHistory = actions.onOpenHistory,
                        onPlaces = actions.onOpenPlaces,
                        onReminders = actions.onOpenReminders,
                        onShowEveryone = onShowEveryone,
                        onOnlyMap = onOnlyMap,
                    ),
                onClose = panels::back,
            )
        }

        MapPanel.WhoSeesYou -> {
            sharing?.let {
                whoSeesPanel(
                    sharing = it,
                    busy = busy,
                    timeZone = timeZone,
                    actions = change,
                    onShareForAWhile = over(MapPanel.ShareForAWhile),
                    onClose = panels::back,
                )
            }
        }

        MapPanel.ConnectionsKnow -> {
            connectionsKnowPanel(
                uiState = connections.uiState,
                means = connections.means,
                actions = connections.actions,
                onOpenPlaces = actions.onOpenPlaces,
                onClose = panels::back,
            )
        }

        MapPanel.ShareForAWhile -> {
            sharing?.let { shareForAWhilePanel(it, busy, timeZone, onShare = change.onShareForAWhile, onClose = panels::back) }
        }

        MapPanel.Pause -> {
            sharing?.let {
                pausePanel(
                    sharing = it,
                    reminders = uiState.reminders,
                    connections = connections,
                    busy = busy,
                    timeZone = timeZone,
                    onPause = change.onPause,
                    onUseOwnLocation = change.onUseOwnLocation,
                    onClose = panels::back,
                )
            }
        }

        MapPanel.CheckInsGoTo -> {
            sharing?.let { checkInsGoToPanel(it, busy, onSave = change.onCheckInRecipients, onClose = panels::back) }
        }

        MapPanel.MayStop -> {
            if (uiState.missing.isEmpty()) {
                null
            } else {
                mayStopPanel(uiState.missing, uiState.backgroundOption, uiState.setupWords, onFix = actions.onFix, onClose = panels::back)
            }
        }

        MapPanel.CheckIn -> {
            checkInPanel(uiState.checkIn, actions.checkIn, onClose = panels::back)
        }
    }
}

/** What the map's panels draw from. */
internal data class MapPanelsUiState(
    val sharing: LocationSharingUiState = LocationSharingUiState(),
    /** What the phone lacks for sharing in the background, the worst first; none while nothing is, or while the member doesn't share. */
    val missing: List<MissingSetting> = emptyList(),
    /** How Android names "Allow all the time"; null where it doesn't say. */
    val backgroundOption: String? = null,
    val checkIn: CheckInUiState = CheckInUiState(),
    /** The phone's Location is switched off. */
    val locationOff: Boolean = false,
    /** The member's own reminders, for their row and what the phone still sends for them. */
    val reminders: RemindersUiState = RemindersUiState(),
    /** What "Sharing may stop" says in the platform's words. */
    val setupWords: SetupWords = androidSetupWords,
    /** Whether connections may know which ticked places the member is at. */
    val connections: ConnectionsChoiceUiState = ConnectionsChoiceUiState(),
    /** Location is granted to the app on this phone. */
    val locationAllowed: Boolean = true,
)

/**
 * What the member's own sharing says once, followed for as long as the map shows, whether a panel is open or not: Undo
 * on "Location off" and a change still saving as its panel closes answer once it is gone. It closes the panel whose
 * change is saved, and the rest goes on [snackbar]. Once the server accepts that the member's sharing goes on,
 * [switchedOn] starts it from here, where its steps may push. "Location off" also says when the phone is
 * [stillUsedFor] something. Coming back to the app loads the settings again.
 */
@Composable
internal fun SharingNotices(
    navigator: ShellNavigator,
    panels: MapPanels,
    snackbar: SnackbarHostState,
    viewModel: LocationSharingViewModel,
    stillUsedFor: StillUsedFor? = null,
    switchedOn: SharingSwitchedOn = koinInject(),
) {
    val stillUsed by rememberUpdatedState(stillUsedFor)
    LaunchedEffect(viewModel, panels, snackbar) {
        viewModel.notices.collect { notice ->
            when (notice) {
                SharingNotice.SwitchedOn -> {
                    switchedOn.switchedOn(navigator)
                }

                SharingNotice.Paused -> {
                    if (panels.open == MapPanel.Pause) panels.close()
                }

                SharingNotice.SharedForAWhile -> {
                    if (panels.open == MapPanel.ShareForAWhile) panels.close()
                }

                SharingNotice.CheckInRecipientsSaved -> {
                    if (panels.open == MapPanel.CheckInsGoTo) panels.back()
                }

                is SharingNotice.Stopped -> {
                    val off = stillUsed?.stopped ?: Res.string.location_your_location_off_snackbar
                    launch {
                        val said =
                            snackbar.show(
                                getString(off),
                                getString(Res.string.location_sharing_undo),
                            )
                        if (said == SnackbarResult.ActionPerformed) viewModel.onUndoStop(notice.pausedBefore)
                    }
                }

                is SharingNotice.Failed -> {
                    launch { snackbar.show(getString(failureText(notice.cause))) }
                }
            }
        }
    }
    RefreshOnReturn(viewModel) { viewModel.refresh() }
}

/** The panels that show the member's choice about connections, and why a change of it couldn't be saved. */
private val connectionsPanels = setOf(MapPanel.YourLocation, MapPanel.ConnectionsKnow, MapPanel.Pause)

/**
 * Says on [snackbar] that a change of the choice couldn't be saved, when the panel it was made in is gone, and lets a
 * panel that said it forget it as it closes. Coming back to the app loads the choice again.
 */
@Composable
internal fun ConnectionsNotices(
    uiState: ConnectionsChoiceUiState,
    panels: MapPanels,
    snackbar: SnackbarHostState,
    viewModel: ConnectionsChoiceViewModel,
) {
    val open = panels.open
    LaunchedEffect(viewModel, open) { viewModel.onClosed() }
    LaunchedEffect(viewModel, uiState.failure) {
        val failure = uiState.failure
        val choice = uiState.known
        if (failure == null || choice == null || panels.open in connectionsPanels) return@LaunchedEffect
        snackbar.show(getString(saveFailureText(failure, choice)))
        viewModel.onClosed()
    }
    RefreshOnReturn(viewModel) { viewModel.refresh() }
}
