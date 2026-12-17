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

@Composable
internal fun rememberScreenTransitions(): ScreenTransitions {
    val reducedMotion = NhaTheme.reducedMotion
    return remember(reducedMotion) {
        if (reducedMotion) {
            ScreenTransitions(enter = { EnterTransition.None }, exit = { ExitTransition.None })
        } else {
            ScreenTransitions(
                enter = { fadeIn(animationSpec = tween(NhaScreenMotion.durationScreen)) },
                exit = { fadeOut(animationSpec = tween(NhaScreenMotion.durationScreen)) },
            )
        }
    }
}
