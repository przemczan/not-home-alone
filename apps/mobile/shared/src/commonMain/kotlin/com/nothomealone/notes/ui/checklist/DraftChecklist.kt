package com.nothomealone.notes.ui.checklist

import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.nothomealone.notes.data.CHECKLIST_ITEM_TEXT_MAX_LENGTH
import com.nothomealone.notes.data.CHECKLIST_MAX_INDENT
import com.nothomealone.notes.data.CHECKLIST_MAX_ITEMS
import com.nothomealone.notes.data.NewChecklistItem

/** An item of a checklist not saved yet: its text as typed and its indent; [key] names it on the phone alone. */
data class DraftChecklistItem(
    val key: String,
    val text: String,
    val indent: Int,
)

/**
 * A new note's checklist, kept on the phone until the note is made (the web's draft-checklist): its items
 * change with the same rules as a saved checklist's, at most [CHECKLIST_MAX_ITEMS] of them, indented one
 * level at most. It also holds which item's text is being edited, for [DraftChecklistSection].
 */
@Stable
class DraftChecklist {
    private var lastKey = 0

    /** The items in their order, each with a key that stays while it moves. */
    var items: List<DraftChecklistItem> by mutableStateOf(emptyList())
        private set

    /** Any item with text: the note has a checklist to make. */
    val hasContent: Boolean get() = items.any { it.text.isNotBlank() }

    /** Whether another item fits. */
    val canAdd: Boolean get() = canAddTo(items.size)

    /** The item whose text is being edited; one at a time. */
    internal var editingKey: String? by mutableStateOf(null)
        private set

    /** The items to make with the note: empty ones dropped, text trimmed, in order with their indent. */
    fun itemsToCreate(): List<NewChecklistItem> =
        items.mapNotNull { item ->
            newItemText(item.text)?.let { NewChecklistItem(text = it, indent = item.indent.coerceIn(0, CHECKLIST_MAX_INDENT)) }
        }

    /**
     * Adds an empty item at [indent] after the item [afterKey] names, or last when null, and edits it; at
     * the limit, adds nothing. Answers the new item's key.
     */
    fun add(
        afterKey: String? = null,
        indent: Int = 0,
    ): String? {
        if (!canAdd) return null
        lastKey++
        val added = DraftChecklistItem(key = "draft-item-$lastKey", text = "", indent = indent.coerceIn(0, CHECKLIST_MAX_INDENT))
        val after = items.indexOfFirst { it.key == afterKey }
        items = items.toMutableList().apply { add(if (afterKey == null || after < 0) size else after + 1, added) }
        edit(added.key)
        return added.key
    }

    fun changeText(
        key: String,
        text: String,
    ) = update(key) { it.copy(text = text.take(CHECKLIST_ITEM_TEXT_MAX_LENGTH)) }

    fun indent(key: String) = update(key) { if (canIndent(it.indent)) it.copy(indent = it.indent + 1) else it }

    fun outdent(key: String) = update(key) { if (canOutdent(it.indent)) it.copy(indent = it.indent - 1) else it }

    /** Moves the item up one place; the first stays. */
    fun moveUp(key: String) = move(key, ::moveUpPlace)

    /** Moves the item down one place; the last stays. */
    fun moveDown(key: String) = move(key, ::moveDownPlace)

    /** Deletes the item, and the one above it (else below) is edited if it was. The only item stays, so there is one to type in. */
    fun delete(key: String) {
        if (items.size <= 1) return
        val index = items.indexOfFirst { it.key == key }
        if (index < 0) return
        val next = focusAfterDelete(items.map { it.key }, index)
        items = items.filterIndexed { at, _ -> at != index }
        if (editingKey == key) editingKey = null
        next?.let(::edit)
    }

    /** Whether the item may be deleted: not the only one. */
    internal val canDelete: Boolean get() = items.size > 1

    /** Starts with one empty item, edited, unless it has items already. */
    internal fun start() {
        if (items.isEmpty()) add() else items.firstOrNull()?.key?.let(::edit)
    }

    internal fun edit(key: String) {
        editingKey = key
    }

    internal fun finishEditing(key: String) {
        if (editingKey == key) editingKey = null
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
        if (index < 0) return
        val to = place(items.map { it.key }, index) ?: return
        items = moveTo(items, index, to) { it.key }
    }
}
