package com.nothomealone.shell.newevent

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.modules.EnabledModules
import com.nothomealone.modules.ModuleAccess
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.NewEventSlot
import com.nothomealone.modules.firstOfferedSlot
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import org.koin.compose.koinInject

/**
 * The shell's routing of the new event form (docs/mobile-app/decisions/0031), as the web's useNewEvent: the form a
 * screen is offered, live as the modules and the member's permissions change. It names no module.
 */
class NewEventRouter(
    private val enabledModules: EnabledModules,
) {
    /** The form offered now, as [offeredNewEvent] says. */
    val offered: Flow<NewEventSlot?> =
        enabledModules.access
            .map { access -> offeredNewEvent(enabledModules.registered, access) }
            .distinctUntilChanged()
}

/**
 * The new event form the first of the [registered] modules offers while it is open to the member ([access]) with the
 * permission it needs; null for none, or while the modules load ([access] null).
 */
fun offeredNewEvent(
    registered: List<ModuleEntry>,
    access: Map<String, ModuleAccess>?,
): NewEventSlot? = firstOfferedSlot(registered, access, NewEventSlot::needs) { it.newEvent }

/** The new event form another module offers a screen, null for none, so the screen hides what opens it. */
@Composable
fun rememberNewEvent(router: NewEventRouter = koinInject()): NewEventSlot? {
    val offered by router.offered.collectAsStateWithLifecycle(null)
    return offered
}
