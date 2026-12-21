package com.nothomealone.location.ui.history

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.PathPoint
import com.nothomealone.location.data.isNotSharedWithYou
import com.nothomealone.location.map.FamilyMap
import com.nothomealone.location.map.FamilyMapRenderers
import com.nothomealone.location.map.FamilyMapSpec
import com.nothomealone.location.map.MapFocus
import com.nothomealone.location.map.MapMarker
import com.nothomealone.location.map.MapPath
import com.nothomealone.location.sharing.failureText
import com.nothomealone.location.ui.FamilyMapArea
import com.nothomealone.location.ui.MapWithSheet
import com.nothomealone.location.ui.rememberMapLook
import com.nothomealone.members.Member
import com.nothomealone.notifications.shortWeekday
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_chevron_left
import com.nothomealone.resources.ic_chevron_right
import com.nothomealone.resources.ic_eye_off
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.location_history_day_after
import com.nothomealone.resources.location_history_day_before
import com.nothomealone.resources.location_history_first
import com.nothomealone.resources.location_history_first_today
import com.nothomealone.resources.location_history_foot_note
import com.nothomealone.resources.location_history_gap
import com.nothomealone.resources.location_history_kept
import com.nothomealone.resources.location_history_kept_newest_only
import com.nothomealone.resources.location_history_load_failed
import com.nothomealone.resources.location_history_moving_again
import com.nothomealone.resources.location_history_newest
import com.nothomealone.resources.location_history_none
import com.nothomealone.resources.location_history_not_shared
import com.nothomealone.resources.location_history_not_shared_unnamed
import com.nothomealone.resources.location_history_stopped
import com.nothomealone.resources.location_history_timeline
import com.nothomealone.resources.location_history_title
import com.nothomealone.resources.location_history_title_unknown
import com.nothomealone.resources.location_history_today
import com.nothomealone.resources.location_history_yesterday
import com.nothomealone.resources.location_phone_history_other_day
import com.nothomealone.resources.location_sharing_history_delete
import com.nothomealone.resources.location_sharing_history_deleted
import com.nothomealone.resources.mobile_dates_day_month
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.memberColor
import com.nothomealone.shoppinglist.ui.RefreshableLists
import com.nothomealone.states.ScreenState
import com.nothomealone.states.clockTime
import com.nothomealone.text.shortMonthName
import com.nothomealone.time.deviceTimeZone
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.components.initials
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import kotlinx.datetime.DateTimeUnit
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlinx.datetime.minus
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/**
 * Design 1.4, a member's history, pushed from their card or from Your history: [LocationHistoryContent] wired to
 * [viewModel]; its delete says it is done, or why not, in a snackbar.
 */
@Composable
fun LocationHistoryScreen(
    memberId: String,
    navigator: ShellNavigator,
    viewModel: LocationHistoryViewModel = koinViewModel(key = "location-history-$memberId") { parametersOf(memberId) },
    renderers: FamilyMapRenderers = koinInject(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val look = rememberMapLook()
    val map by remember(look) { viewModel.map(look) }.collectAsStateWithLifecycle(LoadState.Loading)
    val snackbar = rememberSnackbarHostState()
    LaunchedEffect(viewModel) {
        viewModel.notices.collect { notice ->
            when (notice) {
                HistoryNotice.Deleted -> launch { snackbar.show(getString(Res.string.location_sharing_history_deleted)) }
                is HistoryNotice.DeleteFailed -> launch { snackbar.show(getString(failureText(notice.cause))) }
            }
        }
    }
    LocationHistoryContent(
        uiState = uiState,
        map = map,
        renderers = renderers,
        actions =
            LocationHistoryActions(
                onBack = navigator::back,
                onRefresh = viewModel::refresh,
                onRetryMap = { viewModel.refreshMap(look) },
                onDayBefore = viewModel::showDayBefore,
                onDayAfter = viewModel::showDayAfter,
                onDeleteHistory = viewModel::onDeleteHistory,
                onDeleteHistoryConfirmed = viewModel::onDeleteHistoryConfirmed,
                onDeleteHistoryDismissed = viewModel::onDeleteHistoryDismissed,
            ),
        snackbar = snackbar,
    )
}

/** What the history's controls do: [LocationHistoryScreen] wires them; tests pass only those they follow. */
internal class LocationHistoryActions(
    val onBack: () -> Unit = {},
    /** Pull to refresh and "Try again" on the day's positions. */
    val onRefresh: suspend () -> Unit = {},
    /** "Try again" on the map. */
    val onRetryMap: suspend () -> Unit = {},
    val onDayBefore: () -> Unit = {},
    val onDayAfter: () -> Unit = {},
    /** "Delete my history", on the member's own history. */
    val onDeleteHistory: () -> Unit = {},
    val onDeleteHistoryConfirmed: () -> Unit = {},
    val onDeleteHistoryDismissed: () -> Unit = {},
)

/**
 * The member's path on the day shown, in their colour on the map with their newest position, the day picker over
 * the map and the day's times in the sheet under it (design 1.4 on a phone). Times they didn't share with the
 * member leave gaps, and the sheet says so. The sheet ends with how long the family keeps history, the setting the
 * member's card no longer shows, and on the member's own history "Delete my history" (redesign B.2 and B.3), its
 * confirm over the screen and [snackbar] over the sheet's foot.
 */
@Composable
internal fun LocationHistoryContent(
    uiState: LocationHistoryUiState,
    map: LoadState<FamilyMapSpec>,
    renderers: FamilyMapRenderers,
    actions: LocationHistoryActions,
    modifier: Modifier = Modifier,
    timeZone: TimeZone = deviceTimeZone(),
    snackbar: SnackbarHostState = rememberSnackbarHostState(),
) {
    val member = uiState.member
    Column(modifier = modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        TopBar(
            title =
                member?.let { stringResource(Res.string.location_history_title, it.displayName) }
                    ?: stringResource(Res.string.location_history_title_unknown),
            navigation = { TopBarBackButton(onClick = actions.onBack) },
            modifier = Modifier.fillMaxWidth(),
        )
        MapWithSheet(
            sheetFraction = SHEET_HEIGHT,
            map = { mapModifier ->
                FamilyMapArea(map, uiState.canSetUpMap, actions.onRetryMap, renderers, modifier = mapModifier) { spec ->
                    // A path loaded before the member stopped sharing isn't the viewer's to see any more.
                    val points = (uiState.positions as? LoadState.Content)?.data?.takeUnless { uiState.positions.isNotSharedWithYou() }
                    PathMap(spec, member, uiState.day, points.orEmpty(), renderers)
                }
            },
            overMap = { DayPicker(uiState, actions, Modifier.align(Alignment.TopCenter).padding(NhaSpacing.space3)) },
            sheetModifier = Modifier.testTag("location-history-sheet"),
            modifier = Modifier.weight(1f).fillMaxWidth(),
        ) {
            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                DayTimes(uiState, actions, timeZone)
                SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
            }
            HistoryFoot(uiState, actions)
        }
    }
    DeleteHistoryDialog(
        visible = uiState.askingToDelete,
        busy = uiState.deleting,
        onConfirm = actions.onDeleteHistoryConfirmed,
        onDismiss = actions.onDeleteHistoryDismissed,
    )
}

/** Under a hairline: how long the family keeps history, and on the member's own history "Delete my history". */
@Composable
private fun HistoryFoot(
    uiState: LocationHistoryUiState,
    actions: LocationHistoryActions,
) {
    val days = uiState.historyDays
    if (days == null && !uiState.isYou) return
    Box(modifier = Modifier.fillMaxWidth().height(NhaBorderWidth.borderWidth).background(NhaTheme.colors.border))
    Column(
        modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space2),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
    ) {
        if (days != null) {
            Text(
                text =
                    if (days == 0) {
                        stringResource(Res.string.location_history_kept_newest_only)
                    } else {
                        pluralStringResource(Res.plurals.location_history_kept, days, days)
                    },
                style = NhaTheme.typography.bodySm,
                color = NhaTheme.colors.mutedForeground,
                modifier = Modifier.testTag("location-history-kept"),
            )
        }
        if (uiState.isYou) {
            Button(
                text = stringResource(Res.string.location_sharing_history_delete),
                onClick = actions.onDeleteHistory,
                variant = ButtonVariant.DangerGhost,
                leadingIcon = Res.drawable.ic_trash_2,
                enabled = !uiState.deleting,
                modifier = Modifier.testTag("location-delete-history"),
            )
        }
    }
}

/** The day's path in the member's colour, with a marker at its newest position; everything framed, once a [day]. */
@Composable
private fun PathMap(
    spec: FamilyMapSpec,
    member: Member?,
    day: LocalDate?,
    points: List<PathPoint>,
    renderers: FamilyMapRenderers,
) {
    val colour = memberColor(member?.colour).color
    val newest = points.lastOrNull()
    val markers =
        if (member == null || newest == null) {
            emptyList()
        } else {
            listOf(
                MapMarker(
                    id = member.id,
                    position = newest.position,
                    accuracyMeters = newest.accuracyMeters,
                    initials = initials(member.displayName),
                    colour = colour,
                    selected = true,
                ),
            )
        }
    FamilyMap(
        spec = spec,
        markers = markers,
        path = MapPath(points.map { it.position }, colour).takeIf { member != null },
        // Keyed by the day, so a path that grows as they move leaves the member's panning be.
        focus = MapFocus.Everything(key = day),
        renderers = renderers,
        modifier = Modifier.fillMaxSize(),
    )
}

/** Day before and Day after, around the day shown: never past today, nor before the oldest day kept. */
@Composable
private fun DayPicker(
    uiState: LocationHistoryUiState,
    actions: LocationHistoryActions,
    modifier: Modifier = Modifier,
) {
    val today = uiState.today ?: return
    val day = uiState.day ?: return
    val shape = RoundedCornerShape(NhaRadius.full)
    Row(
        modifier =
            modifier
                .background(NhaTheme.colors.popover, shape)
                .border(NhaBorderWidth.borderWidth, NhaTheme.colors.border, shape)
                .padding(horizontal = NhaSpacing.space1)
                .testTag("location-history-days"),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconButton(
            icon = Res.drawable.ic_chevron_left,
            contentDescription = stringResource(Res.string.location_history_day_before),
            onClick = actions.onDayBefore,
            enabled = uiState.canGoBack,
            modifier = Modifier.testTag("location-history-day-before"),
        )
        Text(
            text = dayLabel(day, today),
            style = NhaTheme.typography.label,
            color = NhaTheme.colors.foreground,
            textAlign = TextAlign.Center,
            singleLine = true,
            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        )
        IconButton(
            icon = Res.drawable.ic_chevron_right,
            contentDescription = stringResource(Res.string.location_history_day_after),
            onClick = actions.onDayAfter,
            enabled = uiState.canGoOn,
            modifier = Modifier.testTag("location-history-day-after"),
        )
    }
}

/** The day picker's label: "Today, 19 Dec", "Yesterday, 18 Dec", "Wed, 16 Dec". */
@Composable
private fun dayLabel(
    day: LocalDate,
    today: LocalDate,
): String {
    val date = stringResource(Res.string.mobile_dates_day_month, day.day.toString(), stringResource(shortMonthName(day.month)))
    return when (day) {
        today -> stringResource(Res.string.location_history_today, date)
        today.minus(1, DateTimeUnit.DAY) -> stringResource(Res.string.location_history_yesterday, date)
        else -> stringResource(Res.string.location_phone_history_other_day, stringResource(shortWeekday(day.dayOfWeek)), date)
    }
}

/** The sheet: the day's times, newest first, or why there are none; then the gaps' foot note. */
@Composable
private fun DayTimes(
    uiState: LocationHistoryUiState,
    actions: LocationHistoryActions,
    timeZone: TimeZone,
) {
    val positions = uiState.positions
    if (positions.isNotSharedWithYou()) {
        NotSharedNow(uiState.member)
        return
    }
    ScreenState(
        state = positions,
        errorTitle = stringResource(Res.string.location_history_load_failed),
        onRetry = actions.onRefresh,
        skeleton = { TimesSkeleton() },
        isEmpty = { it.isEmpty() },
        empty = { NoPositions() },
        timeZone = timeZone,
        modifier = Modifier.fillMaxSize(),
    ) { points ->
        RefreshableLists(onRefresh = actions.onRefresh) {
            Timeline(
                entries = remember(points) { timelineOf(points) },
                isToday = uiState.day == uiState.today,
                // Your own history has no times you didn't share with yourself.
                member = uiState.member?.takeUnless { uiState.isYou },
                timeZone = timeZone,
            )
        }
    }
}

/** The timeline's lines, newest first: a time in bold and what happened, or a gap; then the foot note. */
@Composable
private fun Timeline(
    entries: List<TimelineEntry>,
    isToday: Boolean,
    member: Member?,
    timeZone: TimeZone,
) {
    val timelineLabel = stringResource(Res.string.location_history_timeline)
    LazyColumn(modifier = Modifier.fillMaxSize().semantics { contentDescription = timelineLabel }.testTag("location-history-timeline")) {
        items(entries, key = { it.key() }) { entry ->
            when (entry) {
                is TimelineEntry.At -> TimeLine(clockTime(entry.at, timeZone), momentText(entry.moment, isToday))
                is TimelineEntry.Gap -> GapLine(entry, timeZone)
            }
        }
        if (member != null) item(key = "foot-note") { FootNote(member) }
    }
}

private fun TimelineEntry.key(): String =
    when (this) {
        is TimelineEntry.At -> "${moment.name}-$at"
        is TimelineEntry.Gap -> "gap-$from"
    }

@Composable
private fun momentText(
    moment: TimelineMoment,
    isToday: Boolean,
): String =
    stringResource(
        when (moment) {
            TimelineMoment.Newest -> Res.string.location_history_newest
            TimelineMoment.First -> if (isToday) Res.string.location_history_first_today else Res.string.location_history_first
            TimelineMoment.Stopped -> Res.string.location_history_stopped
            TimelineMoment.MovingAgain -> Res.string.location_history_moving_again
        },
    )

@Composable
private fun TimeLine(
    time: String,
    text: String,
) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space2),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
    ) {
        Text(
            text = time,
            style = NhaTheme.typography.label,
            color = NhaTheme.colors.foreground,
            modifier = Modifier.width(NhaSpacing.space14),
        )
        Text(text = text, style = NhaTheme.typography.body, color = NhaTheme.colors.foreground)
    }
}

/** "Not shared with you 07:10 to 07:41", in a dashed-looking muted box. */
@Composable
private fun GapLine(
    gap: TimelineEntry.Gap,
    timeZone: TimeZone,
) {
    val shape = RoundedCornerShape(NhaRadius.md)
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space1)
                .border(NhaBorderWidth.borderWidth, NhaTheme.colors.border, shape)
                .padding(horizontal = NhaSpacing.space3, vertical = NhaSpacing.space2),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(
            icon = Res.drawable.ic_eye_off,
            contentDescription = null,
            size = NhaSpacing.space3Point5,
            tint = NhaTheme.colors.mutedForeground,
        )
        Text(
            text = stringResource(Res.string.location_history_gap, clockTime(gap.from, timeZone), clockTime(gap.to, timeZone)),
            style = NhaTheme.typography.bodySm,
            color = NhaTheme.colors.mutedForeground,
        )
    }
}

/** Times the member didn't share with the viewer aren't shown. */
@Composable
private fun FootNote(member: Member) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space2),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
    ) {
        Icon(icon = Res.drawable.ic_eye_off, contentDescription = null, size = NhaSpacing.space4, tint = NhaTheme.colors.mutedForeground)
        Text(
            text = stringResource(Res.string.location_history_foot_note, member.displayName),
            style = NhaTheme.typography.bodySm,
            color = NhaTheme.colors.mutedForeground,
        )
    }
}

@Composable
private fun NoPositions() {
    Text(
        text = stringResource(Res.string.location_history_none),
        style = NhaTheme.typography.body,
        color = NhaTheme.colors.mutedForeground,
        modifier =
            Modifier
                .fillMaxWidth()
                .padding(
                    horizontal = NhaSpacing.space4,
                    vertical = NhaSpacing.space2,
                ).testTag("location-history-none"),
    )
}

/** The member stopped sharing with the viewer: their history isn't the viewer's to see now. */
@Composable
private fun NotSharedNow(member: Member?) {
    Alert(
        text =
            member?.let { stringResource(Res.string.location_history_not_shared, it.displayName) }
                ?: stringResource(Res.string.location_history_not_shared_unnamed),
        modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space4).testTag("location-history-not-shared"),
    )
}

/** Lines of a time and a label, while the day first loads (design 11.1). */
@Composable
private fun TimesSkeleton() {
    SkeletonGroup {
        Column(
            modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        ) {
            repeat(SKELETON_ROWS) { Skeleton(modifier = Modifier.fillMaxWidth(LINE_WIDTH).height(NhaSpacing.space4)) }
        }
    }
}

/** The sheet's share of the map's height, as the phone frame draws it. */
private const val SHEET_HEIGHT = 0.45f
private const val SKELETON_ROWS = 3
private const val LINE_WIDTH = 0.6f
