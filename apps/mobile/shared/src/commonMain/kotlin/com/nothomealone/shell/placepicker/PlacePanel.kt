package com.nothomealone.shell.placepicker

import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.modules.FoundPlace
import com.nothomealone.modules.FoundPlaces
import com.nothomealone.modules.PlacePickerSlot
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.ic_refresh_cw
import com.nothomealone.resources.ic_x
import com.nothomealone.resources.mobile_place_panel_find
import com.nothomealone.resources.mobile_place_panel_remove
import com.nothomealone.resources.mobile_place_panel_title
import com.nothomealone.resources.mobile_place_panel_use_typed
import com.nothomealone.resources.mobile_place_panel_write
import com.nothomealone.resources.mobile_states_try_again
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.ScreenRow
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource

/**
 * Where something is, in the dock's panel over the form that opened it: the dock's field, starting with what was
 * [written], finds the places of the [picker] another module offers, and "Use “aqua” as written" keeps the words
 * themselves ([onWrite]), all there is without a picker. [onRemove] is null while there is no place to take away.
 */
@Composable
fun placePanel(
    key: Any,
    written: String,
    picker: PlacePickerSlot?,
    maxLength: Int,
    onWrite: (String) -> Unit,
    onPick: (FoundPlace) -> Unit,
    onRemove: (() -> Unit)?,
    onClose: () -> Unit,
): DockPanel {
    val input = rememberTextFieldState(written)
    val text = input.text.toString().trim()
    val title = stringResource(Res.string.mobile_place_panel_title)
    val placeholder = if (picker == null) Res.string.mobile_place_panel_write else Res.string.mobile_place_panel_find
    val found = picker?.found(text) ?: FoundPlaces(emptyList())
    return DockPanel(
        key = key,
        title = title,
        onClose = onClose,
        row = {
            DockFieldRow(
                state = input,
                placeholder = stringResource(placeholder),
                sendLabel = stringResource(Res.string.mobile_place_panel_use_typed, text),
                onSend = onWrite,
                maxLength = maxLength,
                focusOnOpen = true,
            )
        },
    ) {
        val scope = rememberCoroutineScope()
        if (text.isEmpty()) PanelTitle(title)
        found.places.forEach { place ->
            ScreenRow(
                title = place.name,
                supporting = place.supporting,
                lead = { LeadTile(place.icon) },
                onClick = { onPick(place) },
            )
        }
        if (text.isNotEmpty()) {
            OptionRow(
                text = stringResource(Res.string.mobile_place_panel_use_typed, text),
                icon = Res.drawable.ic_plus,
                onClick = { onWrite(text) },
                modifier = Modifier.testTag("place-as-written"),
            )
        }
        found.onRetry?.let { retry ->
            OptionRow(
                text = stringResource(Res.string.mobile_states_try_again),
                icon = Res.drawable.ic_refresh_cw,
                onClick = { scope.launch { retry() } },
            )
        }
        if (onRemove != null) {
            OptionRow(
                text = stringResource(Res.string.mobile_place_panel_remove),
                icon = Res.drawable.ic_x,
                onClick = onRemove,
                modifier = Modifier.testTag("place-remove"),
            )
        }
        found.note?.let { PanelText(it) }
    }
}
