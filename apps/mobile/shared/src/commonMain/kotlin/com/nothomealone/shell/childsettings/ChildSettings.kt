package com.nothomealone.shell.childsettings

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.modules.ChildSettings
import com.nothomealone.modules.ChildSettingsSlot
import com.nothomealone.modules.EnabledModules
import com.nothomealone.modules.firstOfferedSlot
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import org.koin.compose.koinInject

/**
 * The shell's routing of what a module lets a Parent set for a Child
 * (docs/modules/decisions/0019-slots-offered-through-the-shell-and-the-platform.md): what a Child's page is offered,
 * live as the modules and the Parent's permissions change. It names no module.
 */
class ChildSettingsRouter(
    private val enabledModules: EnabledModules,
) {
    val offered: Flow<ChildSettingsSlot?> =
        enabledModules.access
            .map { access -> firstOfferedSlot(enabledModules.registered, access, ChildSettingsSlot::needs) { it.childSettings } }
            .distinctUntilChanged()
}

/** What a Parent sets for [childId] in a module; null while no module offers it. */
@Composable
fun rememberChildSettings(
    childId: String,
    name: String,
    router: ChildSettingsRouter = koinInject(),
): ChildSettings? {
    val offered by router.offered.collectAsStateWithLifecycle(null)
    return offered?.settingsOf(childId, name)
}
