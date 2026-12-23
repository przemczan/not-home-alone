package com.nothomealone.notes.ui.editor

import kotlin.test.Test
import kotlin.test.assertEquals

class ChangedTextTest {
    @Test
    fun marksTheSentencesAndLinesTheOtherDoesNotHave() {
        val mine = "Food\nSoup is in the fridge. Check the biscuits."
        val theirs = "Food\nSoup is in the fridge. There is pizza too."

        assertEquals(listOf("Check the biscuits."), changedRanges(mine, theirs).map(mine::substring))
        assertEquals(emptyList(), changedRanges(mine, mine))
    }

    @Test
    fun keepsTheLinesThatDiffer() {
        assertEquals("- Ola at 21:00", changedLines("## Bedtime\n\n- Ola at 21:00\n- Jan at 22:00", "## Bedtime\n\n- Jan at 22:00"))
        assertEquals("Soup", changedLines("Soup", "Soup\n\nBread"))
    }

    @Test
    fun marksWhatDiffersBetweenTheSameStartAndEnd() {
        assertEquals("b\n\nd", changedLines("a\nb\nc\nd\na", "a\nc\na"))
    }
}
