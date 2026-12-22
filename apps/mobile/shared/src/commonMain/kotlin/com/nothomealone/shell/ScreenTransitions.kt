package com.nothomealone.shell

import androidx.compose.animation.AnimatedContentTransitionScope
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.unit.IntOffset
import androidx.navigation.NavBackStackEntry
import com.nothomealone.ui.theme.NhaEasing
import com.nothomealone.ui.theme.NhaScreenMotion
import com.nothomealone.ui.theme.NhaTheme

/** How a NavHost moves between screens; nothing moves when the system asks for reduced motion. */
internal class ScreenTransitions(
    val enter: AnimatedContentTransitionScope<NavBackStackEntry>.() -> EnterTransition,
    val exit: AnimatedContentTransitionScope<NavBackStackEntry>.() -> ExitTransition,
    val popEnter: AnimatedContentTransitionScope<NavBackStackEntry>.() -> EnterTransition = enter,
    val popExit: AnimatedContentTransitionScope<NavBackStackEntry>.() -> ExitTransition = exit,
)

private val Cut = ScreenTransitions(enter = { EnterTransition.None }, exit = { ExitTransition.None })

/** Screens fade into each other, as while signing in. */
@Composable
internal fun rememberFadeTransitions(): ScreenTransitions {
    val reducedMotion = NhaTheme.reducedMotion
    return remember(reducedMotion) {
        if (reducedMotion) {
            Cut
        } else {
            val fade = tween<Float>(NhaScreenMotion.durationScreen)
            ScreenTransitions(enter = { fadeIn(fade) }, exit = { fadeOut(fade) })
        }
    }
}

/**
 * The shell's (docs/mobile-app/ui-guidelines.md, section 8): a pushed screen slides in from the end over the one it
 * leaves, and back out over it. Changing tabs ([isTabChange], given the screen gone to) cuts.
 */
@Composable
internal fun rememberPushTransitions(isTabChange: (NavBackStackEntry) -> Boolean): ScreenTransitions {
    val reducedMotion = NhaTheme.reducedMotion
    return remember(reducedMotion, isTabChange) {
        if (reducedMotion) {
            Cut
        } else {
            val slide = tween<IntOffset>(NhaScreenMotion.durationPushedScreen, easing = NhaEasing.easeSheet)
            ScreenTransitions(
                enter = { if (isTabChange(targetState)) EnterTransition.None else slideInHorizontally(slide) { it } },
                // The screen under the moving one stays as it was until that has covered it.
                exit = { if (isTabChange(targetState)) ExitTransition.None else ExitTransition.KeepUntilTransitionsFinished },
                popEnter = { EnterTransition.None },
                popExit = { slideOutHorizontally(slide) { it } },
            )
        }
    }
}
