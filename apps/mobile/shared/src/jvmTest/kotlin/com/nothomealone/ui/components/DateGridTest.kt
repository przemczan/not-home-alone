package com.nothomealone.ui.components

import androidx.compose.foundation.layout.Column
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeDown
import androidx.compose.ui.test.swipeUp
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.LocalDate
import kotlin.test.Test
import kotlin.test.assertEquals

@OptIn(ExperimentalTestApi::class)
class DateGridTest {
    private val today = LocalDate(2026, 12, 22)
    private val picks = mutableListOf<LocalDate>()
    private val pulls = mutableListOf<Boolean>()

    @Test
    fun aDayIsPickedAndTheHandleOpensAndFoldsTheMonth() =
        runComposeUiTest {
            setContent {
                NhaTheme {
                    Column {
                        DateGrid(
                            days =
                                (21..27).map { day ->
                                    DateGridDay(LocalDate(2026, 12, day), "$day December", dots = List(day - 21) { DateGridDot(Color.Red) })
                                },
                            today = today,
                            picked = LocalDate(2026, 12, 24),
                            onPick = { picks += it },
                        )
                        DateGridHandle(label = "Show the month", opens = true, onPull = { pulls += it })
                    }
                }
            }
            onNodeWithContentDescription("Today, 22 December").assertExists()
            onNodeWithContentDescription("24 December").assertIsSelected()
            onNodeWithContentDescription("26 December").performClick()
            assertEquals(listOf(LocalDate(2026, 12, 26)), picks)

            val handle = onNodeWithContentDescription("Show the month")
            handle.performClick()
            handle.performTouchInput { swipeDown(endY = bottom + height) }
            handle.performTouchInput { swipeUp(endY = top - height) }
            waitForIdle()
            assertEquals(listOf(true, true, false), pulls)
        }
}
