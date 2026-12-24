package com.nothomealone.ui.components

import androidx.compose.foundation.layout.Column
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.getBoundsInRoot
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToIndex
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.height
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlinx.datetime.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals

/** The panel that picks a date: it is as high whatever it shows, and its title goes to any year in bounds. */
@OptIn(ExperimentalTestApi::class)
class DateTimePanelTest {
    private var closed = 0

    private fun test(
        date: LocalDate,
        minDate: LocalDate? = null,
        block: ComposeUiTest.(panel: () -> DockPanel) -> Unit,
    ) = runDesktopComposeUiTest(width = 360, height = 1000) {
        lateinit var shown: DockPanel
        setContent {
            NhaTheme {
                shown =
                    dateTimePanel(
                        key = "date",
                        title = "Go to a date",
                        date = date,
                        time = null,
                        today = LocalDate(2026, 12, 22),
                        onSet = { _, _ -> },
                        onClose = { closed++ },
                        minDate = minDate,
                    )
                Column(modifier = Modifier.testTag("panel")) { shown.content(this) }
            }
        }
        block { shown }
    }

    private fun ComposeUiTest.panelHeight(): Dp = onNode(hasTestTag("panel")).getBoundsInRoot().height

    private fun ComposeUiTest.tap(node: SemanticsMatcher) {
        onNode(node).performClick()
        waitForIdle()
    }

    private val month = hasTestTag("date-month")
    private val years = hasTestTag("date-years")

    @Test
    fun theHeightStaysForAShortAndALongMonthAndTheYears() =
        test(LocalDate(2027, 2, 10)) {
            // February 2027 is four whole weeks, May 2027 falls on six.
            val short = panelHeight()
            onNode(hasTestTag("date-2027-03-14")).assertExists()

            repeat(3) { tap(hasContentDescription("Later month")) }
            onNode(month).assertExists()
            onNode(hasText("May 2027")).assertExists()
            assertEquals(short, panelHeight())

            tap(month)
            onNode(years).assertExists()
            assertEquals(short, panelHeight())
        }

    @Test
    fun aYearPickedFromTheTitleShowsItsMonthAndBackOnlyFoldsTheYears() =
        test(LocalDate(2026, 12, 24)) { panel ->
            tap(month)
            onNode(hasText("2026")).assertIsSelected()
            tap(hasText("2028"))
            onNode(hasText("December 2028")).assertExists()
            onNode(hasTestTag("date-2028-12-24")).assertExists()

            tap(month)
            runOnUiThread { panel().onClose() }
            waitFor(hasTestTag("date-2028-12-24"))
            assertEquals(0, closed)
        }

    @Test
    fun theYearsStartAtTheFirstDayThatCanBePickedAndKeepTheMonthFromIt() =
        test(LocalDate(2027, 2, 10), minDate = LocalDate(2026, 6, 15)) {
            tap(month)
            onNode(hasText("2025")).assertDoesNotExist()
            // February 2026 is over before the first day.
            tap(hasText("2026"))
            onNode(hasText("June 2026")).assertExists()
            onNode(hasContentDescription("Earlier month")).assertIsNotEnabled()

            tap(month)
            onNode(years).performScrollToIndex(2199 - 2026)
            tap(hasText("2199"))
            onNode(hasText("June 2199")).assertExists()
        }
}
