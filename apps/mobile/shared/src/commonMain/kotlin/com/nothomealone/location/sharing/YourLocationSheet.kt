package com.nothomealone.location.sharing

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.LocationHistoryRoute
import com.nothomealone.location.setup.SharingMayStopCard
import com.nothomealone.location.setup.SharingSwitchedOn
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_x
import com.nothomealone.resources.location_sharing_load_failed
import com.nothomealone.resources.location_your_location_title
import com.nothomealone.resources.mobile_components_bottom_sheet_close
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.RefreshOnReturn
import com.nothomealone.states.ScreenState
import com.nothomealone.time.deviceTimeZone
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import kotlinx.datetime.LocalTime
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel

/** Your location's own sheets and snackbar, kept by its host so its notices reach them while it is closed too. */
internal class YourLocationState(
    val sheets: YourLocationSheets,
    val snackbar: SnackbarHostState,
)

/** A [YourLocationState] kept for as long as its host shows. */
@Composable
internal fun rememberYourLocationState(): YourLocationState {
    val sheets = rememberYourLocationSheets()
    val snackbar = rememberSnackbarHostState()
    return remember(sheets.pause, sheets.share, sheets.checkIns, snackbar) { YourLocationState(sheets, snackbar) }
}

/**
 * Your location's notices, followed by its host for as long as the map shows, not only while the sheet is [open]: Undo
 * on "Location off" and a change still saving as the sheet closes answer once it is gone. They close [state]'s sheets,
 * show a failure over the sheet's foot while it is open, else over [closedSnackbar], or call [onTurnedOff]; once the
 * server accepts that the member's sharing goes on, [switchedOn] starts it from here, where its steps may push. Coming
 * back to the app loads the settings again, so the capsule is current too.
 */
@Composable
internal fun YourLocationNotices(
    navigator: ShellNavigator,
    state: YourLocationState,
    open: Boolean,
    closedSnackbar: SnackbarHostState,
    onTurnedOff: (undo: () -> Unit) -> Unit,
    viewModel: LocationSharingViewModel = koinViewModel(key = "location-sharing"),
    switchedOn: SharingSwitchedOn = koinInject(),
) {
    val turnedOff by rememberUpdatedState(onTurnedOff)
    val isOpen by rememberUpdatedState(open)
    val whileClosed by rememberUpdatedState(closedSnackbar)
    LaunchedEffect(viewModel, state) {
        viewModel.notices.collect { notice ->
            when (notice) {
                SharingNotice.SwitchedOn -> {
                    switchedOn.switchedOn(navigator)
                }

                SharingNotice.Paused -> {
                    launch { state.sheets.pause.hide() }
                }

                SharingNotice.SharedForAWhile -> {
                    launch { state.sheets.share.hide() }
                }

                is SharingNotice.Stopped -> {
                    turnedOff { viewModel.onUndoStop(notice.pausedBefore) }
                }

                is SharingNotice.Failed -> {
                    val snackbar = if (isOpen) state.snackbar else whileClosed
                    launch { snackbar.show(getString(failureText(notice.cause))) }
                }
            }
        }
    }
    RefreshOnReturn(viewModel) { viewModel.refresh() }
}

/**
 * B.3: Your location, opened from the capsule: your state and its one control, who sees you, check-ins and your
 * history, over [state]'s sheets and snackbar. Its host follows its notices with [YourLocationNotices].
 *
 * It scrolls itself under its head, so a host sheet shouldn't scroll it again; failures show over its own foot.
 */
@Composable
internal fun YourLocationSheet(
    navigator: ShellNavigator,
    state: YourLocationState,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
    viewModel: LocationSharingViewModel = koinViewModel(key = "location-sharing"),
    mayStop: @Composable () -> Unit = { SharingMayStopCard() },
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    YourLocationContent(
        uiState = uiState,
        actions =
            LocationSharingActions(
                onRefresh = viewModel::refresh,
                onShareWith = viewModel::onShareWith,
                onCheckInRecipient = viewModel::onCheckInRecipient,
                onPause = viewModel::onPause,
                onTurnOn = viewModel::onTurnOn,
                onTurnOff = viewModel::onStop,
                onShareForAWhile = viewModel::onShareForAWhile,
                onEndTemporaryShare = viewModel::onEndTemporaryShare,
                onOpenHistory = { memberId -> navigator.push(LocationHistoryRoute(memberId)) },
            ),
        snackbar = state.snackbar,
        onClose = onClose,
        sheets = state.sheets,
        modifier = modifier,
        topCard = mayStop,
    )
}

/**
 * [YourLocationSheet] with its own [YourLocationNotices], always open, wired to [viewModel]: Off calls [onTurnedOff],
 * and [mayStop] ("Sharing may stop") stands above it.
 */
@Composable
internal fun YourLocation(
    navigator: ShellNavigator,
    onClose: () -> Unit,
    onTurnedOff: (undo: () -> Unit) -> Unit,
    modifier: Modifier = Modifier,
    viewModel: LocationSharingViewModel = koinViewModel(key = "location-sharing"),
    switchedOn: SharingSwitchedOn = koinInject(),
    mayStop: @Composable () -> Unit = { SharingMayStopCard() },
) {
    val state = rememberYourLocationState()
    YourLocationNotices(
        navigator = navigator,
        state = state,
        open = true,
        closedSnackbar = state.snackbar,
        onTurnedOff = onTurnedOff,
        viewModel = viewModel,
        switchedOn = switchedOn,
    )
    YourLocationSheet(
        navigator = navigator,
        state = state,
        onClose = onClose,
        modifier = modifier,
        viewModel = viewModel,
        mayStop = mayStop,
    )
}

/** The sheets Your location opens over itself: the pause, "Share for a while" and whom check-ins go to. */
internal class YourLocationSheets(
    val pause: BottomSheetState,
    val share: BottomSheetState,
    val checkIns: BottomSheetState,
)

@Composable
internal fun rememberYourLocationSheets(
    pause: BottomSheetState = rememberBottomSheetState(),
    share: BottomSheetState = rememberBottomSheetState(),
    checkIns: BottomSheetState = rememberBottomSheetState(),
): YourLocationSheets = YourLocationSheets(pause, share, checkIns)

/** What Your location's controls do: [YourLocation] wires them to the ViewModel; tests pass only those they follow. */
internal class LocationSharingActions(
    /** "Try again" and coming back. */
    val onRefresh: suspend () -> Unit = {},
    val onShareWith: (memberId: String, on: Boolean) -> Unit = { _, _ -> },
    val onCheckInRecipient: (memberId: String, picked: Boolean) -> Unit = { _, _ -> },
    val onPause: (PauseLength, LocalTime) -> Unit = { _, _ -> },
    val onTurnOn: () -> Unit = {},
    val onTurnOff: () -> Unit = {},
    val onShareForAWhile: (memberIds: List<String>, ShareLength, LocalTime) -> Unit = { _, _, _ -> },
    val onEndTemporaryShare: (shareId: String) -> Unit = {},
    val onOpenHistory: (memberId: String) -> Unit = {},
)

/**
 * Your location as drawn from [uiState] (B.3): the head with Close ([onClose]), then [topCard] ("Sharing
 * may stop"), your state with its On / Paused / Off control, who sees you, check-ins and your history; over them the
 * pause, share-for-a-while and check-in sheets, and [snackbar] over its foot.
 */
@Composable
internal fun YourLocationContent(
    uiState: LocationSharingUiState,
    actions: LocationSharingActions,
    snackbar: SnackbarHostState,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
    sheets: YourLocationSheets = rememberYourLocationSheets(),
    timeZone: TimeZone = deviceTimeZone(),
    topCard: @Composable () -> Unit = {},
) {
    Box(modifier = modifier.fillMaxWidth().testTag("location-your-location")) {
        Column(modifier = Modifier.fillMaxWidth()) {
            SheetHead(onClose)
            ScreenState(
                state = uiState.sharing,
                errorTitle = stringResource(Res.string.location_sharing_load_failed),
                onRetry = actions.onRefresh,
                skeleton = { YourLocationSkeleton() },
                timeZone = timeZone,
            ) { sharing ->
                YourLocationBody(sharing, uiState.busy, timeZone, actions, sheets, topCard)
            }
        }
        SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
    }
    (uiState.sharing as? LoadState.Content)?.data?.let { sharing ->
        YourLocationSheetsOver(sharing, uiState.busy, timeZone, snackbar, sheets, actions)
    }
}

/** The design's `.sh-head`: "Your location" and Close. */
@Composable
private fun SheetHead(onClose: () -> Unit) {
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .heightIn(min = NhaSpacing.space12)
                .padding(start = NhaSpacing.space4, end = NhaSpacing.space1),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = stringResource(Res.string.location_your_location_title),
            style = NhaTheme.typography.sectionTitle,
            color = NhaTheme.colors.foreground,
            modifier = Modifier.weight(1f).semantics { heading() },
        )
        IconButton(
            icon = Res.drawable.ic_x,
            contentDescription = stringResource(Res.string.mobile_components_bottom_sheet_close),
            onClick = onClose,
            modifier = Modifier.testTag("location-your-location-close"),
        )
    }
}

/** The pause, "Share for a while" and "Check-ins go to" sheets, each opened from its control. */
@Composable
private fun YourLocationSheetsOver(
    sharing: YourSharing,
    busy: Boolean,
    timeZone: TimeZone,
    snackbar: SnackbarHostState,
    sheets: YourLocationSheets,
    actions: LocationSharingActions,
) {
    PauseSheet(state = sheets.pause, sharing = sharing, busy = busy, timeZone = timeZone, snackbar = snackbar, onPause = actions.onPause)
    ShareForAWhileSheet(
        state = sheets.share,
        sharing = sharing,
        busy = busy,
        timeZone = timeZone,
        snackbar = snackbar,
        onShare = actions.onShareForAWhile,
    )
    CheckInRecipientsSheet(state = sheets.checkIns, sharing = sharing, busy = busy, onCheckInRecipient = actions.onCheckInRecipient)
}
