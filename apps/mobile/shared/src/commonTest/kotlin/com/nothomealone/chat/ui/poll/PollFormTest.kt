package com.nothomealone.chat.ui.poll

import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import com.nothomealone.chat.data.NewPoll
import com.nothomealone.chat.data.PollChoice
import com.nothomealone.chat.data.PollKind
import com.nothomealone.chat.data.PollLimits
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalDateTime
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** The new poll form's rules, the web's and the server's. */
class PollFormTest {
    private val form = PollForm()

    @Test
    fun whatIsLeftOnTheLineCountsAsAnOptionOnceSent() {
        form.question.setTextAndPlaceCursorAtEnd(" Dinner? ")
        form.addText("Pizza")
        form.newOption.setTextAndPlaceCursorAtEnd("Sushi ")

        assertEquals(
            NewPoll("Dinner?", PollKind.Text, several = false, listOf(PollChoice.Words("Pizza"), PollChoice.Words("Sushi"))),
            form.checked(),
        )
        assertEquals("", form.newOption.text.toString())
    }

    @Test
    fun aPollWithoutAQuestionOrTwoOptionsSaysSoUntilItIsMended() {
        form.addText("Pizza")

        assertNull(form.checked())
        assertTrue(form.needsQuestion)
        assertEquals(PollOptionsError.TooFew, form.optionsError)

        form.question.setTextAndPlaceCursorAtEnd("Dinner?")
        form.addText("Sushi")
        assertFalse(form.needsQuestion)
        assertNull(form.optionsError)
    }

    @Test
    fun anOptionAlreadyInThePollStaysOnTheLineWithAnErrorWhateverItsCase() {
        form.question.setTextAndPlaceCursorAtEnd("Dinner?")
        form.addText("Pizza")
        form.addText("Sushi")
        form.newOption.setTextAndPlaceCursorAtEnd("pizza")

        assertNull(form.checked())
        assertEquals(PollOptionsError.Twice, form.optionsError)
        assertEquals("pizza", form.newOption.text.toString())

        form.newOption.setTextAndPlaceCursorAtEnd("Pizza bianca")
        assertNull(form.optionsError)
        assertFalse(form.isTaken(PollChoice.Words("PIZZA"), except = 0))
    }

    @Test
    fun aPollIsFullAtTheLimitAndAnOptionSavedWithoutWordsGoes() {
        repeat(PollLimits.OPTIONS_MAX) { form.addText("Option $it") }
        assertTrue(form.full)

        form.setText(index = 0, text = " ")
        assertFalse(form.full)
        assertEquals(PollChoice.Words("Option 1"), form.options.first())
    }

    @Test
    fun eachKindKeepsItsOptionsInTimeOrderAndSetsSeveralUntilItIsTouched() {
        form.addText("Pizza")
        form.onKind(PollKind.DaysWithTimes)
        val later = PollChoice.DayAndTime(LocalDateTime(2026, 12, 27, 17, 0))
        val earlier = PollChoice.DayAndTime(LocalDateTime(2026, 12, 26, 18, 0))
        form.setDayAndTime(index = null, later)
        form.setDayAndTime(index = null, earlier)
        assertEquals(listOf<PollChoice>(earlier, later), form.options)
        assertTrue(form.several)

        form.onKind(PollKind.Days)
        form.setDays(setOf(LocalDate(2026, 12, 27), LocalDate(2026, 12, 26)))
        assertEquals(PollChoice.Day(LocalDate(2026, 12, 26)), form.options.first())

        form.onKind(PollKind.Text)
        assertEquals(listOf<PollChoice>(PollChoice.Words("Pizza")), form.options)
        assertFalse(form.several)
        form.onSeveral(true)
        assertTrue(form.several)
    }
}
