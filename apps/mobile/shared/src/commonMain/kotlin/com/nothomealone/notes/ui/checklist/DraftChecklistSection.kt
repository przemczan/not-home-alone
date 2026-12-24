package com.nothomealone.notes.ui.checklist

import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import com.nothomealone.ui.components.DockPanel

/** A new note's checklist among the rows of the draft; its items are ticked once the note is made. */
internal fun LazyListScope.draftChecklistSection(
    items: List<DraftChecklistItem>,
    onOpen: ((key: String) -> Unit)?,
) {
    items(items, key = { it.key }) { item ->
        ChecklistRow(
            itemId = item.key,
            text = item.text,
            indent = item.indent,
            ticked = false,
            onTick = null,
            onOpen = onOpen?.let { open -> { open(item.key) } },
        )
    }
}

/** The panel of the draft's item [key], or null once it is gone. [onDeleted] gets the item and what puts it back. */
@Composable
internal fun draftItemPanel(
    draft: DraftChecklist,
    key: String,
    onDeleted: (DraftChecklistItem, undo: () -> Unit) -> Unit,
    onClose: () -> Unit,
): DockPanel? {
    val keys = draft.items.map { it.key }
    val index = keys.indexOf(key)
    val item = draft.items.getOrNull(index) ?: return null
    return checklistItemPanel(
        itemId = key,
        text = item.text,
        actions =
            ChecklistItemActions(
                onMoveUp = moveUpPlace(keys, index)?.let { { draft.moveUp(key) } },
                onMoveDown = moveDownPlace(keys, index)?.let { { draft.moveDown(key) } },
                onMoveIn = if (canIndent(item.indent)) ({ draft.indent(key) }) else null,
                onMoveOut = if (canOutdent(item.indent)) ({ draft.outdent(key) }) else null,
                onDelete = { draft.delete(key)?.let { undo -> onDeleted(item, undo) } },
                onSave = { text -> draft.changeText(key, text) },
            ),
        onClose = onClose,
    )
}
