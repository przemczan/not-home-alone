package com.nothomealone.ui.components

import androidx.compose.foundation.layout.Column
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals

@OptIn(ExperimentalTestApi::class)
class DaysPanelTest {
    private val monday = LocalDate(2026, 12, 21)
    private val tuesday = LocalDate(2026, 12, 22)

    /** With as many as it takes the others can't be picked, and with none there is nothing to set. */
    @Test
    fun picksAndDropsDaysUpToTheMost() =
        runDesktopComposeUiTest(width = 360, height = 1000) {
            var set: Set<LocalDate>? = null
            setContent {
                NhaTheme {
                    val panel =
                        daysPanel(
                            key = "days",
                            title = "Pick the days",
                            days = setOf(monday),
                            today = monday,
                            max = 2,
                            fullNote = "Up to 2",
                            setLabel = { "Set $it" },
                            onSet = { set = it },
                            onClose = {},
                        )
                    Column {
                        panel.content(this)
                        panel.row?.invoke()
                    }
                }
            }
            onNode(hasTestTag("date-$monday")).performClick()
            onNode(hasText("Set 0")).performClick()
            assertEquals(null, set)

            onNode(hasTestTag("date-$monday")).performClick()
            onNode(hasTestTag("date-$tuesday")).performClick().assertIsSelected()
            onNode(hasText("Up to 2")).assertExists()
            onNode(hasTestTag("date-2026-12-23")).assertIsNotEnabled()
            onNode(hasText("Set 2")).performClick()
            assertEquals(setOf(monday, tuesday), set)
        }
}
