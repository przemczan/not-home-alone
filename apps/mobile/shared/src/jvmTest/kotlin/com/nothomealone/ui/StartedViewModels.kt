package com.nothomealone.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.job
import kotlinx.coroutines.runBlocking

/**
 * The view models a test makes over a real HTTP client or DataStore, whose work ends on other threads. [end] them
 * before `Dispatchers.resetMain()`: work still running would come back to `Dispatchers.Main` while it is reset, and
 * fail whichever test runs then.
 */
class StartedViewModels {
    private val started = mutableListOf<ViewModel>()

    fun <T : ViewModel> add(model: T): T = model.also { started += it }

    /** Cancels their work and waits until none of it runs. */
    fun end() =
        runBlocking {
            started.forEach { model ->
                val work = model.viewModelScope.coroutineContext.job
                work.cancelAndJoin()
            }
        }
}
