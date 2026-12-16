package com.nothomealone.ui.components

import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import kotlin.test.Test
import kotlin.test.assertEquals

@OptIn(ExperimentalTestApi::class)
class SnackbarTest {
    // Long enough for the exit fade and a frame or two either side.
    private val margin = 300L

    @Test
    fun queuedMessagesShowOneAtATimeInOrder() =
        runComposeUiTest {
            mainClock.autoAdvance = false
            val state = SnackbarHostState()
            val results = mutableListOf<Pair<String, SnackbarResult>>()
            setContent {
                NhaTheme {
                    LaunchedEffect(Unit) {
                        launch { results += "First" to state.show("First") }
                        launch { results += "Second" to state.show("Second") }
                    }
                    SnackbarHost(state)
                }
            }
            mainClock.advanceTimeByFrame()
            mainClock.advanceTimeByFrame()

            onNodeWithText("First").assertExists()
            onNodeWithText("Second").assertDoesNotExist()

            mainClock.advanceTimeBy(SNACKBAR_DURATION_MILLIS - margin)
            onNodeWithText("First").assertExists()
            onNodeWithText("Second").assertDoesNotExist()

            mainClock.advanceTimeBy(2 * margin)
            onNodeWithText("First").assertDoesNotExist()
            onNodeWithText("Second").assertExists()

            mainClock.advanceTimeBy(SNACKBAR_DURATION_MILLIS + margin)
            onNodeWithText("Second").assertDoesNotExist()
            assertEquals(listOf("First" to SnackbarResult.Dismissed, "Second" to SnackbarResult.Dismissed), results)
        }

    @Test
    fun withAnActionItStaysSixSeconds() =
        runComposeUiTest {
            mainClock.autoAdvance = false
            val state = SnackbarHostState()
            val results = mutableListOf<SnackbarResult>()
            setContent {
                NhaTheme {
                    LaunchedEffect(Unit) { results += state.show("Item deleted", actionLabel = "Undo") }
                    SnackbarHost(state)
                }
            }
            mainClock.advanceTimeByFrame()
            mainClock.advanceTimeByFrame()

            mainClock.advanceTimeBy(SNACKBAR_WITH_ACTION_DURATION_MILLIS - margin)
            onNodeWithText("Item deleted").assertExists()

            mainClock.advanceTimeBy(2 * margin)
            onNodeWithText("Item deleted").assertDoesNotExist()
            assertEquals(listOf(SnackbarResult.Dismissed), results)
        }

    @Test
    fun theActionIsAButtonThatPerformsItAndTakesTheSnackbarAway() =
        runComposeUiTest {
            mainClock.autoAdvance = false
            val state = SnackbarHostState()
            val results = mutableListOf<SnackbarResult>()
            setContent {
                NhaTheme {
                    LaunchedEffect(Unit) { results += state.show("“Take the bins out” is done.", actionLabel = "Undo") }
                    SnackbarHost(state)
                }
            }
            mainClock.advanceTimeByFrame()
            mainClock.advanceTimeByFrame()
            val action = onNode(hasText("Undo") and hasRole(Role.Button))

            action.assertMinimumTouchTarget().performClick()
            mainClock.advanceTimeBy(margin)

            assertEquals(listOf(SnackbarResult.ActionPerformed), results)
            onNodeWithText("“Take the bins out” is done.").assertDoesNotExist()
        }

    @Test
    fun itIsAPoliteLiveRegion() =
        runComposeUiTest {
            mainClock.autoAdvance = false
            val state = SnackbarHostState()
            setContent {
                NhaTheme {
                    LaunchedEffect(Unit) { state.show("Quiet hours saved") }
                    SnackbarHost(state)
                }
            }
            mainClock.advanceTimeByFrame()
            mainClock.advanceTimeByFrame()

            onNode(hasText("Quiet hours saved") and SemanticsMatcher.expectValue(SemanticsProperties.LiveRegion, LiveRegionMode.Polite))
                .assertExists()
        }
}
