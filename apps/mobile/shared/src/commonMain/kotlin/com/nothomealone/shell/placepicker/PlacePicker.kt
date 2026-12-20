package com.nothomealone.shell.placepicker

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.modules.EnabledModules
import com.nothomealone.modules.ModuleAccess
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.PlacePickerSlot
import com.nothomealone.modules.covers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import org.koin.compose.koinInject

/**
 * The shell's routing of place pickers (docs/modules/decisions/0019-slots-offered-through-the-shell-and-the-
 * platform.md), as the web's usePlacePicker: the picker a form is offered, live as the modules and the member's
 * permissions change. It names no module.
 */
class PlacePickerRouter(
    private val enabledModules: EnabledModules,
) {
    /** The picker offered now, as [offeredPlacePicker] says. */
    val offered: Flow<PlacePickerSlot?> =
        enabledModules.access
            .map { access -> offeredPlacePicker(enabledModules.registered, access) }
            .distinctUntilChanged()
}

/**
 * The picker of places the first of the [registered] modules offers while it is open to the member ([access]) with
 * the permission it needs; null for none, or while the modules load ([access] null).
 */
fun offeredPlacePicker(
    registered: List<ModuleEntry>,
    access: Map<String, ModuleAccess>?,
): PlacePickerSlot? {
    if (access == null) return null
    return registered.firstNotNullOfOrNull { entry ->
        val picker = entry.placePicker ?: return@firstNotNullOfOrNull null
        val open = access[entry.key] as? ModuleAccess.Open ?: return@firstNotNullOfOrNull null
        picker.takeIf { open.permission.covers(it.needs) }
    }
}

/** The picker of places another module offers a form, null for none, so the form keeps its place as text. */
@Composable
fun rememberPlacePicker(router: PlacePickerRouter = koinInject()): PlacePickerSlot? {
    val offered by router.offered.collectAsStateWithLifecycle(null)
    return offered
}
