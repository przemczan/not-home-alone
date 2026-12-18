package com.nothomealone.settings.sessions

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.composeunstyled.Text
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_sessions_cancel
import com.nothomealone.resources.accounts_sessions_device_app
import com.nothomealone.resources.accounts_sessions_device_browser_on_system
import com.nothomealone.resources.accounts_sessions_device_unknown
import com.nothomealone.resources.accounts_sessions_last_used
import com.nothomealone.resources.accounts_sessions_load_failed
import com.nothomealone.resources.accounts_sessions_shared_device
import com.nothomealone.resources.accounts_sessions_sign_out_everywhere_body
import com.nothomealone.resources.accounts_sessions_sign_out_everywhere_confirm
import com.nothomealone.resources.accounts_sessions_sign_out_everywhere_title
import com.nothomealone.resources.accounts_sessions_signed_in
import com.nothomealone.resources.accounts_sessions_this_device
import com.nothomealone.resources.accounts_settings_mobile_app_on_device
import com.nothomealone.resources.accounts_settings_mobile_date_and_time
import com.nothomealone.resources.accounts_settings_mobile_end_all_sessions
import com.nothomealone.resources.accounts_settings_mobile_end_session
import com.nothomealone.resources.accounts_settings_mobile_now
import com.nothomealone.resources.accounts_settings_mobile_sessions_intro
import com.nothomealone.resources.accounts_settings_mobile_system_last_used
import com.nothomealone.resources.accounts_settings_mobile_system_signed_in
import com.nothomealone.resources.accounts_states_loading
import com.nothomealone.resources.common_account_menu_sessions
import com.nothomealone.resources.common_errors_generic
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.resources.ic_monitor
import com.nothomealone.resources.ic_smartphone
import com.nothomealone.resources.mobile_newer_app_date
import com.nothomealone.resources.mobile_notifications_day_and_month
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.ScreenState
import com.nothomealone.states.clockTime
import com.nothomealone.today.monthName
import com.nothomealone.ui.components.Badge
import com.nothomealone.ui.components.BadgeTone
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Card
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogAction
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.PullToRefresh
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import kotlin.time.Clock
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Instant

/** Sessions (design 5.6), pushed from Settings: [SessionsContent] wired to [viewModel], its notices shown as snackbars. */
@Composable
internal fun SessionsScreen(
    navigator: ShellNavigator,
    viewModel: SessionsViewModel = koinViewModel(),
    clock: Clock = koinInject(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()

    LaunchedEffect(viewModel) {
        viewModel.notices.collect { notice ->
            launch { snackbar.show(getString(noticeText(notice))) }
        }
    }

    SessionsContent(
        uiState = uiState,
        snackbar = snackbar,
        now = clock.now(),
        actions =
            SessionsActions(
                onBack = navigator::back,
                onRefresh = viewModel::refresh,
                onEndSession = viewModel::onEndSession,
                onEndAllSessions = viewModel::onEndAllSessions,
                onEndAllConfirmed = viewModel::onEndAllConfirmed,
                onEndAllDismissed = viewModel::onEndAllDismissed,
            ),
    )
}

// As the web's error under the list: a refusal says something went wrong, no answer says the server is out of reach.
private fun noticeText(notice: SessionsNotice) =
    when (notice) {
        is SessionsNotice.EndFailed -> {
            if (notice.cause is ApiProblemException) Res.string.common_errors_generic else Res.string.common_server_unreachable
        }
    }

/** What the screen's controls do: [SessionsScreen] wires them to the ViewModel; tests pass only those they follow. */
internal class SessionsActions(
    val onBack: () -> Unit = {},
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    val onEndSession: (OwnSession) -> Unit = {},
    val onEndAllSessions: () -> Unit = {},
    val onEndAllConfirmed: () -> Unit = {},
    val onEndAllDismissed: () -> Unit = {},
)

/**
 * The sessions as drawn from [uiState] (design 5.6): what the screen is for, a card per device in the
 * order given, and "End all sessions", which asks with the web's dialog first. [now] and [timeZone] say
 * when each was last used.
 */
@Composable
internal fun SessionsContent(
    uiState: SessionsUiState,
    actions: SessionsActions,
    snackbar: SnackbarHostState,
    now: Instant,
    modifier: Modifier = Modifier,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
) {
    Column(modifier = modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        TopBar(
            title = stringResource(Res.string.common_account_menu_sessions),
            navigation = { TopBarBackButton(onClick = actions.onBack) },
            modifier = Modifier.fillMaxWidth(),
        )
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            ScreenState(
                state = uiState.sessions,
                errorTitle = stringResource(Res.string.accounts_sessions_load_failed),
                onRetry = actions.onRefresh,
                skeleton = { SessionsSkeleton() },
                timeZone = timeZone,
            ) { sessions ->
                SessionsList(
                    sessions = sessions,
                    endingAll = uiState.endingAll,
                    actions = actions,
                    now = now,
                    timeZone = timeZone,
                )
            }
            SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
        }
    }
    Dialog(
        visible = uiState.confirmingEndAll,
        title = stringResource(Res.string.accounts_sessions_sign_out_everywhere_title),
        text = stringResource(Res.string.accounts_sessions_sign_out_everywhere_body),
        confirm = DialogAction(stringResource(Res.string.accounts_sessions_sign_out_everywhere_confirm), actions.onEndAllConfirmed),
        dismiss = DialogAction(stringResource(Res.string.accounts_sessions_cancel), actions.onEndAllDismissed),
        destructive = true,
    )
}

@Composable
private fun SessionsList(
    sessions: List<OwnSession>,
    endingAll: Boolean,
    actions: SessionsActions,
    now: Instant,
    timeZone: TimeZone,
) {
    val scope = rememberCoroutineScope()
    var refreshing by remember { mutableStateOf(false) }
    val navigationBars = WindowInsets.navigationBars.asPaddingValues()
    PullToRefresh(
        refreshing = refreshing,
        onRefresh = {
            scope.launch {
                refreshing = true
                try {
                    actions.onRefresh()
                } finally {
                    refreshing = false
                }
            }
        },
        modifier = Modifier.fillMaxSize(),
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding =
                PaddingValues(
                    start = NhaSpacing.space4,
                    end = NhaSpacing.space4,
                    top = NhaSpacing.space4,
                    bottom = NhaSpacing.space4 + navigationBars.calculateBottomPadding(),
                ),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        ) {
            item(key = "intro") {
                Text(
                    text = stringResource(Res.string.accounts_settings_mobile_sessions_intro),
                    style = NhaTheme.typography.bodySm,
                    color = NhaTheme.colors.mutedForeground,
                )
            }
            items(sessions, key = { it.id }) { session ->
                SessionCard(session = session, now = now, timeZone = timeZone, onEnd = { actions.onEndSession(session) })
            }
            item(key = "end-all") {
                Box(modifier = Modifier.fillMaxWidth()) {
                    Button(
                        text = stringResource(Res.string.accounts_settings_mobile_end_all_sessions),
                        onClick = actions.onEndAllSessions,
                        variant = ButtonVariant.DangerGhost,
                        enabled = !endingAll,
                        // Its text lines up with the cards' edge, as the design's.
                        modifier = Modifier.offset(x = -NhaSpacing.space3Point5),
                    )
                }
            }
        }
    }
}

/**
 * One device: its icon, its name and when it signed in or was last used. This phone's says so and has no
 * "End session"; the others show the address they signed in from and end at once.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SessionCard(
    session: OwnSession,
    now: Instant,
    timeZone: TimeZone,
    onEnd: () -> Unit,
) {
    val colors = NhaTheme.colors
    val device = remember(session.userAgent) { if (session.app) null else describeDevice(session.userAgent) }
    val appDevice = remember(session.userAgent) { if (session.app) describeAppDevice(session.userAgent) else null }
    val handheld = session.app || device?.system?.let { it in handheldSystems } == true
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
            verticalArrangement = Arrangement.spacedBy(if (session.current) NhaSpacing.space3 else NhaSpacing.space2),
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3), verticalAlignment = Alignment.Top) {
                DeviceTile(handheld = handheld, current = session.current)
                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space0Point5)) {
                    Text(
                        text = deviceName(device, appDevice),
                        style = NhaTheme.typography.cardTitle,
                        color = colors.foreground,
                    )
                    Text(
                        text = sessionDetail(session, appDevice?.system, now, timeZone),
                        style = NhaTheme.typography.bodySm,
                        color = colors.mutedForeground,
                    )
                    if (session.sharedDevice && !session.current) {
                        Spacer(modifier = Modifier.height(NhaSpacing.space1))
                        Badge(text = stringResource(Res.string.accounts_sessions_shared_device), tone = BadgeTone.Info)
                    }
                }
            }
            if (session.current) {
                val justNow = stringResource(Res.string.accounts_settings_mobile_now)
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
                    verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
                    itemVerticalAlignment = Alignment.CenterVertically,
                ) {
                    Badge(text = stringResource(Res.string.accounts_sessions_this_device), tone = BadgeTone.Accent)
                    if (session.sharedDevice) {
                        Badge(text = stringResource(Res.string.accounts_sessions_shared_device), tone = BadgeTone.Info)
                    }
                    Text(
                        text = stringResource(Res.string.accounts_sessions_last_used, justNow),
                        style = NhaTheme.typography.bodySm,
                        color = colors.mutedForeground,
                    )
                }
            } else {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        text = session.ip.orEmpty(),
                        style = NhaTheme.typography.mono,
                        color = colors.subtleForeground,
                        modifier = Modifier.weight(1f),
                    )
                    Button(
                        text = stringResource(Res.string.accounts_settings_mobile_end_session),
                        onClick = onEnd,
                        variant = ButtonVariant.Ghost,
                        // Its text lines up with the card's padding, as the design's.
                        modifier = Modifier.offset(x = NhaSpacing.space3Point5),
                    )
                }
            }
        }
    }
}

/** The design's `.ico-tile`: a phone for the app and handheld systems, else a screen; this phone's in the accent. */
@Composable
private fun DeviceTile(
    handheld: Boolean,
    current: Boolean,
) {
    val colors = NhaTheme.colors
    val shape = RoundedCornerShape(NhaRadius.md)
    Box(
        modifier =
            Modifier
                .size(NhaSpacing.space10)
                .background(if (current) colors.brandSubtle else colors.neutralSubtle, shape)
                .border(NhaBorderWidth.borderWidth, if (current) Color.Transparent else colors.neutralBorder, shape),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            icon = if (handheld) Res.drawable.ic_smartphone else Res.drawable.ic_monitor,
            contentDescription = null,
            size = NhaSpacing.space5,
            tint = if (current) colors.brandSubtleForeground else colors.mutedForeground,
        )
    }
}

/** The app as "NotHomeAlone app on Pixel 8"; a browser as "Firefox on Windows", or whichever of the two it names. */
@Composable
private fun deviceName(
    device: DeviceDescription?,
    appDevice: AppDeviceDescription?,
): String {
    if (appDevice != null) {
        return appDevice.device?.let { stringResource(Res.string.accounts_settings_mobile_app_on_device, it) }
            ?: stringResource(Res.string.accounts_sessions_device_app)
    }
    val browser = device?.browser
    val system = device?.system
    return when {
        browser != null && system != null -> stringResource(Res.string.accounts_sessions_device_browser_on_system, browser, system)
        else -> browser ?: system ?: stringResource(Res.string.accounts_sessions_device_unknown)
    }
}

/**
 * The line under the name: this phone's says when it signed in, the others' when they were last used, an
 * app's after its system, as "Android 16 · signed in 12 December".
 */
@Composable
private fun sessionDetail(
    session: OwnSession,
    appSystem: String?,
    now: Instant,
    timeZone: TimeZone,
): String =
    if (session.current) {
        val date = sessionDate(session.signedInAt, now, timeZone)
        if (appSystem != null) {
            stringResource(Res.string.accounts_settings_mobile_system_signed_in, appSystem, date)
        } else {
            stringResource(Res.string.accounts_sessions_signed_in, date)
        }
    } else {
        val moment = sessionMoment(session.lastUsedAt, now, timeZone)
        if (appSystem != null) {
            stringResource(Res.string.accounts_settings_mobile_system_last_used, appSystem, moment)
        } else {
            stringResource(Res.string.accounts_sessions_last_used, moment)
        }
    }

/** When a session was last used: "now" within the minute the server counts in, else as "14 December, 21:10". */
@Composable
internal fun sessionMoment(
    instant: Instant,
    now: Instant,
    timeZone: TimeZone,
): String {
    if (now - instant < 1.minutes) return stringResource(Res.string.accounts_settings_mobile_now)
    val date = sessionDate(instant, now, timeZone)
    return stringResource(Res.string.accounts_settings_mobile_date_and_time, date, clockTime(instant, timeZone))
}

/** A day as "12 December", with the year when it isn't this one. */
@Composable
internal fun sessionDate(
    instant: Instant,
    now: Instant,
    timeZone: TimeZone,
): String {
    val date = instant.toLocalDateTime(timeZone).date
    val month = stringResource(monthName(date.month))
    return if (date.year == now.toLocalDateTime(timeZone).year) {
        stringResource(Res.string.mobile_notifications_day_and_month, date.day.toString(), month)
    } else {
        stringResource(Res.string.mobile_newer_app_date, date.day.toString(), month, date.year.toString())
    }
}

/** The intro and three cards, while the sessions first load (design 11.1). */
@Composable
private fun SessionsSkeleton() {
    SkeletonGroup(contentDescription = stringResource(Res.string.accounts_states_loading)) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        ) {
            Skeleton(modifier = Modifier.fillMaxWidth().height(NhaSpacing.space4))
            Skeleton(modifier = Modifier.fillMaxWidth(INTRO_END_WIDTH).height(NhaSpacing.space4))
            repeat(SKELETON_CARDS) {
                Card(modifier = Modifier.fillMaxWidth()) {
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
                        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
                    ) {
                        Skeleton(modifier = Modifier.size(NhaSpacing.space10), shape = RoundedCornerShape(NhaRadius.md))
                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                            Skeleton(modifier = Modifier.fillMaxWidth(TITLE_WIDTH).height(NhaSpacing.space4))
                            Skeleton(modifier = Modifier.fillMaxWidth(DETAIL_WIDTH).height(NhaSpacing.space3))
                        }
                    }
                }
            }
        }
    }
}

private const val SKELETON_CARDS = 3
private const val INTRO_END_WIDTH = 0.6f
private const val TITLE_WIDTH = 0.7f
private const val DETAIL_WIDTH = 0.5f
