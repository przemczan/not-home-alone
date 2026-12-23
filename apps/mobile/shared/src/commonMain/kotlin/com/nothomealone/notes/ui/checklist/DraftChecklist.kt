package com.nothomealone.notes.ui.checklist

import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.nothomealone.notes.data.CHECKLIST_MAX_ITEMS
import com.nothomealone.notes.data.NewChecklistItem

/** An item of a checklist not saved yet: its text, never empty, and its indent; [key] names it on the phone alone. */
data class DraftChecklistItem(
    val key: String,
    val text: String,
    val indent: Int = 0,
)

/**
 * A new note's checklist, kept on the phone until the note is made (the web's draft-checklist): its items change with the
 * same rules as a saved checklist's, at most [CHECKLIST_MAX_ITEMS] of them, indented one level at most.
 */
@Stable
class DraftChecklist {
    private var lastKey = 0

    /** The items in their order, each with a key that stays while it moves. */
    var items: List<DraftChecklistItem> by mutableStateOf(emptyList())
        private set

    /** What is typed in the dock's field and not added yet: the note is made with it as its last item, so it isn't lost. */
    val typed: TextFieldState = TextFieldState()

    /** Whether another item fits. */
    val canAdd: Boolean get() = canAddTo(items.size)

    /** The items to make with the note, in order with their indent. */
    fun itemsToCreate(): List<NewChecklistItem> {
        val last = newItemText(typed.text)?.let { NewChecklistItem(text = it, indent = 0) }
        return items.map { NewChecklistItem(text = it.text, indent = it.indent) } + listOfNotNull(last)
    }

    /** Adds an item of [typed] text, trimmed, as the last; empty text, and one more than fits, adds nothing. */
    fun add(typed: String) {
        val text = newItemText(typed) ?: return
        if (!canAdd) return
        lastKey++
        items = items + DraftChecklistItem(key = "draft-item-$lastKey", text = text)
    }

    /** Sets [typed] as the item's text, trimmed; emptied, it keeps its own. */
    fun changeText(
        key: String,
        typed: String,
    ) = update(key) { item -> (textEdit(item.text, typed) as? TextEdit.Change)?.let { item.copy(text = it.text) } ?: item }

    fun indent(key: String) = update(key) { if (canIndent(it.indent)) it.copy(indent = it.indent + 1) else it }

    fun outdent(key: String) = update(key) { if (canOutdent(it.indent)) it.copy(indent = it.indent - 1) else it }

    /** Moves the item up one place; the first stays. */
    fun moveUp(key: String) = move(key, ::moveUpPlace)

    /** Moves the item down one place; the last stays. */
    fun moveDown(key: String) = move(key, ::moveDownPlace)

    /** Deletes the item and answers what puts it back where it was, or null when there is no such item. */
    fun delete(key: String): (() -> Unit)? {
        val index = items.indexOfFirst { it.key == key }
        val item = items.getOrNull(index) ?: return null
        items = items - item
        return { items = items.toMutableList().apply { add(index.coerceAtMost(size), item) } }
    }

    private fun update(
        key: String,
        change: (DraftChecklistItem) -> DraftChecklistItem,
    ) {
        items = items.map { if (it.key == key) change(it) else it }
    }

    private fun move(
        key: String,
        place: (List<String>, Int) -> MovePlace<String>?,
    ) {
        val index = items.indexOfFirst { it.key == key }
        val to = place(items.map { it.key }, index) ?: return
        items = moveTo(items, index, to) { it.key }
    }
}
