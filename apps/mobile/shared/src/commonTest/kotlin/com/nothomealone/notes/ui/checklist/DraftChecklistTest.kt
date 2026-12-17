package com.nothomealone.notes.ui.checklist

import com.nothomealone.notes.data.NewChecklistItem
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DraftChecklistTest {
    /** A draft of [texts], each "  " for an indented one, in order; answers it and its keys. */
    private fun draftOf(vararg texts: String): Pair<DraftChecklist, List<String>> {
        val draft = DraftChecklist()
        var after: String? = null
        val keys =
            texts.map { text ->
                val key = draft.add(afterKey = after, indent = if (text.startsWith("  ")) 1 else 0)!!
                draft.changeText(key, text.removePrefix("  "))
                after = key
                key
            }
        return draft to keys
    }

    @Test
    fun itemsToCreateDropEmptyOnesAndTrimInOrderWithTheirIndent() {
        val (draft, _) = draftOf("Board games ", "  Dobble", "   ", "  ", " Sledge for Ola")

        assertEquals(
            listOf(NewChecklistItem("Board games", 0), NewChecklistItem("Dobble", 1), NewChecklistItem("Sledge for Ola", 0)),
            draft.itemsToCreate(),
        )
    }

    @Test
    fun hasContentOnceAnItemHasText() {
        val (draft, keys) = draftOf("")

        assertFalse(draft.hasContent)
        draft.changeText(keys[0], "Uno")
        assertTrue(draft.hasContent)
    }

    @Test
    fun addsBelowAnItemAndEditsIt() {
        val (draft, keys) = draftOf("Board games", "Snow chains")

        val added = draft.add(afterKey = keys[0], indent = 1)

        assertEquals(listOf(keys[0], added, keys[1]), draft.items.map { it.key })
        assertEquals(1, draft.items[1].indent)
        assertEquals(added, draft.editingKey)
    }

    @Test
    fun indentsOneLevelAtMost() {
        val (draft, keys) = draftOf("Dobble")

        draft.indent(keys[0])
        draft.indent(keys[0])
        assertEquals(1, draft.items[0].indent)
        draft.outdent(keys[0])
        draft.outdent(keys[0])
        assertEquals(0, draft.items[0].indent)
    }

    @Test
    fun movesUpAndDownWithinTheList() {
        val (draft, keys) = draftOf("a", "b", "c")

        draft.moveUp(keys[0])
        draft.moveDown(keys[2])
        assertEquals(keys, draft.items.map { it.key })

        draft.moveDown(keys[0])
        assertEquals(listOf(keys[1], keys[0], keys[2]), draft.items.map { it.key })
        draft.moveUp(keys[2])
        assertEquals(listOf(keys[1], keys[2], keys[0]), draft.items.map { it.key })
    }

    @Test
    fun deletesAndEditsTheItemAboveButKeepsTheOnlyOne() {
        val (draft, keys) = draftOf("a", "b")
        draft.edit(keys[1])

        draft.delete(keys[1])
        assertEquals(listOf(keys[0]), draft.items.map { it.key })
        assertEquals(keys[0], draft.editingKey)

        draft.delete(keys[0])
        assertEquals(listOf(keys[0]), draft.items.map { it.key })
    }

    @Test
    fun takesTwoHundredItemsAtMost() {
        val draft = DraftChecklist()
        repeat(200) { draft.add() }

        assertFalse(draft.canAdd)
        assertNull(draft.add())
        assertEquals(200, draft.items.size)
    }

    @Test
    fun startsWithOneEmptyItemEdited() {
        val draft = DraftChecklist()

        draft.start()
        draft.start()

        assertEquals(1, draft.items.size)
        assertEquals(draft.items[0].key, draft.editingKey)
    }
}
