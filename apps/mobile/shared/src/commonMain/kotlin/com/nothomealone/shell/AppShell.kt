package com.nothomealone.shell

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.navigation.NavDestination
import androidx.navigation.NavDestination.Companion.hasRoute
import androidx.navigation.NavHostController
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import com.nothomealone.auth.ServerAddressRoute
import com.nothomealone.auth.ServerAddressScreen
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignInRoute
import com.nothomealone.auth.SignInScreen
import kotlinx.serialization.Serializable

/** The signed-in shell's route in the app's graph. */
@Serializable
data object SignedInRoute

/**
 * The app's screens, routed on the [session]: the server's address with no server, sign-in when signed out, and the
 * signed-in shell with its tabs (docs/mobile-app/decisions/0013). [debugTools] adds the screens only the
 * debug build has, such as the component catalogue.
 */
@Composable
fun AppShell(
    session: SessionState,
    debugTools: Boolean,
) {
    val navController = rememberNavController()
    val route = routeOf(session)
    LaunchedEffect(route) { navController.showRoute(route) }

    val transitions = rememberScreenTransitions()
    NavHost(
        navController = navController,
        startDestination = route,
        enterTransition = transitions.enter,
        exitTransition = transitions.exit,
        popEnterTransition = transitions.popEnter,
        popExitTransition = transitions.popExit,
    ) {
        composable<ServerAddressRoute> { ServerAddressScreen() }
        composable<SignInRoute> { SignInScreen() }
        composable<SignedInRoute> { SignedInShell(debugTools = debugTools) }
    }
}

/** The route the session opens at; Starting never reaches the graph. */
private fun routeOf(session: SessionState): Any =
    when (session) {
        is SessionState.SignedIn -> SignedInRoute
        is SessionState.SignedOut -> SignInRoute
        is SessionState.NoServer, SessionState.Starting -> ServerAddressRoute
    }

/** Opens [route] as the only screen when the session moved elsewhere, so the last session's screens are gone. */
private fun NavHostController.showRoute(route: Any) {
    if (currentDestination?.isRoute(route) == true) return
    navigate(route) {
        popUpTo(graph.id) { inclusive = true }
        launchSingleTop = true
    }
}

private fun NavDestination.isRoute(route: Any): Boolean =
    when (route) {
        SignedInRoute -> hasRoute<SignedInRoute>()
        SignInRoute -> hasRoute<SignInRoute>()
        else -> hasRoute<ServerAddressRoute>()
    }
