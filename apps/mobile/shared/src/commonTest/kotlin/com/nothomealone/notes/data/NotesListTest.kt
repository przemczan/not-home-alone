package com.nothomealone.notes.data

import com.nothomealone.notes.NotesStates
import kotlin.test.Test
import kotlin.test.assertEquals

class NotesListTest {
    @Test
    fun aPreviewDropsTheMarkdownMarks() {
        val cases =
            mapOf(
                "# Shopping" to "Shopping",
                "### Thursday" to "Thursday",
                "**bold** and *italic*" to "bold and italic",
                "__bold__ and _italic_ but snake_case stays" to "bold and italic but snake_case stays",
                "~~struck~~ out" to "struck out",
                "See [the video](https://example.com/v?id=1)" to "See the video",
                "![a photo](https://example.com/p.jpg)" to "a photo",
                "- milk" to "milk",
                "* eggs" to "eggs",
                "+ bread" to "bread",
                "1. first" to "first",
                "2) second" to "second",
                "- [ ] to do" to "to do",
                "- [x] done" to "done",
                "- [X] done too" to "done too",
                "Run `pnpm install` first" to "Run pnpm install first",
                "> a quote" to "a quote",
            )

        cases.forEach { (markdown, plain) -> assertEquals(plain, plainPreview(markdown), markdown) }
    }

    @Test
    fun aPreviewJoinsItsLinesLeavingTheBlankOnesOut() {
        val markdown = "# Shopping\n\n- [ ] **Milk**\n- [x] Bread\n\n1. See [the list](https://example.com)\n> `code` and _more_\n"

        assertEquals("Shopping Milk Bread See the list code and more", plainPreview(markdown))
    }

    @Test
    fun thePinnedNotesComeFirstEachInTheServersOrder() {
        val notes =
            listOf(
                NotesStates.summary("a", "A"),
                NotesStates.summary("b", "B", pinned = true),
                NotesStates.summary("c", "C"),
                NotesStates.summary("d", "D", pinned = true),
            )

        val sections = noteSectionsOf(notes)

        assertEquals(listOf("b", "d"), sections.pinned.map { it.id })
        assertEquals(listOf("a", "c"), sections.other.map { it.id })
    }

    @Test
    fun searchFindsTheTitleOrThePlainPreviewWhateverTheCase() {
        val notes = NotesStates.notes

        assertEquals(listOf("n1"), searchNotes(notes, "WI-FI").map { it.id })
        // In the preview, its marks dropped: "*maths*" is "maths", "[the video](…)" is "the video".
        assertEquals(listOf("n3"), searchNotes(notes, "the maths").map { it.id })
        assertEquals(listOf("n4"), searchNotes(notes, "the video").map { it.id })
        assertEquals(listOf("n5"), searchNotes(notes, "  plumber ").map { it.id })
        assertEquals(emptyList(), searchNotes(notes, "example.com").map { it.id })
        assertEquals(notes, searchNotes(notes, "   "))
    }
}
