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
import com.nothomealone.ui.theme.NhaScreenMotion
import com.nothomealone.ui.theme.NhaTheme

/**
 * The fade every NavHost uses between screens: [NhaScreenMotion.durationScreen] long, and none at all
 * when the system asks for reduced motion.
 */
internal class ScreenTransitions(
    val enter: AnimatedContentTransitionScope<NavBackStackEntry>.() -> EnterTransition,
    val exit: AnimatedContentTransitionScope<NavBackStackEntry>.() -> ExitTransition,
)

/**
 * [ScreenTransitions] that cut, with no fade, between two screens [cutsBetween] names: those whose
 * space changes under them, such as the bottom bar going, where both screens would jump while they fade.
 */
@Composable
internal fun rememberScreenTransitions(
    cutsBetween: (from: NavBackStackEntry, to: NavBackStackEntry) -> Boolean = { _, _ -> false },
): ScreenTransitions {
    val reducedMotion = NhaTheme.reducedMotion
    return remember(reducedMotion, cutsBetween) {
        if (reducedMotion) {
            ScreenTransitions(enter = { EnterTransition.None }, exit = { ExitTransition.None })
        } else {
            val fade = tween<Float>(NhaScreenMotion.durationScreen)
            ScreenTransitions(
                enter = { if (cutsBetween(initialState, targetState)) EnterTransition.None else fadeIn(animationSpec = fade) },
                exit = { if (cutsBetween(initialState, targetState)) ExitTransition.None else fadeOut(animationSpec = fade) },
            )
        }
    }
}
