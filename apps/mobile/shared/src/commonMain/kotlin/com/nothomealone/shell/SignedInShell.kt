package com.nothomealone.shell

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavBackStackEntry
import androidx.navigation.NavDestination.Companion.hasRoute
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.rememberNavController
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.compose.NavigationEventHandler
import androidx.navigationevent.compose.rememberNavigationEventState
import com.nothomealone.admin.MembersRoute
import com.nothomealone.applock.coveredByAppLock
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SessionState
import com.nothomealone.chat.SendToRoute
import com.nothomealone.chat.share.ShareInbox
import com.nothomealone.chat.share.SharedContent
import com.nothomealone.data.cache.LoadState
import com.nothomealone.links.LocalLinkedModules
import com.nothomealone.links.linkedModulesOf
import com.nothomealone.location.phone.LocationNoticeSlot
import com.nothomealone.location.setup.StepsOnFirstOpenSlot
import com.nothomealone.modules.EnabledModules
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.ModulesOnBackStack
import com.nothomealone.notifications.NotificationsRepository
import com.nothomealone.notifications.UnreadNotificationCount
import com.nothomealone.notifications.push.NotificationAsk
import com.nothomealone.notifications.push.NotificationAskSlot
import com.nothomealone.notifications.push.NotificationTaps
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.platform.NetworkMonitor
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_nav_more
import com.nothomealone.resources.common_nav_today
import com.nothomealone.resources.common_nav_unread
import com.nothomealone.resources.ic_house
import com.nothomealone.resources.ic_layout_grid
import com.nothomealone.resources.mobile_shell_bar_save_failed
import com.nothomealone.resources.mobile_shell_bar_saved
import com.nothomealone.shell.confirm.ConfirmItsYouHost
import com.nothomealone.today.TodayRoute
import com.nothomealone.ui.catalogue.ComponentCatalogue
import com.nothomealone.ui.components.DockTab
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import kotlin.time.Duration.Companion.seconds

/**
 * The signed-in shell (docs/mobile-app/decisions/0013): every main screen over
 * the tabs of its dock, More's panel, and system back. A pushed screen has no tabs. A share
 * from another app waiting in the [ShareInbox], delivered now or before a sign-in, pushes Send to;
 * a tapped push waiting in [NotificationTaps] opens what it is about, and the notification ask
 * opens over Today when [NotificationAsk] says to. Confirm it's you opens over any screen, as does
 * a Child's one-time location notice.
 */
@Composable
internal fun SignedInShell(
    debugTools: Boolean,
    authRepository: AuthRepository = koinInject(),
    enabledModules: EnabledModules = koinInject(),
    memberBar: MemberBar = koinInject(),
    unreadNotificationCount: UnreadNotificationCount = koinInject(),
    modulesOnBackStack: ModulesOnBackStack = koinInject(),
    browserLauncher: BrowserLauncher = koinInject(),
    accountScreens: AccountScreens = koinInject(),
    shareInbox: ShareInbox = koinInject(),
    notificationTaps: NotificationTaps = koinInject(),
    notificationsRepository: NotificationsRepository = koinInject(),
    notificationAsk: NotificationAsk = koinInject(),
    networkMonitor: NetworkMonitor = koinInject(),
) {
    val session by authRepository.session.collectAsStateWithLifecycle()
    val signedIn = session as? SessionState.SignedIn ?: return
    val settings = accountScreens.settings
    val profile = accountScreens.profile

    val navController = rememberNavController()
    val enabledKeys = enabledModules.keys.collectAsStateWithLifecycle(enabledModules.currentKeys)
    val navigation =
        remember(navController) {
            ShellNavigation(
                navController = navController,
                modules = enabledModules.registered,
                openOnWeb = { path -> browserLauncher.openInTab(signedIn.server.origin + path) },
                enabledKeys = { (enabledKeys.value as? LoadState.Content)?.data },
            )
        }
    val graph = remember(navigation) { navigation.buildGraph(accountScreens.entries, debugTools) }
    val stack by navController.currentBackStack.collectAsStateWithLifecycle()
    val screens = screensOf(stack)
    val root = screens.firstOrNull()
    val onTabRoot = screens.size == 1
    val onToday = root?.destination?.hasRoute<TodayRoute>() == true

    val shownBar = memberBar.modules.collectAsStateWithLifecycle(memberBar.current)
    val bar by shownBar
    val openModules = enabledModules.entriesOf(bar?.open.orEmpty())
    val tabs = shellTabs(openModules, bar?.picked, hasSettings = settings != null)
    val unread by unreadNotificationCount.count.collectAsStateWithLifecycle(0)
    val newestNotification by notificationsRepository.newestUnread.collectAsStateWithLifecycle(null)
    val scope = rememberCoroutineScope()
    var moreOpen by rememberSaveable { mutableStateOf(false) }
    val network by networkMonitor.network.collectAsStateWithLifecycle()
    val online = network != null
    val barEditor = rememberBarEditor(memberBar, shownBar)
    LaunchedEffect(barEditor, openModules.map { it.key }) { barEditor.follow(openModules) }
    val messages = remember { MutableSharedFlow<String>() }

    fun closeMore() {
        moreOpen = false
        barEditor.close()
    }

    TrackModulesOnBackStack(navigation, modulesOnBackStack)
    ShowPendingShare(navigation, shareInbox, onOpen = ::closeMore)
    ShowTappedNotification(
        navigation = navigation,
        taps = notificationTaps,
        repository = notificationsRepository,
        modulesKnown = enabledKeys.value !is LoadState.Loading,
        scope = scope,
        onOpen = ::closeMore,
    )
    // Back on a tab root goes to Today, which asks for a second Back before it leaves the app.
    NavigationEventHandler(
        state = rememberNavigationEventState(NavigationEventInfo.None),
        isBackEnabled = onTabRoot && !onToday,
        onBackCompleted = { navigation.selectTab(TodayRoute) },
    )
    // Profile changes on the web, such as the language, follow when the app comes back to the foreground.
    LifecycleResumeEffect(Unit) {
        scope.launch { authRepository.refreshProfile() }
        onPauseOrDispose {}
    }

    val editedBar = if (moreOpen) editedBar(barEditor, enabledModules.registered) else null
    val editBar =
        if (tabs.canEditBar) {
            BarEditStart(enabled = online, drag = barEditor.drag, onStart = { barEditor.start(openModules, bar?.picked) })
        } else {
            null
        }
    val barSaved = stringResource(Res.string.mobile_shell_bar_saved)
    val barSaveFailed = stringResource(Res.string.mobile_shell_bar_save_failed)

    fun saveBar() {
        scope.launch {
            val ended = barEditor.done() ?: return@launch
            if (ended != BarSave.Failed) closeMore()
            when (ended) {
                BarSave.Saved -> messages.emit(barSaved)
                BarSave.Failed -> messages.emit(barSaveFailed)
                BarSave.Unneeded -> Unit
            }
        }
    }

    val mainTabs =
        MainTabs(
            tabs =
                if (editedBar != null) {
                    editedTabs(editedBar)
                } else {
                    dockTabs(
                        tabs = tabs,
                        root = root,
                        unreadNotifications = unread,
                        settings = settings,
                        editBar = editBar.takeIf { moreOpen },
                        onSelect = {
                            moreOpen = false
                            navigation.selectTab(it)
                        },
                        onToggleMore = { moreOpen = !moreOpen },
                    )
                },
            more =
                when {
                    !moreOpen -> {
                        null
                    }

                    editedBar != null -> {
                        barEditorPanel(
                            bar = editedBar,
                            hasMembers = signedIn.member.role == MemberRole.Parent,
                            online = online,
                            onDone = ::saveBar,
                        )
                    }

                    else -> {
                        morePanel(
                            session = signedIn,
                            unreadNotifications = unread,
                            newestNotification = newestNotification,
                            modules = tabs.more,
                            settings = settings,
                            editBar = editBar,
                            actions =
                                MorePanelActions(
                                    onOpenProfile = profile?.let { { navigation.push(it.route) } },
                                    onOpenNotifications = navigation::openNotifications,
                                    onOpenModule = navigation::openModule,
                                    onOpenMembers = navigation::openMembers,
                                    onOpenSettings = settings?.let { navigation::openSettings },
                                    onOpenComponentCatalogue = if (debugTools) ({ navigation.push(ComponentCatalogue) }) else null,
                                ),
                            onClose = { moreOpen = false },
                        )
                    }
                },
            messages = messages,
        )
    val linkedModules = remember(enabledModules) { linkedModulesOf(enabledModules.registered) }
    CompositionLocalProvider(
        LocalSignedInMember provides signedIn.member,
        LocalMainTabs provides mainTabs,
        LocalLinkedModules provides linkedModules,
    ) {
        val transitions = rememberScreenTransitions()
        NavHost(
            navController = navController,
            graph = graph,
            modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background),
            enterTransition = transitions.enter,
            exitTransition = transitions.exit,
            popEnterTransition = transitions.popEnter,
            popExitTransition = transitions.popExit,
            // Back by gesture is the same fade, under the finger; the library's own would slide the screens.
            predictivePopEnterTransition = { transitions.popEnter(this) },
            predictivePopExitTransition = { transitions.popExit(this) },
        )
    }
    // After the first sign-in, once, while Today shows: not over a screen the member went to on purpose.
    NotificationAskSlot(onToday = onToday && onTabRoot, ask = notificationAsk)
    // Once, over every screen, when a Child without control first shares.
    LocationNoticeSlot()
    // Once on this install, when a Child without control first opens the app with sharing set.
    StepsOnFirstOpenSlot(navigation)
    // Over every screen and sheet: a write waiting for a recent sign-in asks here, wherever it was made.
    ConfirmItsYouHost()
}

/** The editor of the bar, whose save ends once [shownBar] is the saved one, so the old one doesn't show between the two. */
@Composable
private fun rememberBarEditor(
    memberBar: MemberBar,
    shownBar: State<BarModules?>,
): BarEditor =
    remember(memberBar, shownBar) {
        BarEditor(
            save = { picks ->
                memberBar.save(picks)
                withTimeoutOrNull(SAVED_BAR_SHOWS_WITHIN) { snapshotFlow { shownBar.value?.picked }.first { it == picks } }
            },
        )
    }

/** Keeps [modulesOnBackStack] to the modules of every tab's back stack, each as it was last shown. */
@Composable
private fun TrackModulesOnBackStack(
    navigation: ShellNavigation,
    modulesOnBackStack: ModulesOnBackStack,
) {
    LaunchedEffect(navigation) {
        val byTab = mutableMapOf<Int, Set<String>>()
        navigation.navController.currentBackStack.collect { stack ->
            val screens = screensOf(stack)
            val root = screens.firstOrNull() ?: return@collect
            byTab[root.destination.id] = navigation.moduleKeysOf(screens)
            modulesOnBackStack.update(byTab.values.flatten().toSet())
        }
    }
    DisposableEffect(modulesOnBackStack) { onDispose { modulesOnBackStack.update(emptySet()) } }
}

/**
 * Pushes Send to over the screen shown while a share waits, unless it shows already. A share that comes while the app lock
 * covers the screens waits for it to open. [onOpen] first closes what covers the screens.
 */
@Composable
private fun ShowPendingShare(
    navigation: ShellNavigation,
    shareInbox: ShareInbox,
    onOpen: () -> Unit,
) {
    val pending by shareInbox.pending.collectAsStateWithLifecycle()
    val covered = coveredByAppLock()
    // Once for each share: unlocking again must not open it over a screen the member went on to.
    var opened by remember { mutableStateOf<SharedContent?>(null) }
    LaunchedEffect(navigation, pending, covered) {
        if (pending == null) opened = null
        if (pending == opened || covered) return@LaunchedEffect
        opened = pending
        onOpen()
        val shown = screensOf(navigation.navController.currentBackStack.value).lastOrNull()
        if (shown?.destination?.hasRoute<SendToRoute>() != true) navigation.push(SendToRoute)
    }
}

/**
 * Opens the tapped push waiting in [taps] once [modulesKnown], so a link into a switched-off module shows
 * the notifications list rather than the module; if the modules fail to load, it opens as if they were on. While the app
 * lock covers the screens it waits too.
 * [onOpen] first closes what covers the screens. The in-app notification is marked read in [scope], which
 * outlives the tap, and the list and the unread count load again from the server once it is; a failure leaves
 * it unread, as the member can still mark it in the list.
 */
@Composable
private fun ShowTappedNotification(
    navigation: ShellNavigation,
    taps: NotificationTaps,
    repository: NotificationsRepository,
    modulesKnown: Boolean,
    scope: CoroutineScope,
    onOpen: () -> Unit,
) {
    val pending by taps.pending.collectAsStateWithLifecycle()
    val covered = coveredByAppLock()
    LaunchedEffect(navigation, pending, modulesKnown, covered) {
        val tap = pending ?: return@LaunchedEffect
        if (!modulesKnown || covered) return@LaunchedEffect
        onOpen()
        navigation.openFromNotification(tap.link)
        taps.opened(tap)
        // A push with an action, such as "locate now", has no in-app notification to mark.
        if (tap.action != null) return@LaunchedEffect
        scope.launch {
            try {
                repository.markRead(tap.id)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                // Left unread, as the list then shows it.
            }
        }
    }
}

/**
 * Today, the modules in the bar and More, which is active while Settings, Members or a More module's root is the tab
 * shown. While More is open, holding a module's tab is an [editBar] too.
 */
@Composable
private fun dockTabs(
    tabs: ShellTabs,
    root: NavBackStackEntry?,
    unreadNotifications: Int,
    settings: AccountScreenEntry?,
    editBar: BarEditStart?,
    onSelect: (Any) -> Unit,
    onToggleMore: () -> Unit,
): List<DockTab> {
    fun isRoot(module: ModuleEntry) = root?.destination?.hasRoute(module.rootRoute::class) == true
    val today =
        DockTab(
            label = stringResource(Res.string.common_nav_today),
            icon = Res.drawable.ic_house,
            selected = root?.destination?.hasRoute<TodayRoute>() == true,
            onClick = { onSelect(TodayRoute) },
        )
    val modules =
        tabs.bar.map { module ->
            key(module.key) {
                DockTab(
                    label = stringResource(module.tab.label),
                    icon = module.tab.icon,
                    selected = isRoot(module),
                    count = countOf(module.unreadCount),
                    modifier = editBar?.held(module.key, inBar = true) ?: Modifier,
                    onClick = { onSelect(module.rootRoute) },
                )
            }
        }
    if (!tabs.hasMore) return listOf(today) + modules
    val waiting = unreadNotifications + tabs.more.sumOf { key(it.key) { countOf(it.unreadCount) } } + countOf(settings?.unreadCount)
    val more =
        DockTab(
            label = stringResource(Res.string.common_nav_more),
            icon = Res.drawable.ic_layout_grid,
            selected =
                tabs.more.any(::isRoot) ||
                    root?.destination?.hasRoute<MembersRoute>() == true ||
                    settings?.let { root?.destination?.hasRoute(it.route::class) } == true,
            news = if (waiting > 0) stringResource(Res.string.common_nav_unread, waiting.toString()) else null,
            onClick = onToggleMore,
        )
    return listOf(today) + modules + more
}

/** The latest of a destination's [count], 0 with none. */
@Composable
internal fun countOf(count: Flow<Int>?): Int {
    val flow = remember(count) { count ?: flowOf(0) }
    return flow.collectAsStateWithLifecycle(0).value
}

/** Not worth a longer wait: the bar follows anyway, a moment after the editor closes. */
private val SAVED_BAR_SHOWS_WITHIN = 1.seconds
