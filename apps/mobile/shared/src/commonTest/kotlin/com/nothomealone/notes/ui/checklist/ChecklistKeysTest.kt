package com.nothomealone.notes.ui.checklist

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

class ChecklistKeysTest {
    private fun action(
        key: ChecklistKey,
        text: String = "Snow chains",
        indent: Int = 0,
        canAdd: Boolean = true,
        canMoveUp: Boolean = true,
        canMoveDown: Boolean = true,
        canDelete: Boolean = true,
    ) = checklistKeyAction(key, text, indent, canAdd, canMoveUp, canMoveDown, canDelete)

    @Test
    fun enterAddsAnItemBelowAtTheSameIndent() {
        assertEquals(ChecklistKeyAction.AddBelow(0), action(ChecklistKey.Enter, indent = 0))
        assertEquals(ChecklistKeyAction.AddBelow(1), action(ChecklistKey.Enter, indent = 1))
    }

    @Test
    fun enterAddsNothingOnceTheListIsFull() {
        assertNull(action(ChecklistKey.Enter, canAdd = false))
        assertEquals(true, canAddTo(199))
        assertEquals(false, canAddTo(200))
    }

    @Test
    fun backspaceDeletesOnlyAnEmptyItem() {
        assertEquals(ChecklistKeyAction.DeleteEmpty, action(ChecklistKey.Backspace, text = ""))
        assertNull(action(ChecklistKey.Backspace, text = "U"))
        // A draft keeps its only item.
        assertNull(action(ChecklistKey.Backspace, text = "", canDelete = false))
    }

    @Test
    fun anItemIsIndentedOneLevelAtMost() {
        assertEquals(ChecklistKeyAction.Indent, action(ChecklistKey.Tab, indent = 0))
        assertNull(action(ChecklistKey.Tab, indent = 1))
        assertEquals(true, canIndent(0))
        assertEquals(false, canIndent(1))
    }

    @Test
    fun outdentOnlyFromAnIndentedItem() {
        assertEquals(ChecklistKeyAction.Outdent, action(ChecklistKey.ShiftTab, indent = 1))
        assertNull(action(ChecklistKey.ShiftTab, indent = 0))
        assertEquals(false, canOutdent(0))
    }

    @Test
    fun altArrowsMoveWithinTheList() {
        assertEquals(ChecklistKeyAction.MoveUp, action(ChecklistKey.AltUp))
        assertEquals(ChecklistKeyAction.MoveDown, action(ChecklistKey.AltDown))
        assertNull(action(ChecklistKey.AltUp, canMoveUp = false))
        assertNull(action(ChecklistKey.AltDown, canMoveDown = false))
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
    fun theItemAboveTakesTheFocusAfterADelete() {
        val ids = listOf("a", "b", "c")

        assertEquals("a", focusAfterDelete(ids, 1))
        assertEquals("b", focusAfterDelete(ids, 0))
        assertNull(focusAfterDelete(listOf("a"), 0))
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
