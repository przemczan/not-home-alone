package com.nothomealone.notes.ui.editor

import androidx.compose.foundation.layout.Column
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInputSelection
import androidx.compose.ui.test.v2.runComposeUiTest
import androidx.compose.ui.text.TextRange
import com.nothomealone.ui.components.DockAction
import com.nothomealone.ui.components.DockToolRow
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test
import kotlin.test.assertEquals

/** The note editor and its tools together, as the note screen has them in its dock (design 8.3). */
@OptIn(ExperimentalTestApi::class)
class NoteEditorTest {
    private val changes = mutableListOf<String>()

    private fun showEditor(
        test: androidx.compose.ui.test.ComposeUiTest,
        markdown: String,
    ) = test.run {
        setContent {
            NhaTheme {
                val state = rememberNoteEditorState(markdown)
                Column {
                    NoteEditor(state, onChange = { changes += it })
                    DockToolRow(
                        tools = formatTools(state, onLink = {}, onChecklist = null),
                        toolsLabel = "Format",
                        main = DockAction("Done") {},
                    )
                }
            }
        }
        waitForIdle()
    }

    private fun button(label: String) = hasContentDescription(label) and hasClickAction()

    @Test
    fun theToolbarFollowsTheSelection() =
        runComposeUiTest {
            showEditor(this, "Buy **milk** today")
            val editor = onNodeWithTag("note-editor")
            val bold = onNode(button("Bold"))
            editor.performTextInputSelection(TextRange(4, 8))
            waitForIdle()
            bold.assertIsSelected()
            onNode(button("Italic")).assertIsNotSelected()
            editor.performTextInputSelection(TextRange(0, 3))
            waitForIdle()
            bold.assertIsNotSelected()
            onNode(button("Undo")).assertIsNotEnabled()
        }

    @Test
    fun aToolbarButtonFormatsTheSelectionAndSaysSo() =
        runComposeUiTest {
            showEditor(this, "Buy **milk** today")
            onNodeWithTag("note-editor").performTextInputSelection(TextRange(9, 14))
            waitForIdle()
            onNode(button("Bold")).performClick()
            waitForIdle()
            onNode(button("Bold")).assertIsSelected()
            assertEquals(listOf("Buy **milk** **today**"), changes)
            onNode(button("Undo")).assertIsEnabled().performClick()
            waitForIdle()
            assertEquals("Buy **milk** today", changes.last())
        }

    @Test
    fun markdownViewShowsTheTextFormatted() =
        runComposeUiTest {
            setContent { NhaTheme { MarkdownView("## Plan\n\nBuy **milk** and [bread](https://example.invalid)\n\n- one\n- two") } }
            waitForIdle()
            onNode(hasText("Plan", substring = true)).assertExists()
            onNode(hasText("Buy milk and bread", substring = true)).assertExists()
        }
}
