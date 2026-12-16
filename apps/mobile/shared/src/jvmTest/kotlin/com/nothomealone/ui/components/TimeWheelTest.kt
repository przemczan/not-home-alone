package com.nothomealone.ui.components

import androidx.compose.foundation.layout.width
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.pressKey
import androidx.compose.ui.test.requestFocus
import androidx.compose.ui.test.swipeUp
import androidx.compose.ui.test.v2.runComposeUiTest
import androidx.compose.ui.unit.dp
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotEquals
import kotlin.test.assertTrue

@OptIn(ExperimentalTestApi::class)
class TimeWheelTest {
    private fun SemanticsNodeInteraction.assertState(value: String): SemanticsNodeInteraction =
        assert(SemanticsMatcher.expectValue(SemanticsProperties.StateDescription, value))

    private fun SemanticsNodeInteraction.setProgress(value: Float) {
        performSemanticsAction(SemanticsActions.SetProgress) { it(value) }
    }

    private fun SemanticsNodeInteraction.progress(): Float = fetchSemanticsNode().config[SemanticsProperties.ProgressBarRangeInfo].current

    @Test
    fun aSwipeOrAPartialDragSettlesOnAStep() =
        runComposeUiTest {
            val changes = mutableListOf<Pair<Int, Int>>()
            var hour by mutableIntStateOf(22)
            var minute by mutableIntStateOf(0)
            setContent {
                NhaTheme {
                    TimeWheel(hour = hour, minute = minute, onTimeChange = { h, m ->
                        changes += h to m
                        hour = h
                        minute = m
                    }, modifier = Modifier.width(200.dp))
                }
            }
            val minuteColumn = onNode(hasContentDescription("Minute"))

            minuteColumn.performTouchInput { swipeUp(startY = bottom - 1f, endY = top + 1f, durationMillis = 150) }
            waitForIdle()
            val (flungHour, flungMinute) = changes.last()
            assertEquals(22, flungHour)
            assertNotEquals(0, flungMinute)
            assertEquals(0, flungMinute % 5)
            minuteColumn.assertState(flungMinute.toString().padStart(2, '0'))

            // A drag of a row and a bit, released slowly, settles on the nearest step.
            changes.clear()
            minuteColumn.performTouchInput {
                down(center)
                repeat(10) {
                    moveBy(Offset(0f, -height / 3f * 1.3f / 10f))
                    advanceEventTime(50)
                }
                advanceEventTime(500)
                up()
            }
            waitForIdle()
            val dragged = changes.last().second
            assertEquals(0, dragged % 5)
            assertEquals(flungMinute + 5, dragged)
            minuteColumn.assertState(dragged.toString().padStart(2, '0'))

            // A nudge of less than half a row snaps back without a change: the value is centred.
            changes.clear()
            minuteColumn.performTouchInput {
                down(center)
                moveBy(Offset(0f, -height / 12f))
                advanceEventTime(500)
                up()
            }
            waitForIdle()
            assertTrue(changes.all { it.second == dragged }, "Changes after a nudge: $changes")
        }

    @Test
    fun setProgressAndStepsChangeTheValueAndClampAtTheEnds() =
        runComposeUiTest {
            var hour by mutableIntStateOf(22)
            var minute by mutableIntStateOf(50)
            setContent {
                NhaTheme {
                    TimeWheel(hour = hour, minute = minute, onTimeChange = { h, m ->
                        hour = h
                        minute = m
                    })
                }
            }
            val hourColumn = onNode(hasContentDescription("Hour"))
            val minuteColumn = onNode(hasContentDescription("Minute"))

            hourColumn.assertState("22").setProgress(5f)
            waitForIdle()
            assertEquals(5, hour)
            hourColumn.assertState("05")

            minuteColumn.assertState("50").setProgress(minuteColumn.progress() + 1)
            waitForIdle()
            assertEquals(55, minute)
            minuteColumn.assertState("55").setProgress(minuteColumn.progress() + 1)
            waitForIdle()
            assertEquals(55, minute)

            minuteColumn.setProgress(0f)
            waitForIdle()
            minuteColumn.assertState("00").setProgress(minuteColumn.progress() - 1)
            waitForIdle()
            assertEquals(0, minute)
            minuteColumn.setProgress(minuteColumn.progress() + 1)
            waitForIdle()
            assertEquals(5, minute)
            minuteColumn.assertState("05")
            assertEquals(5, hour)
        }

    @Test
    fun arrowKeysStepAFocusedColumn() =
        runComposeUiTest {
            var minute by mutableIntStateOf(5)
            setContent {
                NhaTheme { TimeWheel(hour = 7, minute = minute, onTimeChange = { _, m -> minute = m }) }
            }
            val minuteColumn = onNode(hasContentDescription("Minute"))

            minuteColumn.requestFocus()
            minuteColumn.performKeyInput { pressKey(Key.DirectionDown) }
            waitForIdle()
            assertEquals(10, minute)
            minuteColumn.performKeyInput {
                pressKey(Key.DirectionUp)
                pressKey(Key.DirectionUp)
                pressKey(Key.DirectionUp)
            }
            waitForIdle()
            assertEquals(0, minute)
            minuteColumn.assertState("00")
        }

    @Test
    fun columnsAreNamedAfterTheLabelAndHaveAMinimumTouchTarget() =
        runComposeUiTest {
            setContent {
                NhaTheme {
                    WithFontScale(2f) {
                        TimeWheel(hour = 22, minute = 0, onTimeChange = { _, _ -> }, label = "From")
                    }
                }
            }

            onNode(hasContentDescription("From, hour")).assertState("22").assertMinimumTouchTarget()
            onNode(hasContentDescription("From, minute")).assertState("00").assertMinimumTouchTarget()
        }

    @Test
    fun aMinuteOffTheStepShowsTheStepBelow() =
        runComposeUiTest {
            setContent { NhaTheme { TimeWheel(hour = 9, minute = 58, onTimeChange = { _, _ -> }) } }

            onNode(hasContentDescription("Minute")).assertState("55")
        }

    @Test
    fun anExternalChangeScrollsTheNewValueToTheMiddle() =
        runComposeUiTest {
            var hour by mutableStateOf(22)
            val changes = mutableListOf<Int>()
            setContent {
                NhaTheme {
                    TimeWheel(hour = hour, minute = 0, onTimeChange = { h, _ ->
                        changes += h
                        hour = h
                    })
                }
            }
            val hourColumn = onNode(hasContentDescription("Hour"))

            hour = 13
            waitForIdle()
            hourColumn.assertState("13")
            assertEquals(13f, hourColumn.progress())

            // Were 13 not in the middle row, a nudge would settle on another hour and report it.
            hourColumn.performTouchInput {
                down(center)
                moveBy(Offset(0f, -height / 12f))
                advanceEventTime(500)
                up()
            }
            waitForIdle()
            assertTrue(changes.all { it == 13 }, "Changes after a nudge: $changes")
            assertEquals(13, hour)
        }
}
