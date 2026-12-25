package com.nothomealone.shell

import androidx.compose.animation.AnimatedContentTransitionScope
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.navigation.NavBackStackEntry
import com.nothomealone.ui.theme.NhaDuration
import com.nothomealone.ui.theme.NhaEasing
import com.nothomealone.ui.theme.NhaTheme

/** How a NavHost moves between screens; nothing moves when the system asks for reduced motion. */
internal class ScreenTransitions(
    val enter: AnimatedContentTransitionScope<NavBackStackEntry>.() -> EnterTransition,
    val exit: AnimatedContentTransitionScope<NavBackStackEntry>.() -> ExitTransition,
    val popEnter: AnimatedContentTransitionScope<NavBackStackEntry>.() -> EnterTransition,
    val popExit: AnimatedContentTransitionScope<NavBackStackEntry>.() -> ExitTransition,
)

private val Cut =
    ScreenTransitions(
        enter = { EnterTransition.None },
        exit = { ExitTransition.None },
        popEnter = { EnterTransition.None },
        popExit = { ExitTransition.None },
    )

/**
 * Every change of screen, tabs and signing in included (docs/mobile-app/ui-guidelines.md, section 8): the new screen
 * fades in over the one it leaves, and Back fades the top one out over the one below. The screen underneath stays opaque
 * until the change is over, so what both show, such as the dock, doesn't dim on the way.
 */
@Composable
internal fun rememberScreenTransitions(): ScreenTransitions {
    val reducedMotion = NhaTheme.reducedMotion
    return remember(reducedMotion) {
        if (reducedMotion) {
            Cut
        } else {
            val fade = tween<Float>(NhaDuration.durationBase, easing = NhaEasing.easeOut)
            ScreenTransitions(
                enter = { fadeIn(fade) },
                exit = { ExitTransition.KeepUntilTransitionsFinished },
                popEnter = { EnterTransition.None },
                popExit = { fadeOut(fade) },
            )
        }
    }
}
