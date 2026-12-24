package com.nothomealone.notes.ui.checklist

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class ChecklistRulesTest {
    @Test
    fun anItemIsIndentedOneLevelAtMost() {
        assertEquals(listOf(true, false), listOf(canIndent(0), canIndent(1)))
        assertEquals(listOf(false, true), listOf(canOutdent(0), canOutdent(1)))
    }

    @Test
    fun aListTakesTwoHundredItems() {
        assertEquals(listOf(true, false), listOf(canAddTo(199), canAddTo(200)))
    }

    @Test
    fun moveUpGoesAfterTheItemTwoAboveOrFirst() {
        val ids = listOf("a", "b", "c", "d")

        assertNull(moveUpPlace(ids, 0))
        assertEquals(MovePlace<String>(null), moveUpPlace(ids, 1))
        assertEquals(MovePlace("a"), moveUpPlace(ids, 2))
        assertEquals(MovePlace("b"), moveUpPlace(ids, 3))
    }

    @Test
    fun moveDownGoesAfterTheItemBelow() {
        val ids = listOf("a", "b", "c")

        assertEquals(MovePlace("b"), moveDownPlace(ids, 0))
        assertEquals(MovePlace("c"), moveDownPlace(ids, 1))
        assertNull(moveDownPlace(ids, 2))
    }

    @Test
    fun aMovePutsTheItemWhereTheServerWould() {
        val ids = listOf("a", "b", "c", "d")

        assertEquals(listOf("a", "c", "b", "d"), moveTo(ids, 2, moveUpPlace(ids, 2)!!) { it })
        assertEquals(listOf("b", "a", "c", "d"), moveTo(ids, 1, moveUpPlace(ids, 1)!!) { it })
        assertEquals(listOf("b", "a", "c", "d"), moveTo(ids, 0, moveDownPlace(ids, 0)!!) { it })
        assertEquals(listOf("a", "b", "d", "c"), moveTo(ids, 2, moveDownPlace(ids, 2)!!) { it })
    }

    @Test
    fun leavingAnItemTrimsItsTextAndKeepsItOnceEmptied() {
        assertEquals(TextEdit.Unchanged, textEdit("Uno", "  Uno "))
        assertEquals(TextEdit.Change("Dobble"), textEdit("Uno", " Dobble"))
        assertEquals(TextEdit.Unchanged, textEdit("Uno", "   "))
        assertEquals(200, (textEdit("Uno", "x".repeat(250)) as TextEdit.Change).text.length)
    }

    @Test
    fun aNewItemNeedsSomeText() {
        assertNull(newItemText("  "))
        assertEquals("Sledge for Ola", newItemText(" Sledge for Ola "))
    }
}
