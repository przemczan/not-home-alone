package com.nothomealone.notes.ui.editor

import androidx.compose.ui.text.TextRange
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** Types [text] at the cursor, as the keyboard does. */
private fun NoteEditorState.type(text: String) {
    val value = value
    val start = value.selection.min
    val newText = value.text.substring(0, start) + text + value.text.substring(value.selection.max)
    onValueChange(value.copy(text = newText, selection = TextRange(start + text.length)))
}

/** Backspace at the cursor. */
private fun NoteEditorState.backspace() {
    val value = value
    val cursor = value.selection.start
    onValueChange(value.copy(text = value.text.removeRange(cursor - 1, cursor), selection = TextRange(cursor - 1)))
}

private fun NoteEditorState.select(
    start: Int,
    end: Int = start,
) = select(TextRange(start, end))

private fun NoteEditorState.textOf(): String = document.text

class NoteEditorStateTest {
    @Test
    fun keepsTheMarkdownGivenUntilTheMemberEdits() {
        val markdown = "Buy  **milk**\n\n\n* bread"
        val state = NoteEditorState(markdown)
        state.select(3)
        assertEquals(markdown, state.markdown)
        state.type("!")
        assertEquals("Buy!  **milk**\n\n- bread", state.markdown)
        state.setMarkdown("Other")
        assertEquals("Other", state.markdown)
        assertFalse(state.canUndo)
    }

    @Test
    fun showsTheTextWithoutMarkdown() {
        val state = NoteEditorState("## Plan\n\nBuy **milk**\n\n- one\n- two\n\n> soon")
        assertEquals("Plan\nBuy milk\none\ntwo\nsoon", state.textOf())
    }

    @Test
    fun boldOnAndOffASelection() {
        val state = NoteEditorState("Buy milk today")
        state.select(4, 8)
        assertFalse(state.isBold)
        state.toggleBold()
        assertTrue(state.isBold)
        assertEquals("Buy **milk** today", state.markdown)
        state.toggleBold()
        assertFalse(state.isBold)
        assertEquals("Buy milk today", state.markdown)
        state.select(4, 8)
        state.toggleItalic()
        assertEquals("Buy *milk* today", state.markdown)
    }

    @Test
    fun typingGoesOnInTheFormatAtTheCursor() {
        val state = NoteEditorState("Buy **milk**")
        state.select(8)
        assertTrue(state.isBold)
        state.type("s")
        assertEquals("Buy **milks**", state.markdown)
        state.toggleBold()
        assertFalse(state.isBold)
        state.type(" now")
        assertEquals("Buy **milks** now", state.markdown)
        state.select(0)
        state.toggleItalic()
        state.type("Go")
        assertEquals("*Go*Buy **milks** now", state.markdown)
    }

    @Test
    fun headingToggle() {
        val state = NoteEditorState("Plan\n\nText")
        state.select(1)
        state.toggleHeading()
        assertTrue(state.isHeading)
        assertEquals("## Plan\n\nText", state.markdown)
        state.toggleHeading()
        assertFalse(state.isHeading)
        assertEquals("Plan\n\nText", state.markdown)
        // An H3 from the web isn't the toolbar's heading; Heading makes it H2.
        state.setMarkdown("### Small")
        state.select(1)
        assertFalse(state.isHeading)
        state.toggleHeading()
        assertEquals("## Small", state.markdown)
    }

    @Test
    fun listToggles() {
        val state = NoteEditorState("one\n\ntwo\n\nthree")
        state.select(0, 7)
        state.toggleBulletedList()
        assertTrue(state.isBulletedList)
        assertEquals("- one\n- two\n\nthree", state.markdown)
        state.toggleNumberedList()
        assertTrue(state.isNumberedList)
        assertFalse(state.isBulletedList)
        assertEquals("1. one\n2. two\n\nthree", state.markdown)
        state.toggleNumberedList()
        assertEquals("one\n\ntwo\n\nthree", state.markdown)
    }

    @Test
    fun quoteToggle() {
        val state = NoteEditorState("Back by six\n\nplease")
        state.select(0, state.textOf().length)
        state.toggleQuote()
        assertTrue(state.isQuote)
        assertEquals("> Back by six\n>\n> please", state.markdown)
        state.toggleQuote()
        assertEquals("Back by six\n\nplease", state.markdown)
    }

    @Test
    fun enterInAListMakesAnItemAndOnAnEmptyItemLeavesIt() {
        val state = NoteEditorState("- milk")
        state.select(4)
        state.type("\n")
        state.type("bread")
        assertEquals("- milk\n- bread", state.markdown)
        state.type("\n")
        state.type("\n")
        state.type("Done")
        assertEquals("- milk\n- bread\n\nDone", state.markdown)
    }

    @Test
    fun enterAtAHeadingsEndGoesOnAsAParagraph() {
        val state = NoteEditorState("## Food")
        state.select(4)
        state.type("\nPizza")
        assertEquals("## Food\n\nPizza", state.markdown)
    }

    @Test
    fun backspaceAtABlocksStartTakesItsFormatOff() {
        val state = NoteEditorState("Food\n\n- pizza")
        state.select(5)
        state.backspace()
        assertEquals("Food\n\npizza", state.markdown)
        state.backspace()
        assertEquals("Foodpizza", state.markdown)
    }

    @Test
    fun linkSetAndRemove() {
        val state = NoteEditorState("See the plan")
        state.select(4, 12)
        assertFalse(state.setLink("javascript:alert(1)"))
        assertTrue(state.setLink("example.invalid/plan"))
        assertEquals("See [the plan](https://example.invalid/plan)", state.markdown)
        state.select(6)
        assertEquals("https://example.invalid/plan", state.link)
        state.setLink("/home")
        assertEquals("See [the plan](/home)", state.markdown)
        state.removeLink()
        assertNull(state.link)
        assertEquals("See the plan", state.markdown)
        state.select(0)
        state.setLink("mailto:gran@example.invalid")
        assertEquals("[mailto:gran@example.invalid](mailto:gran@example.invalid)See the plan", state.markdown)
    }

    @Test
    fun linkWithItsOwnText() {
        val state = NoteEditorState("See here")
        state.select(4, 8)
        assertEquals("here", state.linkText)
        state.setLink("example.invalid", "the plan")
        assertEquals("See [the plan](https://example.invalid)", state.markdown)
        state.select(6)
        state.setLink("example.invalid/new", "our plan")
        assertEquals("See [our plan](https://example.invalid/new)", state.markdown)
    }

    @Test
    fun undoAndRedo() {
        val state = NoteEditorState("Buy milk")
        state.select(8)
        state.type(" a")
        state.type("n")
        state.type("d")
        state.type(" eggs")
        assertEquals("Buy milk and eggs", state.markdown)
        state.undo()
        assertEquals("Buy milk and", state.markdown)
        state.select(0, 3)
        state.toggleBold()
        assertEquals("**Buy** milk and", state.markdown)
        state.undo()
        assertEquals("Buy milk and", state.markdown)
        state.undo()
        // Back to the Markdown as it was given.
        assertEquals("Buy milk", state.markdown)
        assertFalse(state.canUndo)
        state.redo()
        assertEquals("Buy milk and", state.markdown)
        assertTrue(state.canRedo)
        state.redo()
        assertEquals("**Buy** milk and", state.markdown)
        assertFalse(state.canRedo)
    }

    @Test
    fun keepsUnknownMarkdownWhenEditingAround() {
        val state = NoteEditorState("Intro\n\n```js\nconst a = 1;\n```\n\n~~old~~ and `code`")
        assertEquals("Intro\n```js\nconst a = 1;\n```\n~~old~~ and `code`", state.textOf())
        state.select(5)
        state.type("!")
        assertEquals("Intro!\n\n```js\nconst a = 1;\n```\n\n~~old~~ and `code`", state.markdown)
    }

    @Test
    fun enterOnAnEmptyLineAfterUnknownMarkdownGoesOnAsText() {
        val state = NoteEditorState("| a |\n|---|\n| 1 |")
        state.select(state.textOf().length)
        state.type("\n")
        state.type("\n")
        state.type("*x*")
        assertEquals("| a |\n|---|\n| 1 |\n\n\\*x\\*", state.markdown)
    }

    @Test
    fun tellsEachEditButNotSetMarkdown() {
        val state = NoteEditorState("a")
        val told = mutableListOf<String>()
        state.onEdit = { told += it }
        state.select(1)
        state.type("b")
        state.setMarkdown("c")
        state.select(0, 1)
        state.toggleBold()
        assertEquals(listOf("ab", "**c**"), told)
    }
}
