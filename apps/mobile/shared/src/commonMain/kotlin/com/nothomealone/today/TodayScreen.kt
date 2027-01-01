package com.nothomealone.today

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.appupdate.AppUpdatesRoute
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.SessionState
import com.nothomealone.data.cache.LoadState
import com.nothomealone.justsayit.JustSayItRepository
import com.nothomealone.modules.EnabledModules
import com.nothomealone.modules.ModuleAccess
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.SuggestionSlots
import com.nothomealone.modules.TodayOption
import com.nothomealone.modules.TodaySectionContent
import com.nothomealone.modules.TodaySectionState
import com.nothomealone.modules.covers
import com.nothomealone.modules.openKeys
import com.nothomealone.notifications.Notification
import com.nothomealone.notifications.NotificationsRepository
import com.nothomealone.notifications.UnreadNotificationCount
import com.nothomealone.notifications.notificationIcon
import com.nothomealone.notifications.rememberNotificationText
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_just_say_it_title
import com.nothomealone.resources.common_nav_today
import com.nothomealone.resources.ic_bell
import com.nothomealone.resources.ic_download
import com.nothomealone.resources.ic_refresh_cw
import com.nothomealone.resources.ic_sun
import com.nothomealone.resources.ic_x
import com.nothomealone.resources.mobile_newer_app_dismiss
import com.nothomealone.resources.mobile_newer_app_text
import com.nothomealone.resources.mobile_newer_app_update
import com.nothomealone.resources.mobile_shell_more_nothing_new
import com.nothomealone.resources.mobile_shell_more_waiting
import com.nothomealone.resources.mobile_states_check_connection
import com.nothomealone.resources.mobile_states_try_again
import com.nothomealone.resources.mobile_today_add_action
import com.nothomealone.resources.mobile_today_add_field
import com.nothomealone.resources.mobile_today_add_offline_field
import com.nothomealone.resources.mobile_today_add_send
import com.nothomealone.resources.mobile_today_date
import com.nothomealone.resources.mobile_today_empty_nothing_needs_attention
import com.nothomealone.resources.mobile_today_empty_title
import com.nothomealone.resources.mobile_today_load_failed_title
import com.nothomealone.resources.mobile_today_more_notifications
import com.nothomealone.resources.notifications_page_title
import com.nothomealone.shell.MainScreenDock
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.Offline
import com.nothomealone.states.OfflineState
import com.nothomealone.states.clockTime
import com.nothomealone.time.nowEachMinute
import com.nothomealone.ui.components.Count
import com.nothomealone.ui.components.DockAction
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.DockNextStep
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.DockState
import com.nothomealone.ui.components.DockTryAgainRow
import com.nothomealone.ui.components.EmptyMessage
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenLoading
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.closeThen
import com.nothomealone.ui.components.couldNotLoadStatus
import com.nothomealone.ui.components.fadesInOnce
import com.nothomealone.ui.components.largeText
import com.nothomealone.ui.components.offlineStatus
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaDuration
import com.nothomealone.version.NewerAppBanner
import com.nothomealone.version.NewerAppNoticeState
import com.nothomealone.version.newerAppNotice
import com.nothomealone.version.updateByStep
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.datetime.LocalDateTime
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import kotlinx.serialization.Serializable
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import kotlin.time.Clock
import kotlin.time.Duration.Companion.seconds

/** Today's route, the shell's first tab root. */
@Serializable
data object TodayRoute

/** What Today knows apart from its modules' sections. */
internal class TodayUiState(
    val memberName: String,
    val now: LocalDateTime,
    /** The modules the member may open; empty until [modules] says they loaded. */
    val enabled: List<ModuleEntry>,
    /** How the list of modules itself loaded: without it there are no sections to show. */
    val modules: TodaySectionState,
    /** The modules whose [ModuleEntry.todayAdding] the member's permission allows. */
    val mayAddTo: Set<String> = emptySet(),
    val unreadNotifications: Int = 0,
    /** The newest of the unread notifications; null while it isn't known. */
    val newestNotification: Notification? = null,
    val offline: Offline? = null,
    val newerApp: NewerAppNoticeState? = null,
)

/**
 * Today: a greeting over the date, what is new, then each enabled module's section; and, from the dock, adding to any
 * module that takes it.
 */
@Composable
fun TodayScreen(
    navigator: ShellNavigator,
    enabledModules: EnabledModules = koinInject(),
    authRepository: AuthRepository = koinInject(),
    unreadNotificationCount: UnreadNotificationCount = koinInject(),
    notificationsRepository: NotificationsRepository = koinInject(),
    offlineState: OfflineState = koinInject(),
    justSayIt: JustSayItRepository = koinInject(),
    suggestionSlots: SuggestionSlots = koinInject(),
    clock: Clock = koinInject(),
) {
    val session by authRepository.session.collectAsStateWithLifecycle()
    // Each minute, so the date and the greeting move on while Today stays open, overnight too.
    val now by remember(clock) { nowEachMinute(clock) }.collectAsStateWithLifecycle(clock.now())
    val signedIn = session as? SessionState.SignedIn ?: return
    // Read as one, so which modules there are and what the member may add to are never of two moments.
    val modules by enabledModules.loaded.collectAsStateWithLifecycle(enabledModules.currentLoaded)
    val access = (modules as? LoadState.Content)?.data.orEmpty()
    val enabled = remember(enabledModules, access) { enabledModules.entriesOf(openKeys(access)) }
    val unread by unreadNotificationCount.count.collectAsStateWithLifecycle(0)
    val newest by notificationsRepository.newestUnread.collectAsStateWithLifecycle(null)
    val offline by remember(offlineState) { offlineState.offline }.collectAsStateWithLifecycle(null)
    val offer by justSayIt.offer.collectAsStateWithLifecycle(LoadState.Loading)
    LifecycleResumeEffect(justSayIt) {
        justSayIt.reloadOffer()
        onPauseOrDispose {}
    }
    TodayContent(
        uiState =
            TodayUiState(
                memberName = signedIn.member.displayName,
                now = now.toLocalDateTime(TimeZone.currentSystemDefault()),
                enabled = enabled,
                modules =
                    when (modules) {
                        is LoadState.Content -> TodaySectionState.Shown
                        is LoadState.Error -> TodaySectionState.Failed
                        LoadState.Loading -> TodaySectionState.Loading
                    },
                mayAddTo =
                    enabled
                        .filter { entry ->
                            val permission = (access[entry.key] as? ModuleAccess.Open)?.permission
                            val needs = entry.todayAdding?.needs
                            permission != null && needs != null && permission.covers(needs)
                        }.map(ModuleEntry::key)
                        .toSet(),
                unreadNotifications = unread,
                newestNotification = newest,
                offline = offline,
                newerApp = newerAppNotice(onOpenAppUpdates = { navigator.push(AppUpdatesRoute) }),
            ),
        navigator = navigator,
        onRetryModules = enabledModules::refresh,
        justSayIt = TodayJustSayIt((offer as? LoadState.Content)?.data, justSayIt, suggestionSlots.all),
    )
}

/** Today as drawn from [uiState]: see [TodayScreen]. */
@Composable
internal fun TodayContent(
    uiState: TodayUiState,
    navigator: ShellNavigator,
    onRetryModules: suspend () -> Unit = {},
    justSayIt: TodayJustSayIt? = null,
) {
    val snackbar = rememberSnackbarHostState()
    PressBackAgainToExit(snackbar)
    val sections =
        uiState.enabled
            .mapNotNull { entry -> entry.todaySection?.let { entry.key to it } }
            .sortedBy { (_, section) -> section.order }
            .map { (moduleKey, section) -> key(moduleKey) { section.content(navigator, snackbar) } }
    val states = sections.map(TodaySectionContent::state) + uiState.modules
    val failed = TodaySectionState.Failed in states
    // The modules' own list counts as shown once loaded, but shows nothing by itself.
    val nothingLoaded =
        failed &&
            sections.none { it.state == TodaySectionState.Shown || it.first != null || it.rows != null } &&
            TodaySectionState.Loading !in states
    val retry = rememberRetry(uiState.modules, sections, onRetryModules)
    val openNotifications = navigator::openNotifications
    val greeting = greetingAt(uiState.now.time)
    ScreenLayout(
        title = if (largeText) stringResource(greeting.short) else stringResource(greeting.text, greetingName(uiState.memberName)),
        status = statusOf(uiState, sections, failed),
        dock = { dock ->
            TodayDock(
                dock = dock,
                uiState = uiState,
                navigator = navigator,
                snackbar = snackbar,
                options = sections.flatMap(TodaySectionContent::options),
                sectionPanel = sections.firstNotNullOfOrNull(TodaySectionContent::panel),
                retry = retry.takeIf { failed },
                nothingLoaded = nothingLoaded,
                justSayIt = justSayIt,
            )
        },
    ) { padding ->
        if (waitsForSections(uiState, sections)) {
            ScreenLoading(padding)
        } else {
            TodayList(uiState, sections, nothingLoaded, padding, onOpenNotifications = openNotifications)
        }
    }
}

/**
 * Whether Today's spinner stands for all of it: on opening, until every section has answered or [FIRST_LOAD_AT_MOST] is
 * over since the modules are known; later, only while something loads and there is nothing at all to show.
 */
@Composable
private fun waitsForSections(
    uiState: TodayUiState,
    sections: List<TodaySectionContent>,
): Boolean {
    val modulesKnown = uiState.modules != TodaySectionState.Loading
    val loading = !modulesKnown || sections.any { it.state == TodaySectionState.Loading }
    var opened by remember { mutableStateOf(false) }
    LaunchedEffect(modulesKnown, loading) {
        if (!modulesKnown) return@LaunchedEffect
        if (loading) delay(FIRST_LOAD_AT_MOST)
        opened = true
    }
    val nothingToShow =
        uiState.unreadNotifications == 0 &&
            uiState.newerApp?.banner != NewerAppBanner.Available &&
            sections.none { it.first != null || it.rows != null || it.state == TodaySectionState.Failed }
    return loading && (!opened || nothingToShow)
}

/** "Try again": whatever failed loads again, once at a time. */
internal class Retry(
    val busy: Boolean,
    val run: () -> Unit,
)

@Composable
private fun rememberRetry(
    modules: TodaySectionState,
    sections: List<TodaySectionContent>,
    onRetryModules: suspend () -> Unit,
): Retry {
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    return Retry(busy) {
        if (busy) return@Retry
        busy = true
        scope.launch {
            try {
                coroutineScope {
                    if (modules == TodaySectionState.Failed) launch { onRetryModules() }
                    sections.filter { it.state == TodaySectionState.Failed }.forEach { launch { it.onRetry() } }
                }
            } finally {
                busy = false
            }
        }
    }
}

/** The status line: what a module sends or waits to send, offline, couldn't load, else the date. */
@Composable
private fun statusOf(
    uiState: TodayUiState,
    sections: List<TodaySectionContent>,
    failed: Boolean,
): ScreenStatus {
    val date = uiState.now.date
    return sections.firstNotNullOfOrNull(TodaySectionContent::status)
        ?: uiState.offline?.let { offline ->
            offlineStatus(asOf = offline.since?.let { clockTime(it, TimeZone.currentSystemDefault()) })
        }
        ?: if (failed) {
            couldNotLoadStatus()
        } else {
            ScreenStatus(
                stringResource(
                    Res.string.mobile_today_date,
                    stringResource(weekdayName(date.dayOfWeek)),
                    date.day.toString(),
                    stringResource(monthName(date.month)),
                ),
            )
        }
}

@Composable
private fun TodayList(
    uiState: TodayUiState,
    sections: List<TodaySectionContent>,
    nothingLoaded: Boolean,
    padding: PaddingValues,
    onOpenNotifications: () -> Unit,
) {
    val newerApp = uiState.newerApp
    Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(padding)) {
        sections.forEach { it.first?.invoke() }
        if (newerApp?.banner == NewerAppBanner.Available) {
            ScreenRow(
                title = stringResource(Res.string.mobile_newer_app_text),
                supporting = stringResource(Res.string.mobile_newer_app_update),
                lead = { LeadTile(Res.drawable.ic_download, accent = true) },
                onClick = newerApp.onUpdate,
            )
        }
        if (uiState.unreadNotifications > 0) {
            NotificationsRow(uiState.unreadNotifications, uiState.newestNotification, onClick = onOpenNotifications)
        }
        sections.forEach { section ->
            val cameLater = remember { section.state == TodaySectionState.Loading }
            when {
                section.state == TodaySectionState.Loading -> {}

                section.rows != null -> {
                    Column(if (cameLater) Modifier.fadesInOnce(NhaDuration.durationBase) else Modifier) { section.rows.invoke() }
                }

                section.state == TodaySectionState.Failed && !nothingLoaded && uiState.offline == null -> {
                    section.failure?.invoke()
                }
            }
        }
        when {
            nothingLoaded -> {
                EmptyMessage(
                    icon = Res.drawable.ic_sun,
                    title = stringResource(Res.string.mobile_today_load_failed_title),
                    text = stringResource(Res.string.mobile_states_check_connection),
                )
            }

            uiState.unreadNotifications == 0 && sections.all { it.state == TodaySectionState.Empty } -> {
                EmptyMessage(
                    icon = Res.drawable.ic_sun,
                    title = stringResource(Res.string.mobile_today_empty_title),
                    text = stringResource(Res.string.mobile_today_empty_nothing_needs_attention),
                )
            }
        }
    }
}

/** What is new: the [newest] notification and how many more there are, or only how many while it isn't known. */
@Composable
private fun NotificationsRow(
    unread: Int,
    newest: Notification?,
    onClick: () -> Unit,
) {
    val text = newest?.let { rememberNotificationText(it) }
    val more = unread - 1
    ScreenRow(
        title = text?.title ?: stringResource(Res.string.notifications_page_title),
        supporting =
            when {
                text == null -> pluralStringResource(Res.plurals.mobile_shell_more_waiting, unread, unread)
                more > 0 -> pluralStringResource(Res.plurals.mobile_today_more_notifications, more, more)
                else -> text.body
            },
        lead = { LeadTile(newest?.let { notificationIcon(it) } ?: Res.drawable.ic_bell, accent = true) },
        titleLines = 2,
        // The words say how many there are already.
        trailing = { Count(unread, Modifier.clearAndSetSemantics {}) },
        onClick = onClick,
    )
}

private enum class OpenPanel { Options, Add }

@Composable
private fun TodayDock(
    dock: DockState,
    uiState: TodayUiState,
    navigator: ShellNavigator,
    snackbar: SnackbarHostState,
    options: List<TodayOption>,
    sectionPanel: DockPanel?,
    retry: Retry?,
    nothingLoaded: Boolean,
    justSayIt: TodayJustSayIt?,
) {
    var openPanel by rememberSaveable { mutableStateOf<OpenPanel?>(null) }
    var openForm by rememberSaveable { mutableStateOf<String?>(null) }
    val offline = uiState.offline != null
    // Until the modules load, the dock is what it is for nearly everyone; what is typed or tapped meanwhile waits for them.
    val known = uiState.modules != TodaySectionState.Loading
    val allowed = addingChoicesOf(uiState.enabled.filter { it.key in uiState.mayAddTo }, navigator)
    val choices = allowed.filter { !offline || it.adding.worksOffline }
    val typed = rememberTypedText(rememberTextFieldState(), snackbar)
    val typedChoices = choices.filter { it.typed != null }
    val saying = justSayIt?.let { rememberSaying(it, typed, snackbar) }
    val sayingTyped =
        saying?.takeIf { known }?.let { sayingTypedOf(typed, justSayIt.offer, it, offline, canAddByHand = typedChoices.isNotEmpty()) }
    val saidPanel = saying?.let { sayingPanel(it, typed) }
    val form =
        allowed.firstOrNull { it.moduleKey == openForm }?.let { choice ->
            key(choice.moduleKey) { choice.adding.form(navigator, snackbar, onClosed = { openForm = null }) }
        }
    val panel: DockPanel? =
        when {
            form != null -> {
                form
            }

            sectionPanel != null -> {
                sectionPanel
            }

            saidPanel != null -> {
                saidPanel
            }

            openPanel == OpenPanel.Options -> {
                optionsPanel(uiState, options, navigator, onClose = { openPanel = null })
            }

            openPanel == OpenPanel.Add && allowed.isNotEmpty() -> {
                addPanel(
                    choices = choices,
                    offline = offline && choices.size < allowed.size,
                    onOpen = { openForm = it },
                    onClose = { openPanel = null },
                )
            }

            typed.text.isNotEmpty() && typed.closedFor != typed.text && (typedChoices.isNotEmpty() || sayingTyped != null) -> {
                typedPanel(typed, typedChoices, sayingTyped, onClose = { typed.closedFor = typed.text })
            }

            else -> {
                null
            }
        }
    MainScreenDock(
        state = dock,
        panel = panel,
        snackbar = snackbar,
        nextStep =
            retry?.takeIf { !nothingLoaded && !offline && !it.busy }?.let {
                DockNextStep(stringResource(Res.string.mobile_states_try_again), Res.drawable.ic_refresh_cw, it.run)
            } ?: uiState.newerApp?.let { updateByStep(it) },
    ) {
        val onOptions = { openPanel = OpenPanel.Options }
        val main = typedChoices.firstOrNull()?.typed
        val sayFirst = sayingTyped?.takeIf { it.first }
        when {
            retry != null && nothingLoaded -> {
                DockTryAgainRow(onClick = retry.run, onOptions = onOptions, busy = retry.busy)
            }

            // Nothing to add to: what is new is all there is to see.
            known && allowed.isEmpty() -> {
                DockButtonRow(
                    text = stringResource(Res.string.notifications_page_title),
                    icon = Res.drawable.ic_bell,
                    onClick = navigator::openNotifications,
                    onOptions = onOptions,
                    main = false,
                )
            }

            else -> {
                DockFieldRow(
                    state = typed.input,
                    onFocus = { typed.closedFor = null },
                    placeholder =
                        stringResource(
                            if (known &&
                                choices.isEmpty()
                            ) {
                                Res.string.mobile_today_add_offline_field
                            } else {
                                Res.string.mobile_today_add_field
                            },
                        ),
                    sendLabel =
                        when {
                            sayFirst != null -> stringResource(Res.string.common_just_say_it_title)
                            else -> main?.sendLabel ?: stringResource(Res.string.mobile_today_add_send)
                        },
                    // Without anything a line can become, the text stays rather than being cleared and lost.
                    onSend = sayFirst?.say ?: main?.let { become -> { text: String -> typed.add(text, become) } },
                    // One that just failed isn't tried again by the arrow, as each try may cost money.
                    sendEnabled = sayFirst == null || (sayFirst.enabled && sayFirst.failure == null),
                    onOptions = onOptions,
                    fullForm = DockAction(stringResource(Res.string.mobile_today_add_action)) { openPanel = OpenPanel.Add },
                    enabled = !known || choices.isNotEmpty(),
                )
            }
        }
    }
}

/** Today's options: the notifications, then what the modules add, then hiding the newer app's row. */
@Composable
private fun optionsPanel(
    uiState: TodayUiState,
    options: List<TodayOption>,
    navigator: ShellNavigator,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.common_nav_today)
    val unread = uiState.unreadNotifications
    val dismiss = uiState.newerApp?.takeIf { it.banner == NewerAppBanner.Available }?.onDismiss
    return DockPanel(key = "today-options", title = title, onClose = onClose) {
        PanelTitle(title)
        OptionRow(
            text = stringResource(Res.string.notifications_page_title),
            icon = Res.drawable.ic_bell,
            value =
                if (unread > 0) {
                    pluralStringResource(Res.plurals.mobile_shell_more_waiting, unread, unread)
                } else {
                    stringResource(Res.string.mobile_shell_more_nothing_new)
                },
            onClick = closeThen(navigator::openNotifications),
        )
        options.forEach { option ->
            OptionRow(text = option.text, icon = option.icon, value = option.value, onClick = closeThen(option.onClick))
        }
        if (dismiss != null) {
            OptionRow(
                text = stringResource(Res.string.mobile_newer_app_dismiss),
                icon = Res.drawable.ic_x,
                supporting = stringResource(Res.string.mobile_newer_app_text),
                onClick = closeThen(dismiss),
            )
        }
    }
}

/** How long the first load may keep what is already there behind one spinner. */
private val FIRST_LOAD_AT_MOST = 1.seconds
