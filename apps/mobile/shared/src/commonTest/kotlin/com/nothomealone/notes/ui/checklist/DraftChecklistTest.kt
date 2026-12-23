package com.nothomealone.notes.ui.checklist

import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import com.nothomealone.notes.data.NewChecklistItem
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse

class DraftChecklistTest {
    /** A draft of [texts] in order; answers it and its keys. */
    private fun draftOf(vararg texts: String): Pair<DraftChecklist, List<String>> {
        val draft = DraftChecklist()
        texts.forEach(draft::add)
        return draft to draft.items.map { it.key }
    }

    private val DraftChecklist.texts get() = items.map { it.text }

    @Test
    fun theNoteIsMadeWithTheItemsAndWhatIsStillTyped() {
        val (draft, keys) = draftOf("Board games ", "  ", "Dobble")
        draft.indent(keys[1])
        draft.typed.setTextAndPlaceCursorAtEnd(" Sledge for Ola")

        assertEquals(
            listOf(NewChecklistItem("Board games", 0), NewChecklistItem("Dobble", 1), NewChecklistItem("Sledge for Ola", 0)),
            draft.itemsToCreate(),
        )
    }

    @Test
    fun anItemEmptiedKeepsItsText() {
        val (draft, keys) = draftOf("Uno")

        draft.changeText(keys[0], "  ")
        assertEquals(listOf("Uno"), draft.texts)
        draft.changeText(keys[0], " Dobble ")
        assertEquals(listOf("Dobble"), draft.texts)
    }

    @Test
    fun indentsOneLevelAtMost() {
        val (draft, keys) = draftOf("Dobble")

        repeat(2) { draft.indent(keys[0]) }
        assertEquals(1, draft.items[0].indent)
        repeat(2) { draft.outdent(keys[0]) }
        assertEquals(0, draft.items[0].indent)
    }

    @Test
    fun movesUpAndDownWithinTheList() {
        val (draft, keys) = draftOf("a", "b", "c")

        draft.moveUp(keys[0])
        draft.moveDown(keys[2])
        assertEquals(listOf("a", "b", "c"), draft.texts)

        draft.moveDown(keys[0])
        draft.moveUp(keys[2])
        assertEquals(listOf("b", "c", "a"), draft.texts)
    }

    @Test
    fun aDeletedItemGoesBackWhereItWas() {
        val (draft, keys) = draftOf("a", "b", "c")

        val undo = draft.delete(keys[1])!!
        assertEquals(listOf("a", "c"), draft.texts)
        undo()
        assertEquals(listOf("a", "b", "c"), draft.texts)
    }

    @Test
    fun takesTwoHundredItemsAtMost() {
        val draft = DraftChecklist()
        repeat(201) { draft.add("Item $it") }

        assertFalse(draft.canAdd)
        assertEquals(200, draft.items.size)
    }
}
