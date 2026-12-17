package com.nothomealone.notes.ui.checklist

import com.nothomealone.notes.data.CHECKLIST_ITEM_TEXT_MAX_LENGTH
import com.nothomealone.notes.data.CHECKLIST_MAX_INDENT
import com.nothomealone.notes.data.CHECKLIST_MAX_ITEMS

/** A key in an item's text the checklist acts on: a hardware keyboard's, or the soft keyboard's action key as Enter. */
internal enum class ChecklistKey { Enter, Backspace, Tab, ShiftTab, AltUp, AltDown }

/** What a [ChecklistKey] does to an item, the same in a saved checklist and a draft (the web's use-checklist-keys). */
internal sealed interface ChecklistKeyAction {
    /** A new item under this one, at its indent. */
    data class AddBelow(
        val indent: Int,
    ) : ChecklistKeyAction

    /** Backspace in the emptied item: it goes, and the item above takes the focus. */
    data object DeleteEmpty : ChecklistKeyAction

    data object Indent : ChecklistKeyAction

    data object Outdent : ChecklistKeyAction

    data object MoveUp : ChecklistKeyAction

    data object MoveDown : ChecklistKeyAction
}

/**
 * What [key] does in an item showing [text] at [indent], or null when the key is the text's own: Backspace
 * with text left, Tab at the indent's edge, a move past the list's end, Enter while the list is full, or
 * Backspace in the only item a draft keeps ([canDelete] false).
 */
internal fun checklistKeyAction(
    key: ChecklistKey,
    text: CharSequence,
    indent: Int,
    canAdd: Boolean,
    canMoveUp: Boolean,
    canMoveDown: Boolean,
    canDelete: Boolean = true,
): ChecklistKeyAction? =
    when (key) {
        ChecklistKey.Enter -> if (canAdd) ChecklistKeyAction.AddBelow(indent) else null
        ChecklistKey.Backspace -> if (text.isEmpty() && canDelete) ChecklistKeyAction.DeleteEmpty else null
        ChecklistKey.Tab -> if (canIndent(indent)) ChecklistKeyAction.Indent else null
        ChecklistKey.ShiftTab -> if (canOutdent(indent)) ChecklistKeyAction.Outdent else null
        ChecklistKey.AltUp -> if (canMoveUp) ChecklistKeyAction.MoveUp else null
        ChecklistKey.AltDown -> if (canMoveDown) ChecklistKeyAction.MoveDown else null
    }

/** An item may go one level in, to [CHECKLIST_MAX_INDENT]. */
internal fun canIndent(indent: Int): Boolean = indent < CHECKLIST_MAX_INDENT

internal fun canOutdent(indent: Int): Boolean = indent > 0

/** Whether a checklist of [count] items takes another ([CHECKLIST_MAX_ITEMS]). */
internal fun canAddTo(count: Int): Boolean = count < CHECKLIST_MAX_ITEMS

/** Where a move puts an item: after the item [afterKey] names, or first when null, as the API's afterItemId. */
internal data class MovePlace<K>(
    val afterKey: K?,
)

/** Move up for the item at [index] of [keys]: after the item two above it, or first; null for the first item. */
internal fun <K> moveUpPlace(
    keys: List<K>,
    index: Int,
): MovePlace<K>? = if (index in 1 until keys.size) MovePlace(keys.getOrNull(index - 2)) else null

/** Move down for the item at [index] of [keys]: after the item below it; null for the last item. */
internal fun <K> moveDownPlace(
    keys: List<K>,
    index: Int,
): MovePlace<K>? = if (index in 0 until keys.size - 1) MovePlace(keys[index + 1]) else null

/** [items] with the one at [index] moved to [place], keyed by [keyOf]; an unknown key puts it last. */
internal fun <T, K> moveTo(
    items: List<T>,
    index: Int,
    place: MovePlace<K>,
    keyOf: (T) -> K,
): List<T> {
    val moving = items[index]
    val rest = items.filterIndexed { at, _ -> at != index }
    val at =
        when (val after = place.afterKey) {
            null -> 0
            else -> rest.indexOfFirst { keyOf(it) == after }.let { if (it < 0) rest.size else it + 1 }
        }
    return rest.toMutableList().apply { add(at, moving) }
}

/** The item that takes the focus once the one at [index] of [keys] is deleted: the one above, else the one below. */
internal fun <K> focusAfterDelete(
    keys: List<K>,
    index: Int,
): K? = keys.getOrNull(index - 1) ?: keys.getOrNull(index + 1)

/** What leaving an item's text does with what was typed (docs/notes/spec.md: 1 to 200 characters once trimmed). */
internal sealed interface TextEdit {
    /** The same text, or none: an item always has some text, so emptied it goes back to its own, as on the web. */
    data object Unchanged : TextEdit

    data class Change(
        val text: String,
    ) : TextEdit
}

/** The edit [typed] makes to an item whose text was [saved]: trimmed, at most [CHECKLIST_ITEM_TEXT_MAX_LENGTH] characters. */
internal fun textEdit(
    saved: String,
    typed: CharSequence,
): TextEdit {
    val text = typed.trim().take(CHECKLIST_ITEM_TEXT_MAX_LENGTH).toString()
    return when {
        text.isEmpty() || text == saved -> TextEdit.Unchanged
        else -> TextEdit.Change(text)
    }
}

/** A new item's text as it is sent: trimmed, at most [CHECKLIST_ITEM_TEXT_MAX_LENGTH] characters; null when empty. */
internal fun newItemText(typed: CharSequence): String? =
    typed
        .trim()
        .take(CHECKLIST_ITEM_TEXT_MAX_LENGTH)
        .toString()
        .ifEmpty { null }
