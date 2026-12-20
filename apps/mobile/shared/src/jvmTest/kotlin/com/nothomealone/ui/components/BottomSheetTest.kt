package com.nothomealone.ui.components

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsNotFocused
import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.pressKey
import androidx.compose.ui.test.v2.runComposeUiTest
import androidx.compose.ui.unit.dp
import com.nothomealone.SystemBack
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import kotlin.test.Test
import kotlin.test.assertEquals

@OptIn(ExperimentalTestApi::class)
class BottomSheetTest {
    private lateinit var state: BottomSheetState
    private lateinit var scope: CoroutineScope
    private var dismissed = 0

    private fun ComposeUiTest.showSheet(
        initialValue: BottomSheetValue = BottomSheetValue.Partial,
        dismissable: Boolean = true,
        content: @Composable ColumnScope.() -> Unit = { ListRow(title = "Auto") },
    ) {
        setContent {
            NhaTheme {
                Box(modifier = Modifier.fillMaxSize()) {
                    state = rememberBottomSheetState(initialValue)
                    scope = rememberCoroutineScope()
                    BottomSheet(state = state, onDismiss = { dismissed++ }, title = "Theme", dismissable = dismissable, content = content)
                }
            }
        }
        waitForIdle()
    }

    private val closeButton = hasContentDescription("Close") and hasRole(Role.Button)

    private fun ComposeUiTest.pressBack() {
        // Back and Escape take the same path; on the desktop Back is Escape.
        onNode(hasText("Theme")).performKeyInput { pressKey(Key.Escape) }
        waitForIdle()
    }

    @Test
    fun showOpensItWithItsTitle() =
        runComposeUiTest {
            showSheet(initialValue = BottomSheetValue.Hidden)
            onNode(hasText("Theme")).assertDoesNotExist()

            scope.launch { state.show() }
            waitForIdle()

            onNode(hasText("Theme")).assertIsDisplayed()
            onNode(hasText("Auto")).assertIsDisplayed()
            assertEquals(BottomSheetValue.Partial, state.currentValue)
        }

    @Test
    fun theCloseButtonDismissesIt() =
        runComposeUiTest {
            showSheet()

            onNode(closeButton).assertMinimumTouchTarget().performClick()
            waitForIdle()

            assertEquals(1, dismissed)
            assertEquals(BottomSheetValue.Hidden, state.currentValue)
            onNode(hasText("Theme")).assertDoesNotExist()
        }

    @Test
    fun backDismissesIt() =
        runComposeUiTest {
            showSheet()

            pressBack()

            assertEquals(1, dismissed)
            onNode(hasText("Theme")).assertDoesNotExist()
        }

    @Test
    fun aTapOnTheScrimDismissesIt() =
        runComposeUiTest {
            showSheet()

            tapAboveTheSheet()

            assertEquals(1, dismissed)
            onNode(hasText("Theme")).assertDoesNotExist()
        }

    @Test
    fun aBlockingSheetIgnoresBackAndTheScrimAndHasNoCloseButton() =
        runComposeUiTest {
            showSheet(dismissable = false)

            onNode(closeButton).assertDoesNotExist()
            pressBack()
            tapAboveTheSheet()

            assertEquals(0, dismissed)
            assertEquals(BottomSheetValue.Partial, state.currentValue)
            onNode(hasText("Theme")).assertIsDisplayed()
        }

    @Test
    fun backClosesTheKeyboardFirstThenTheSheet() =
        runComposeUiTest {
            showSheet { Input(state = rememberTextFieldState(), contentDescription = "Name") }
            val field = onNode(hasSetTextAction())
            field.performClick()
            waitForIdle()
            field.assertIsFocused()

            pressBackOn(field)

            field.assertIsNotFocused()
            assertEquals(0, dismissed)
            onNode(hasText("Theme")).assertIsDisplayed()

            pressBack()

            assertEquals(1, dismissed)
            onNode(hasText("Theme")).assertDoesNotExist()
        }

    @Test
    fun theHandleExpandsItFromPartialToExpanded() =
        runComposeUiTest {
            // Taller than half the window, so the two stops differ.
            showSheet { Spacer(modifier = Modifier.height(2000.dp)) }
            assertEquals(BottomSheetValue.Partial, state.currentValue)

            onNode(SemanticsMatcher.keyIsDefined(SemanticsActions.Expand)).performSemanticsAction(SemanticsActions.Expand)
            waitForIdle()

            assertEquals(BottomSheetValue.Expanded, state.currentValue)
        }

    private lateinit var persistent: PersistentSheetState
    private val back = SystemBack()

    /** A persistent sheet of the design's stops over a 360 × 600 dp space. */
    private fun ComposeUiTest.showPersistentSheet() {
        setContent {
            back.Provide {
                NhaTheme {
                    Box(modifier = Modifier.size(360.dp, 600.dp)) {
                        persistent = rememberPersistentSheetState(lowest = 148.dp, middle = 0.55f)
                        PersistentBottomSheet(state = persistent, modifier = Modifier.fillMaxSize()) { ListRow(title = "Ola") }
                    }
                }
            }
        }
        waitForIdle()
    }

    private fun handle(stop: String) = hasContentDescription("Sheet, $stop. Double-tap", substring = true) and hasRole(Role.Button)

    @Test
    fun aTapOnTheHandleGoesUpAStopThenBackToTheLowest() =
        runComposeUiTest {
            showPersistentSheet()
            assertEquals(SheetStop.Lowest, persistent.currentStop)
            assertEquals(148f, persistent.height.value, absoluteTolerance = 0.01f)

            onNode(handle("lowest stop")).performClick()
            waitForIdle()
            assertEquals(SheetStop.Middle, persistent.currentStop)
            assertEquals(330f, persistent.height.value, absoluteTolerance = 0.01f)

            onNode(handle("middle stop")).performClick()
            waitForIdle()
            assertEquals(SheetStop.Top, persistent.currentStop)

            onNode(handle("full height")).performClick()
            waitForIdle()
            assertEquals(SheetStop.Lowest, persistent.currentStop)
        }

    @Test
    fun backGoesToTheLowestStopAndNoFurther() =
        runComposeUiTest {
            showPersistentSheet()
            onNode(handle("lowest stop")).performSemanticsAction(SemanticsActions.Expand)
            waitForIdle()
            assertEquals(SheetStop.Middle, persistent.currentStop)

            runOnUiThread { back.press() }
            waitForIdle()
            assertEquals(SheetStop.Lowest, persistent.currentStop)

            runOnUiThread { back.press() }
            waitForIdle()
            assertEquals(SheetStop.Lowest, persistent.currentStop)
            onNode(hasText("Ola")).assertIsDisplayed()
        }

    private fun ComposeUiTest.pressBackOn(node: SemanticsNodeInteraction) {
        node.performKeyInput { pressKey(Key.Escape) }
        waitForIdle()
    }

    private fun ComposeUiTest.tapAboveTheSheet() {
        // The sheet's modal is the last root; its top edge is scrim.
        onAllNodes(isRoot()).let { roots ->
            roots[roots.fetchSemanticsNodes().size - 1].performTouchInput { click(Offset(centerX, 4f)) }
        }
        waitForIdle()
    }
}
