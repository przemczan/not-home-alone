package com.nothomealone.platform

import android.os.Handler
import android.os.Looper
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.ProcessLifecycleOwner
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** The process's lifecycle: in the foreground from the first activity's start to the last one's stop. */
class AndroidAppForeground : AppForeground {
    private val lifecycle = ProcessLifecycleOwner.get().lifecycle
    private val current = MutableStateFlow(false)
    override val inForeground: StateFlow<Boolean> = current.asStateFlow()

    init {
        // A lifecycle takes observers on the main thread only; Koin may create this on another.
        Handler(Looper.getMainLooper()).post {
            current.value = lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)
            lifecycle.addObserver(
                LifecycleEventObserver { _, _ ->
                    current.value = lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)
                },
            )
        }
    }
}
