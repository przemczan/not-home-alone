package com.nothomealone.ui.components

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.getBoundsInRoot
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.v2.runComposeUiTest
import androidx.compose.ui.unit.DpRect
import androidx.compose.ui.unit.dp
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_check
import com.nothomealone.ui.theme.NhaTheme
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** Tiles One and Two in a panel that stands on the tabs Left and Right. */
@OptIn(ExperimentalTestApi::class)
class SwapDragTest {
    private val state = SwapDragState()
    private var lift by mutableStateOf(SwapLift.OnMove)
    private var tileCount by mutableStateOf(2)
    private val lifted = mutableListOf<String>()
    private val swapped = mutableListOf<Pair<String, String>>()
    private val tapped = mutableListOf<String>()
    private var closed = false

    private fun place(key: String) = SwapPlace(look = SwapLook.CanMove, spoken = key)

    private fun ComposeUiTest.show() {
        setContent {
            NhaTheme {
                val scroll = rememberScrollState()
                ScreenLayout(
                    title = "Screen",
                    modifier = Modifier.size(360.dp, 640.dp),
                    dock = { dock ->
                        Dock(
                            state = dock,
                            tabs =
                                listOf("Left", "Right").map {
                                    DockTab(
                                        label = it,
                                        icon = Res.drawable.ic_check,
                                        selected = false,
                                        swap = place(it),
                                        modifier = Modifier.swapCell(state, it, inStrip = true),
                                    ) { tapped += it }
                                },
                            panel =
                                DockPanel(
                                    key = "edit",
                                    title = "Edit",
                                    onClose = { closed = true },
                                    row = { Box(Modifier.swapStrip(state)) { DockButtonRow(text = "Done", onClick = {}) } },
                                    standsOnTabs = true,
                                    swipeCloses = false,
                                    scroll = scroll,
                                    swap =
                                        SwapTiles(
                                            state = state,
                                            lift = lift,
                                            canSwap = {
                                                one,
                                                other,
                                                ->
                                                one != other && !(one.startsWith("Tile") && other.startsWith("Tile"))
                                            },
                                            onLift = {
                                                lifted += it
                                                lift = SwapLift.OnMove
                                            },
                                            onSwap = { one, other -> swapped += one to other },
                                            scroll = scroll,
                                            face = { SwapFace(it, Res.drawable.ic_check) },
                                        ),
                                ) {
                                    OptionTiles(
                                        List(tileCount) { "Tile $it" }.map {
                                            OptionTile(
                                                label = it,
                                                icon = Res.drawable.ic_check,
                                                swap = place(it),
                                                modifier = Modifier.swapCell(state, it),
                                            ) { tapped += it }
                                        },
                                    )
                                },
                        ) {}
                    },
                ) {}
            }
        }
        waitForIdle()
    }

    private fun ComposeUiTest.boundsOf(text: String): DpRect = onNodeWithContentDescription(text).getBoundsInRoot()

    private fun ComposeUiTest.press(key: String) =
        boundsOf(key).let { at ->
            onRoot().performTouchInput { down(Offset(((at.left + at.right) / 2).toPx(), ((at.top + at.bottom) / 2).toPx())) }
        }

    private fun ComposeUiTest.dragTo(
        key: String,
        below: Int = 0,
    ) = boundsOf(key).let { at ->
        onRoot().performTouchInput { moveTo(Offset(((at.left + at.right) / 2).toPx(), ((at.top + at.bottom) / 2 + below.dp).toPx())) }
    }

    private fun ComposeUiTest.letGo() {
        onRoot().performTouchInput { up() }
        waitForIdle()
    }

    @Test
    fun aTileSwapsWithTheTabInItsColumnFromTheButtonsDown() =
        runComposeUiTest {
            show()
            press("Tile 0")
            // Over the panel's own row, above the tab.
            dragTo("Right", below = -50)
            waitForIdle()
            assertEquals("Tile 0", state.lifted)
            assertEquals("Right", state.over)

            letGo()
            assertEquals(listOf("Tile 0" to "Right"), swapped)
            assertNull(state.lifted)
            assertTrue(tapped.isEmpty())
        }

    @Test
    fun aTileDroppedWhereItCannotSwapGoesBackAndThePanelStays() =
        runComposeUiTest {
            show()
            press("Tile 0")
            dragTo("Tile 1")
            letGo()
            press("Tile 0")
            onRoot().performTouchInput { moveTo(Offset(centerX, 20.dp.toPx())) }
            letGo()

            assertEquals(listOf("Tile 0", "Tile 0"), lifted)
            assertTrue(swapped.isEmpty())
            assertTrue(!closed)
            onNodeWithContentDescription("Left").assertIsDisplayed()
        }

    @Test
    fun aTapStillReachesTheTile() =
        runComposeUiTest {
            show()
            onNodeWithContentDescription("Tile 1").performClick()
            onNodeWithContentDescription("Left").performClick()

            assertEquals(listOf("Tile 1", "Left"), tapped)
            assertTrue(lifted.isEmpty())
        }

    @Test
    fun aHoldLiftsATileAndTheSameTouchDragsItOn() =
        runComposeUiTest {
            lift = SwapLift.OnHold
            show()
            press("Tile 0")
            mainClock.advanceTimeBy(HOLD_MILLIS)
            waitForIdle()
            assertEquals("Tile 0", state.lifted)

            dragTo("Left")
            letGo()
            assertEquals(listOf("Tile 0" to "Left"), swapped)
            assertTrue(tapped.isEmpty())
        }

    @Test
    fun whereTheTilesScrollASwipeOverOneDoesNotLiftIt() =
        runComposeUiTest {
            tileCount = 30
            show()
            press("Tile 3")
            onRoot().performTouchInput { moveBy(Offset(0f, -60.dp.toPx())) }
            letGo()

            assertTrue(lifted.isEmpty())
            assertTrue(swapped.isEmpty())
        }

    private companion object {
        const val HOLD_MILLIS = 1_000L
    }
}
