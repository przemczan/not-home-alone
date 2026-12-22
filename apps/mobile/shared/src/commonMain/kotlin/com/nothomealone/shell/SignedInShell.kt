package com.nothomealone.shell

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavBackStackEntry
import androidx.navigation.NavDestination.Companion.hasRoute
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.rememberNavController
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.compose.NavigationEventHandler
import androidx.navigationevent.compose.rememberNavigationEventState
import com.nothomealone.appupdate.AppUpdatesRoute
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.SessionState
import com.nothomealone.chat.SendToRoute
import com.nothomealone.chat.share.ShareInbox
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
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_nav_more
import com.nothomealone.resources.common_nav_today
import com.nothomealone.resources.common_nav_unread
import com.nothomealone.resources.ic_ellipsis
import com.nothomealone.resources.ic_house
import com.nothomealone.shell.confirm.ConfirmItsYouHost
import com.nothomealone.states.OfflineStateBanner
import com.nothomealone.today.TodayRoute
import com.nothomealone.ui.catalogue.ComponentCatalogue
import com.nothomealone.ui.components.BottomBar
import com.nothomealone.ui.components.BottomBarTab
import com.nothomealone.ui.components.Count
import com.nothomealone.ui.components.Dot
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.version.NewerAppBannerSlot
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject

/**
 * The signed-in shell (docs/mobile-app/decisions/0013): the tabs' screens over the bottom bar, the More
 * and account sheets, and system back. The bar shows on tab roots only; a pushed screen covers it. A share
 * from another app waiting in the [ShareInbox], delivered now or before a sign-in, pushes Send to (design 7.8);
 * a tapped push waiting in [NotificationTaps] opens what it is about, and the notification ask (design 1.7)
 * opens over Today when [NotificationAsk] says to. Confirm it's you (design 13.6) opens over any screen, as does
 * a Child's one-time location notice (design 3.8).
 */
@Composable
internal fun SignedInShell(
    debugTools: Boolean,
    authRepository: AuthRepository = koinInject(),
    enabledModules: EnabledModules = koinInject(),
    unreadNotificationCount: UnreadNotificationCount = koinInject(),
    modulesOnBackStack: ModulesOnBackStack = koinInject(),
    browserLauncher: BrowserLauncher = koinInject(),
    accountScreens: AccountScreens = koinInject(),
    shareInbox: ShareInbox = koinInject(),
    notificationTaps: NotificationTaps = koinInject(),
    notificationsRepository: NotificationsRepository = koinInject(),
    notificationAsk: NotificationAsk = koinInject(),
) {
    val session by authRepository.session.collectAsStateWithLifecycle()
    val signedIn = session as? SessionState.SignedIn ?: return
    val settings = accountScreens.settings
    val profile = accountScreens.profile

    val navController = rememberNavController()
    val enabledKeys = enabledModules.keys.collectAsStateWithLifecycle(LoadState.Loading)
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
    val barShown = barShownWith(onTabRoot)

    val enabled by enabledModules.entries.collectAsStateWithLifecycle(emptyList())
    val tabs = shellTabs(enabled, hasSettings = settings != null)
    val unread by unreadNotificationCount.count.collectAsStateWithLifecycle(0)
    val scope = rememberCoroutineScope()
    val moreSheet = rememberBottomSheetState()
    val accountSheet = rememberBottomSheetState()

    TrackModulesOnBackStack(navigation, modulesOnBackStack)
    ShowPendingShare(navigation, shareInbox)
    ShowTappedNotification(
        navigation = navigation,
        taps = notificationTaps,
        repository = notificationsRepository,
        modulesKnown = enabledKeys.value !is LoadState.Loading,
        scope = scope,
    )
    // Back on a tab root goes to Today; on Today nothing here takes it, so it leaves the app.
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

    val chrome =
        ShellChrome(
            member = signedIn.member,
            avatarPhotoUrl = signedIn.member.avatarUrl?.let { signedIn.server.origin + it },
            unreadNotifications = unread,
            onOpenNotifications = navigation::openNotifications,
            onOpenAccount = { scope.launch { accountSheet.show() } },
            banners = { ShellBanners(enabled, onOpenAppUpdates = { navigation.push(AppUpdatesRoute) }) },
        )
    val linkedModules = remember(enabledModules) { linkedModulesOf(enabledModules.registered) }
    CompositionLocalProvider(LocalShellChrome provides chrome, LocalLinkedModules provides linkedModules) {
        Column(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background)) {
            // The bottom bar shows only under a tab's root, so moving to or from one cuts rather than fades.
            val barChangesBetween =
                remember(navigation) {
                    { from: NavBackStackEntry, to: NavBackStackEntry -> navigation.isTabRoot(from) != navigation.isTabRoot(to) }
                }
            val transitions = rememberScreenTransitions(cutsBetween = barChangesBetween)
            NavHost(
                navController = navController,
                graph = graph,
                // Above the BottomBar the screen is clear of the navigation bar, which the BottomBar pads for.
                modifier =
                    Modifier
                        .weight(1f)
                        .fillMaxWidth()
                        .then(if (barShown) Modifier.consumeWindowInsets(WindowInsets.navigationBars) else Modifier),
                enterTransition = transitions.enter,
                exitTransition = transitions.exit,
                popEnterTransition = transitions.enter,
                popExitTransition = transitions.exit,
            )
            if (barShown) {
                ShellBottomBar(
                    tabs = tabs,
                    root = root,
                    settings = settings,
                    onSelect = navigation::selectTab,
                    onOpenMore = { scope.launch { moreSheet.show() } },
                )
            }
        }
    }
    MoreSheet(
        state = moreSheet,
        modules = tabs.more.takeIf { tabs.hasMore }.orEmpty(),
        settings = settings,
        onOpenModule = navigation::openModule,
        onOpenSettings = { settings?.let { navigation.push(it.route) } },
    )
    AccountSheet(
        state = accountSheet,
        session = signedIn,
        onOpenProfile = profile?.let { { navigation.push(it.route) } },
        onOpenSettings = settings?.let { { navigation.push(it.route) } },
        onOpenComponentCatalogue = if (debugTools) ({ navigation.push(ComponentCatalogue) }) else null,
        authRepository = authRepository,
    )
    // After the first sign-in, once, while Today shows: not over a screen the member went to on purpose.
    NotificationAskSlot(onToday = onToday && onTabRoot, ask = notificationAsk)
    // Once, over every screen, when a Child without control first shares (design 3.8).
    LocationNoticeSlot()
    // Once on this install, when a Child without control first opens the app with sharing set (design 6).
    StepsOnFirstOpenSlot(navigation)
    // Over every screen and sheet: a write waiting for a recent sign-in asks here, wherever it was made.
    ConfirmItsYouHost()
}

/**
 * The banners under every tab root's top bar: a newer app, then offline, each at most once, then those of
 * the [enabled] modules, such as the shopping list's while its offline changes are sent.
 */
@Composable
private fun ShellBanners(
    enabled: List<ModuleEntry>,
    onOpenAppUpdates: () -> Unit,
) {
    NewerAppBannerSlot(onOpenAppUpdates = onOpenAppUpdates)
    OfflineStateBanner()
    enabled.forEach { module -> module.banner?.let { banner -> key(module.key) { banner.Content() } } }
}

/**
 * Whether the bottom bar shows, [onTabRoot] taken in step with the NavHost rather than as the back stack
 * changes. The NavHost starts showing a new back stack's top from a LaunchedEffect, so a frame after the
 * back stack changed; a bar that went or came in that frame resized the screen still shown, which moved
 * what it holds at its bottom, such as the conversations' New conversation. Taken from a LaunchedEffect
 * too, the change lands in the frame the NavHost cuts to the new screen.
 */
@Composable
private fun barShownWith(onTabRoot: Boolean): Boolean {
    var shown by remember { mutableStateOf(onTabRoot) }
    LaunchedEffect(onTabRoot) { shown = onTabRoot }
    return shown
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

/** Pushes Send to over the screen shown while a share waits, unless it shows already. */
@Composable
private fun ShowPendingShare(
    navigation: ShellNavigation,
    shareInbox: ShareInbox,
) {
    val pending by shareInbox.pending.collectAsStateWithLifecycle()
    LaunchedEffect(navigation, pending) {
        if (pending == null) return@LaunchedEffect
        val shown = screensOf(navigation.navController.currentBackStack.value).lastOrNull()
        if (shown?.destination?.hasRoute<SendToRoute>() != true) navigation.push(SendToRoute)
    }
}

/**
 * Opens the tapped push waiting in [taps] once [modulesKnown], so a link into a switched-off module shows
 * the notifications list rather than the module; if the modules fail to load, it opens as if they were on.
 * The in-app notification is marked read in [scope], which outlives the tap, and the list and the bell load
 * again from the server once it is; a failure leaves it unread, as the member can still mark it in the list.
 */
@Composable
private fun ShowTappedNotification(
    navigation: ShellNavigation,
    taps: NotificationTaps,
    repository: NotificationsRepository,
    modulesKnown: Boolean,
    scope: CoroutineScope,
) {
    val pending by taps.pending.collectAsStateWithLifecycle()
    LaunchedEffect(navigation, pending, modulesKnown) {
        val tap = pending ?: return@LaunchedEffect
        if (!modulesKnown) return@LaunchedEffect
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

/** Today, the bar's modules and More, which is active while a More module's root is the tab shown. */
@Composable
private fun ShellBottomBar(
    tabs: ShellTabs,
    root: NavBackStackEntry?,
    settings: AccountScreenEntry?,
    onSelect: (Any) -> Unit,
    onOpenMore: () -> Unit,
) {
    fun isRoot(module: ModuleEntry) = root?.destination?.hasRoute(module.rootRoute::class) == true
    val moreCount = tabs.more.sumOf { key(it.key) { countOf(it.unreadCount) } } + countOf(settings?.unreadCount)
    BottomBar {
        BottomBarTab(
            selected = root?.destination?.hasRoute<TodayRoute>() == true,
            onClick = { onSelect(TodayRoute) },
            icon = Res.drawable.ic_house,
            label = stringResource(Res.string.common_nav_today),
        )
        tabs.bar.forEach { module ->
            val tab = module.tab ?: return@forEach
            key(module.key) {
                val count = countOf(module.unreadCount)
                BottomBarTab(
                    selected = isRoot(module),
                    onClick = { onSelect(module.rootRoute) },
                    icon = tab.icon,
                    label = stringResource(tab.label),
                    badge = if (count > 0) ({ Count(count = count) }) else null,
                )
            }
        }
        if (tabs.hasMore) {
            val unreadLabel = stringResource(Res.string.common_nav_unread, moreCount.toString())
            BottomBarTab(
                selected = tabs.more.any(::isRoot),
                onClick = onOpenMore,
                icon = Res.drawable.ic_ellipsis,
                label = stringResource(Res.string.common_nav_more),
                badge = if (moreCount > 0) ({ Dot(Modifier.semantics { contentDescription = unreadLabel }) }) else null,
            )
        }
    }
}

/** The latest of a destination's [count], 0 with none. */
@Composable
internal fun countOf(count: Flow<Int>?): Int {
    val flow = remember(count) { count ?: flowOf(0) }
    return flow.collectAsStateWithLifecycle(0).value
}
