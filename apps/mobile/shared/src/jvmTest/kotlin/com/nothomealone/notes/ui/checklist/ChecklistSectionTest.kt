package com.nothomealone.notes.ui.checklist

import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.pressKey
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.notes.FakeNotesRepository
import com.nothomealone.notes.NotesHost
import com.nothomealone.notes.data.ChecklistItem
import com.nothomealone.waitFor
import kotlin.test.Test
import kotlin.test.assertEquals

/** A note's checklist (design 8.4) and a new note's draft, on the fake repository. */
@OptIn(ExperimentalTestApi::class)
class ChecklistSectionTest {
    private val repository =
        FakeNotesRepository(
            checklist =
                listOf(
                    ChecklistItem("i1", "n1", "Ski passes, printed", indent = 0, tickedBy = "m1"),
                    ChecklistItem("i2", "n1", "Board games", indent = 0, tickedBy = null),
                    ChecklistItem("i3", "n1", "Dobble", indent = 1, tickedBy = null),
                ),
        )

    private fun ComposeUiTest.showChecklist(canEdit: Boolean = true) {
        setContent {
            NotesHost(repository) { host ->
                val scope = rememberCoroutineScope()
                val checklist = remember { SavedChecklist("n1", repository, scope) }
                ChecklistSection(checklist = checklist, canEdit = canEdit, guard = host.guard)
            }
        }
        waitFor(hasTestTag("checklist-item-i1"))
        waitForIdle()
    }

    private fun ComposeUiTest.waitForCalls(vararg calls: String) {
        waitUntil(timeoutMillis = 5_000) { repository.calls == calls.toList() }
    }

    private fun ComposeUiTest.openSheet(itemId: String) {
        onNode(hasTestTag("checklist-item-$itemId")).performTouchInput { longClick() }
        waitFor(hasTestTag("checklist-action-delete"))
        waitForIdle()
    }

    @Test
    fun tappingAnywhereOnTheRowTicksTheItem() =
        runComposeUiTest {
            showChecklist()

            // Past the text, then on the box.
            onNode(hasTestTag("checklist-item-i2")).performTouchInput { click(centerRight - Offset(40f, 0f)) }
            waitForCalls("tickChecklistItem i2 true")
            onNode(hasTestTag("checklist-item-i1")).performTouchInput { click(centerLeft + Offset(30f, 0f)) }
            waitForCalls("tickChecklistItem i2 true", "tickChecklistItem i1 false")
        }

    @Test
    fun theItemsSheetMovesAnItemDown() =
        runComposeUiTest {
            showChecklist()

            openSheet("i1")
            onNode(hasTestTag("checklist-action-move-up")).assertDoesNotExist()
            onNode(hasTestTag("checklist-action-outdent")).assertDoesNotExist()
            onNode(hasTestTag("checklist-action-move-down")).performClick()

            waitForCalls("moveChecklistItem i1 i2")
        }

    @Test
    fun theItemsSheetIndentsAnItem() =
        runComposeUiTest {
            showChecklist()

            openSheet("i2")
            onNode(hasTestTag("checklist-action-indent")).performClick()

            waitForCalls("changeChecklistItem i2 null 1")
        }

    @Test
    fun anIndentedItemOffersOutdentAndNotMoveDownAsTheLast() =
        runComposeUiTest {
            showChecklist()

            openSheet("i3")

            onNode(hasTestTag("checklist-action-outdent")).assertExists()
            onNode(hasTestTag("checklist-action-indent")).assertDoesNotExist()
            onNode(hasTestTag("checklist-action-move-down")).assertDoesNotExist()
            onNode(hasTestTag("checklist-action-move-up")).assertExists()
        }

    @Test
    fun tappingTheTextEditsItAndEnterSavesItAndAddsBelow() =
        runComposeUiTest {
            showChecklist()

            onNode(hasTestTag("checklist-item-i2-text")).performClick()
            waitFor(hasTestTag("checklist-item-i2-input"))
            onNode(hasTestTag("checklist-item-i2-input")).performTextReplacement("Board games for the car ")
            onNode(hasTestTag("checklist-item-i2-input")).performImeAction()
            waitForCalls("changeChecklistItem i2 Board games for the car null")

            waitFor(hasTestTag("checklist-new-item"))
            onNode(hasTestTag("checklist-new-item")).performTextReplacement("Uno")
            onNode(hasTestTag("checklist-new-item")).performImeAction()
            waitForCalls("changeChecklistItem i2 Board games for the car null", "addChecklistItem n1 Uno 0 i2")
        }

    @Test
    fun tappingAnotherItemsTextSavesTheOneBeingEdited() =
        runComposeUiTest {
            showChecklist()

            onNode(hasTestTag("checklist-item-i2-text")).performClick()
            waitFor(hasTestTag("checklist-item-i2-input"))
            onNode(hasTestTag("checklist-item-i2-input")).performTextReplacement("Card games")
            onNode(hasTestTag("checklist-item-i3-text")).performClick()

            waitForCalls("changeChecklistItem i2 Card games null")
            waitFor(hasTestTag("checklist-item-i3-input"))
        }

    @Test
    fun backspaceInAnEmptiedItemDeletesItAndEditsTheOneAbove() =
        runComposeUiTest {
            showChecklist()

            onNode(hasTestTag("checklist-item-i3-text")).performClick()
            waitFor(hasTestTag("checklist-item-i3-input"))
            onNode(hasTestTag("checklist-item-i3-input")).performTextReplacement("")
            onNode(hasTestTag("checklist-item-i3-input")).performKeyInput { pressKey(Key.Backspace) }

            waitForCalls("deleteChecklistItem i3")
            waitFor(hasTestTag("checklist-item-i2-input"))
        }

    @Test
    fun addAnItemAddsLast() =
        runComposeUiTest {
            showChecklist()

            onNode(hasTestTag("checklist-add")).performTextReplacement("Sledge for Ola")
            onNode(hasTestTag("checklist-add")).performImeAction()

            waitForCalls("addChecklistItem n1 Sledge for Ola 0 null")
        }

    @Test
    fun viewOnlyShowsTheItemsReadOnly() =
        runComposeUiTest {
            showChecklist(canEdit = false)

            onNode(hasTestTag("checklist-add")).assertDoesNotExist()
            onNode(hasTestTag("checklist-item-i2")).performTouchInput { click() }
            onNode(hasTestTag("checklist-item-i2")).performTouchInput { longClick() }
            waitForIdle()

            onNode(hasTestTag("checklist-item-i2-input")).assertDoesNotExist()
            onNode(hasTestTag("checklist-action-delete")).assertDoesNotExist()
            assertEquals(emptyList(), repository.calls)
        }

    @Test
    fun aDraftStartsWithOneItemAndEnterAddsTheNext() =
        runComposeUiTest {
            val draft = DraftChecklist()
            setContent { NotesHost(repository) { DraftChecklistSection(draft = draft, focusFirstItem = true) } }
            waitUntil(timeoutMillis = 5_000) { draft.items.size == 1 }
            val first = draft.items[0].key
            waitFor(hasTestTag("checklist-item-$first-input"))

            onNode(hasTestTag("checklist-item-$first-input")).performTextReplacement("Board games")
            onNode(hasTestTag("checklist-item-$first-input")).performImeAction()
            waitUntil(timeoutMillis = 5_000) { draft.items.size == 2 }

            assertEquals(listOf("Board games", ""), draft.items.map { it.text })
            assertEquals(draft.items[1].key, draft.editingKey)
        }
}
