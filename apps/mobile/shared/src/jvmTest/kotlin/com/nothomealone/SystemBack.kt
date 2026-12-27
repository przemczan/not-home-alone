package com.nothomealone

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.navigationevent.DirectNavigationEventInput
import androidx.navigationevent.NavigationEventDispatcher
import androidx.navigationevent.NavigationEventDispatcherOwner
import androidx.navigationevent.compose.LocalNavigationEventDispatcherOwner

/**
 * The system back for a screen under test: the desktop's Escape key reaches only what is focused, while
 * Android's back gesture reaches the NavigationEventHandlers of the screen whatever has focus.
 */
class SystemBack {
    private val input = DirectNavigationEventInput()

    /** How many Backs no screen took, each of which leaves the app. */
    var leaves = 0
        private set

    private val dispatcher = NavigationEventDispatcher(onBackCompletedFallback = { leaves++ }).also { it.addInput(input) }
    private val owner =
        object : NavigationEventDispatcherOwner {
            override val navigationEventDispatcher = dispatcher
        }

    /** Gives [content] this back to listen to. */
    @Composable
    fun Provide(content: @Composable () -> Unit) {
        CompositionLocalProvider(LocalNavigationEventDispatcherOwner provides owner, content = content)
    }

    /** A completed back gesture; call it on the UI thread. */
    fun press() = input.backCompleted()
}
