package com.nothomealone

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation.NavDestination
import androidx.navigation.NavDestination.Companion.hasRoute
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.nothomealone.auth.AuthRepository
import com.nothomealone.auth.ServerAddress
import com.nothomealone.auth.ServerAddressRoute
import com.nothomealone.auth.ServerAddressScreen
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignInRoute
import com.nothomealone.auth.SignInScreen
import com.nothomealone.home.Home
import com.nothomealone.home.HomeScreen
import com.nothomealone.ui.catalogue.ComponentCatalogue
import com.nothomealone.ui.catalogue.ComponentCatalogueScreen
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.version.UpdateAppScreen
import com.nothomealone.version.UpdateServerScreen
import com.nothomealone.version.VersionGate
import com.nothomealone.version.VersionPrompt
import kotlinx.coroutines.launch
import org.koin.compose.koinInject

/**
 * The app's root: the theme and the navigation graph every screen hangs from (docs/mobile-app/decisions/0009).
 * It reads the kept session at start and routes on it: design 1.1 with no server, 1.3 to 1.6 signed out,
 * Home signed in. A version prompt (design 12.1, 12.2) covers everything while the app and the server share
 * no API version (docs/mobile-app/decisions/0018); its system back calls [onLeaveApp], which closes the app.
 * [debugTools] adds the screens only the debug build has, such as the component catalogue.
 */
@Composable
fun App(
    debugTools: Boolean = false,
    onLeaveApp: () -> Unit = {},
) {
    NhaTheme {
        val authRepository = koinInject<AuthRepository>()
        val versionGate = koinInject<VersionGate>()
        val session by authRepository.session.collectAsStateWithLifecycle()
        val prompt by versionGate.prompt.collectAsStateWithLifecycle()
        var checkedAtStart by remember { mutableStateOf(false) }

        LaunchedEffect(Unit) {
            authRepository.restore()
            authRepository.session.value.server
                ?.let { versionGate.check(it) }
            checkedAtStart = true
        }
        VersionRecheck(server = session.server.takeIf { checkedAtStart }, versionGate = versionGate)

        Box(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background)) {
            // Starting: the background only, for the moment the kept session takes to read.
            if (session != SessionState.Starting) {
                // Under a version prompt the screens stay, so nothing is lost, but can't be reached.
                val covered = if (prompt != null) Modifier.clearAndSetSemantics {} else Modifier
                Box(modifier = covered) { AppNavHost(session = session, debugTools = debugTools) }
            }
            prompt?.let { VersionPromptScreen(prompt = it, onLeaveApp = onLeaveApp) }
        }
    }
}

/** Checks the server's versions again on returning to the foreground, once the check at start is done. */
@Composable
private fun VersionRecheck(
    server: ServerAddress?,
    versionGate: VersionGate,
) {
    val scope = rememberCoroutineScope()
    LifecycleResumeEffect(server) {
        val check = server?.let { scope.launch { versionGate.onForeground(it) } }
        onPauseOrDispose { check?.cancel() }
    }
}

@Composable
private fun VersionPromptScreen(
    prompt: VersionPrompt,
    onLeaveApp: () -> Unit,
) {
    val focusManager = LocalFocusManager.current
    // The keyboard of a field underneath goes down.
    LaunchedEffect(Unit) { focusManager.clearFocus(force = true) }
    when (prompt) {
        is VersionPrompt.UpdateApp -> UpdateAppScreen(prompt = prompt, onLeaveApp = onLeaveApp)
        is VersionPrompt.UpdateServer -> UpdateServerScreen(prompt = prompt, onLeaveApp = onLeaveApp)
    }
}

@Composable
private fun AppNavHost(
    session: SessionState,
    debugTools: Boolean,
) {
    val navController = rememberNavController()
    val route = routeOf(session)
    LaunchedEffect(route) { navController.showRoute(route) }

    NavHost(navController = navController, startDestination = route) {
        composable<ServerAddressRoute> { ServerAddressScreen() }
        composable<SignInRoute> { SignInScreen() }
        composable<Home> {
            HomeScreen(
                onOpenComponentCatalogue =
                    if (debugTools) {
                        { navController.navigate(ComponentCatalogue) }
                    } else {
                        null
                    },
            )
        }
        if (debugTools) {
            composable<ComponentCatalogue> { ComponentCatalogueScreen() }
        }
    }
}

/** The route the session opens at; Starting never reaches the graph. */
private fun routeOf(session: SessionState): Any =
    when (session) {
        is SessionState.SignedIn -> Home
        is SessionState.SignedOut -> SignInRoute
        is SessionState.NoServer, SessionState.Starting -> ServerAddressRoute
    }

/**
 * Opens [route] as the only screen when the session moved elsewhere, so a screen of the last session's
 * (and its model) is gone; a screen opened from [route], such as the catalogue from Home, stays.
 */
private fun NavHostController.showRoute(route: Any) {
    val current = currentDestination
    val shown = current != null && (current.isRoute(route) || (route == Home && current.hasRoute<ComponentCatalogue>()))
    if (shown) return
    navigate(route) {
        popUpTo(graph.id) { inclusive = true }
        launchSingleTop = true
    }
}

private fun NavDestination.isRoute(route: Any): Boolean =
    when (route) {
        Home -> hasRoute<Home>()
        SignInRoute -> hasRoute<SignInRoute>()
        else -> hasRoute<ServerAddressRoute>()
    }

/** The server the session is on, null with none chosen yet. */
private val SessionState.server: ServerAddress?
    get() =
        when (this) {
            is SessionState.SignedIn -> server
            is SessionState.SignedOut -> server
            is SessionState.NoServer, SessionState.Starting -> null
        }
