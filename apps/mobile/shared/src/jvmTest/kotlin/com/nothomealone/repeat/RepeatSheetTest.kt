package com.nothomealone.repeat

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.platform.JvmDateTimePickers
import com.nothomealone.ui.components.BottomSheetValue
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.DayOfWeek.MONDAY
import kotlinx.datetime.DayOfWeek.THURSDAY
import kotlinx.datetime.LocalDate
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals

@OptIn(ExperimentalTestApi::class)
class RepeatSheetTest {
    // 17 December 2026 is a Thursday.
    private val dueDate = LocalDate(2026, 12, 17)
    private val answers = mutableListOf<Repeat?>()

    @AfterTest
    fun forgetThePickedDate() {
        JvmDateTimePickers.nextDate = null
    }

    /** The sheet open on [repeat], tall enough that nothing scrolls. */
    private fun test(
        repeat: Repeat?,
        block: ComposeUiTest.() -> Unit,
    ) = runDesktopComposeUiTest(width = 360, height = 1400) {
        setContent {
            NhaTheme {
                Box(modifier = Modifier.fillMaxSize()) {
                    RepeatSheet(
                        state = rememberBottomSheetState(BottomSheetValue.Expanded),
                        repeat = repeat,
                        firstDate = dueDate,
                        onRepeatChange = { answers += it },
                    )
                }
            }
        }
        waitForIdle()
        block()
    }

    private fun button(text: String): SemanticsMatcher = hasText(text) and hasRole(Role.Button)

    private fun chip(text: String): SemanticsMatcher = hasText(text) and hasRole(Role.Checkbox)

    private fun option(text: String): SemanticsMatcher = hasText(text) and hasRole(Role.RadioButton)

    @Test
    fun aWeeklyRuleOnChosenWeekdaysUntilADate() =
        test(repeat = null) {
            // A new rule starts on weeks, on the due date's weekday.
            onNode(option("Weeks")).assertIsSelected()
            onNode(chip("Thu")).assertIsOn()
            onNode(chip("Mon")).performClick()
            JvmDateTimePickers.nextDate = LocalDate(2027, 1, 31)
            onNode(option("On a date")).performClick()
            waitForIdle()

            onNode(hasContentDescription("Last day") and hasText("Sun 31 Jan 2027")).assertIsDisplayed()
            onNode(hasText("Every week on Mon, Thu until 31 Jan 2027")).assertIsDisplayed()
            onNode(button("Done")).performClick()
            waitForIdle()

            assertEquals(listOf<Repeat?>(Repeat.Weekly(1, setOf(MONDAY, THURSDAY), RepeatEnd.On(LocalDate(2027, 1, 31)))), answers)
        }

    @Test
    fun moreAndAnEndAfterANumberOfTimes() =
        test(repeat = null) {
            onNode(option("Days")).performClick()
            onNode(hasContentDescription("More") and hasRole(Role.Button)).performClick()
            onNode(hasContentDescription("More") and hasRole(Role.Button)).performClick()
            onNode(option("After a number of times")).performClick()
            waitForIdle()

            onNode(hasText("Every 3 days, 10 times")).assertIsDisplayed()
            onNode(button("Done")).performClick()
            waitForIdle()

            assertEquals(listOf<Repeat?>(Repeat.Daily(3, RepeatEnd.After(10))), answers)
        }

    @Test
    fun aMonthlyRuleStartsOnTheDueDatesDay() =
        test(repeat = null) {
            onNode(option("Months")).performClick()
            waitForIdle()

            onNode(hasText("Every month on day 17")).assertIsDisplayed()
        }

    @Test
    fun doesntRepeatClearsTheRule() =
        test(repeat = Repeat.Yearly(1, RepeatEnd.Never)) {
            onNode(option("Years")).assertIsSelected()
            onNode(button("Doesn't repeat")).performClick()
            waitForIdle()

            assertEquals(listOf<Repeat?>(null), answers)
        }

    @Test
    fun doneWithTheRuleUnchangedAnswersNothing() =
        test(repeat = Repeat.Yearly(1, RepeatEnd.Never)) {
            onNode(button("Done")).performClick()
            waitForIdle()

            assertEquals(emptyList(), answers)
        }
}
