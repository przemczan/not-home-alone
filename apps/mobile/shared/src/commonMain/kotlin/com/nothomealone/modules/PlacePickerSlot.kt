package com.nothomealone.modules

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.nothomealone.links.StoredLink

/**
 * A picker of places a module offers other modules' forms, such as Location's family places for a Calendar event's
 * place (docs/modules/decisions/0019-slots-offered-through-the-shell-and-the-platform.md). The shell routes it to
 * the forms ([com.nothomealone.shell.placepicker.rememberPlacePicker]), so the form's module never names the one
 * offering it.
 */
interface PlacePickerSlot {
    /** The member's permission on the offering module the picker needs; below it, no form is offered it. */
    val needs: ModulePermission

    /**
     * The picker, drawn in the form in place of the place's text field, as a field with [label] and [error] under
     * it. [value] is the place picked now, null for none; [onChange] gets the place picked, or null once cleared.
     */
    @Composable
    fun Picker(
        label: String,
        value: StoredLink?,
        onChange: (StoredLink?) -> Unit,
        modifier: Modifier,
        error: String?,
    )
}
