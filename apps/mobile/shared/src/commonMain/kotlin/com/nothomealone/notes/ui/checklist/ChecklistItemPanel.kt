package com.nothomealone.notes.ui.checklist

import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.notes.data.CHECKLIST_ITEM_TEXT_MAX_LENGTH
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_arrow_down
import com.nothomealone.resources.ic_arrow_up
import com.nothomealone.resources.ic_indent_decrease
import com.nothomealone.resources.ic_indent_increase
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.notes_checklist_item_text
import com.nothomealone.resources.notes_checklist_move_down
import com.nothomealone.resources.notes_checklist_move_up
import com.nothomealone.resources.notes_mobile_checklist_delete_item
import com.nothomealone.resources.notes_mobile_checklist_move_in
import com.nothomealone.resources.notes_mobile_checklist_move_out
import com.nothomealone.resources.notes_mobile_checklist_save
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.OptionTile
import com.nothomealone.ui.components.OptionTiles
import com.nothomealone.ui.components.PanelNameField
import org.jetbrains.compose.resources.stringResource

/** What the panel of a checklist's item does, for a saved note's and for a new one's; null where the item can't go that way. */
internal class ChecklistItemActions(
    val onMoveUp: (() -> Unit)?,
    val onMoveDown: (() -> Unit)?,
    val onMoveIn: (() -> Unit)?,
    val onMoveOut: (() -> Unit)?,
    val onDelete: () -> Unit,
    /** The text as typed, trimmed and never empty. */
    val onSave: (text: String) -> Unit,
)

/**
 * An item of a checklist: its [text] to change, where it stands and Delete. Moving shows at once in the list behind the
 * panel, which stays open for the next step; Save, Delete and the cross call [onClose]. While [offline] it can't save, so
 * what is typed stays.
 */
@Composable
internal fun checklistItemPanel(
    itemId: String,
    text: String,
    actions: ChecklistItemActions,
    onClose: () -> Unit,
    offline: Boolean = false,
): DockPanel {
    val field = rememberTextFieldState(text)
    val typed = field.text.toString().trim()
    val canSave = typed.isNotEmpty() && !offline

    fun save() {
        if (!canSave) return
        actions.onSave(typed)
        onClose()
    }
    val label = stringResource(Res.string.notes_checklist_item_text)
    return DockPanel(
        key = "checklist-item-$itemId",
        title = text,
        onClose = onClose,
        hasUnsavedChanges = typed != text,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.notes_mobile_checklist_save),
                onClick = ::save,
                enabled = canSave,
            )
        },
    ) {
        PanelNameField(state = field, placeholder = label, maxLength = CHECKLIST_ITEM_TEXT_MAX_LENGTH, onDone = ::save)
        val places =
            listOfNotNull(
                actions.onMoveUp?.let {
                    OptionTile(
                        stringResource(Res.string.notes_checklist_move_up),
                        Res.drawable.ic_arrow_up,
                        onClick = it,
                    )
                },
                actions.onMoveDown?.let {
                    OptionTile(stringResource(Res.string.notes_checklist_move_down), Res.drawable.ic_arrow_down, onClick = it)
                },
                actions.onMoveIn?.let {
                    OptionTile(stringResource(Res.string.notes_mobile_checklist_move_in), Res.drawable.ic_indent_increase, onClick = it)
                },
                actions.onMoveOut?.let {
                    OptionTile(stringResource(Res.string.notes_mobile_checklist_move_out), Res.drawable.ic_indent_decrease, onClick = it)
                },
            )
        if (places.isNotEmpty()) OptionTiles(places)
        OptionRow(
            text = stringResource(Res.string.notes_mobile_checklist_delete_item),
            icon = Res.drawable.ic_trash_2,
            onClick = {
                actions.onDelete()
                onClose()
            },
            destructive = true,
            modifier = Modifier.testTag("checklist-item-delete"),
        )
    }
}
