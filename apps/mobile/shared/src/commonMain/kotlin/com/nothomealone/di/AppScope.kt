package com.nothomealone.di

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlin.coroutines.CoroutineContext

/**
 * Work that must outlive the screen that starts it, for as long as the app runs: such as clearing a list's
 * bought items, sent once its Undo snackbar has gone, even when the member has left the list meanwhile. A
 * failure of one job leaves the others running; tests pass their own [coroutineContext].
 */
class AppScope(
    override val coroutineContext: CoroutineContext = SupervisorJob() + Dispatchers.Default,
) : CoroutineScope
