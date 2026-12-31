package com.nothomealone.applock

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.LifecycleRegistry
import androidx.lifecycle.compose.LocalLifecycleOwner

/**
 * The lifecycle of the screens under the lock: the app's own, but never resumed while covered, so they load and what
 * marks a chat read waits (docs/mobile-app/decisions/0043).
 */
@Composable
internal fun rememberUnseenWhileCovered(appLock: AppLock): LifecycleOwner {
    val app = LocalLifecycleOwner.current.lifecycle
    val unseen = remember(app, appLock) { UnseenWhileCovered(isCovered = { appLock.state.value.covers }) }
    DisposableEffect(app, unseen) {
        val observer = LifecycleEventObserver { _, event -> unseen.follow(event.targetState) }
        app.addObserver(observer)
        onDispose {
            app.removeObserver(observer)
            unseen.follow(Lifecycle.State.DESTROYED)
        }
    }
    LaunchedEffect(app, unseen) { appLock.state.collect { unseen.follow(app.currentState) } }
    return unseen
}

/**
 * It asks [isCovered] at each event of the app's lifecycle rather than being told by the composition, which comes later:
 * the screens would be resumed for a moment before the lock.
 */
private class UnseenWhileCovered(
    private val isCovered: () -> Boolean,
) : LifecycleOwner {
    override val lifecycle = LifecycleRegistry(this)

    fun follow(app: Lifecycle.State) {
        val state = if (isCovered()) minOf(app, Lifecycle.State.STARTED) else app
        val neverStarted = lifecycle.currentState == Lifecycle.State.INITIALIZED
        // A lifecycle can't go from its beginning straight to its end, nor on from its end.
        if (state == Lifecycle.State.DESTROYED && neverStarted) return
        if (lifecycle.currentState != Lifecycle.State.DESTROYED) lifecycle.currentState = state
    }
}
