package com.nothomealone.ui.components

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsNotFocused
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.assertWidthIsAtLeast
import androidx.compose.ui.test.click
import androidx.compose.ui.test.getBoundsInRoot
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeDown
import androidx.compose.ui.test.v2.runComposeUiTest
import androidx.compose.ui.unit.dp
import com.nothomealone.SystemBack
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_house
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

@OptIn(ExperimentalTestApi::class)
class DockTest {
    private lateinit var scope: CoroutineScope
    private val back = SystemBack()
    private val item = TextFieldState()
    private val eventName = TextFieldState("Ice skating")
    private val snackbar = SnackbarHostState()
    private val sent = mutableListOf<String>()
    private var panel by mutableStateOf<String?>(null)
    private var changed by mutableStateOf(false)
    private var resting by mutableStateOf<PanelView?>(null)
    private var locked by mutableStateOf(false)
    private var nextStep by mutableStateOf<DockNextStep?>(null)
    private var ownRow by mutableStateOf(true)
    private var standsOnTabs by mutableStateOf(false)
    private lateinit var dock: DockState
    private var acted by mutableStateOf(false)

    private fun ComposeUiTest.showScreen(
        fontScale: Float = 1f,
        tabs: List<DockTab> = emptyList(),
    ) {
        setContent {
            scope = rememberCoroutineScope()
            back.Provide {
                NhaTheme {
                    WithFontScale(fontScale) {
                        ScreenLayout(
                            title = "Weekly shop",
                            modifier = Modifier.size(360.dp, 640.dp),
                            dock = { state ->
                                dock = state
                                Dock(
                                    state = state,
                                    modifier = Modifier.testTag("dock"),
                                    panel = panel?.let(::formPanel),
                                    resting = resting?.let(::familyPanel),
                                    tabs = tabs,
                                    nextStep = nextStep,
                                    snackbar = snackbar,
                                ) {
                                    DockFieldRow(
                                        state = item,
                                        placeholder = "Add an item",
                                        sendLabel = "Add it",
                                        onSend = { sent += it },
                                        onOptions = { panel = "Event" },
                                    )
                                }
                            },
                        ) { padding ->
                            Column(Modifier.padding(padding)) { ScreenRow(title = "Milk", value = "2 l") }
                        }
                    }
                }
            }
        }
        waitForIdle()
    }

    private fun familyPanel(view: PanelView) =
        RestingPanel(
            title = "Family",
            view = view,
            onViewChange = { resting = it },
            folded = { ScreenRow(title = "Ola at school") },
            open = { repeat(FAMILY_ROWS) { ScreenRow(title = "Member $it") } },
        )

    private fun formPanel(name: String) =
        DockPanel(
            key = name,
            title = name,
            onClose = { panel = null },
            row = if (ownRow) ({ DockButtonRow(text = "Save the event", onClick = { panel = null }) }) else null,
            hasUnsavedChanges = changed,
            locked = locked,
            standsOnTabs = standsOnTabs,
        ) {
            PanelTitle(name)
            PanelNameField(state = eventName, placeholder = "Name")
            OptionRow(text = "History", icon = Res.drawable.ic_check, onClick = closeThen { acted = true })
        }

    private fun ComposeUiTest.pressBack() {
        runOnUiThread { back.press() }
        waitForIdle()
    }

    private fun ComposeUiTest.field(): SemanticsNodeInteraction = onNode(hasSetTextAction())

    @Test
    fun aTapOutsideClosesAPanelThatWasOpenFromTheStart() =
        runComposeUiTest {
            panel = "Event"
            showScreen()
            onRoot().performTouchInput { click(Offset(centerX, 40.dp.toPx())) }
            waitForIdle()
            assertNull(panel)
        }

    @Test
    fun onlyTheWideButtonClosesALockedPanel() =
        runComposeUiTest {
            locked = true
            panel = "Event"
            showScreen()
            onNodeWithContentDescription("Close").assertDoesNotExist()

            pressBack()
            onRoot().performTouchInput { click(Offset(centerX, 40.dp.toPx())) }
            onNodeWithText("Event").performTouchInput { swipeDown() }
            waitForIdle()
            assertEquals("Event", panel)

            onNodeWithText("Save the event").performClick()
            assertNull(panel)
        }

    @Test
    fun backClosesTheKeyboardThenThePanel() =
        runComposeUiTest {
            panel = "Event"
            showScreen()
            field().performClick()
            waitForIdle()
            field().assertIsFocused()

            pressBack()
            field().assertIsNotFocused()
            onNodeWithText("Event").assertIsDisplayed()

            pressBack()
            onNodeWithText("Event").assertDoesNotExist()
            onNodeWithText("Milk").assertIsDisplayed()
        }

    @Test
    fun aChangedFormAsksFirstAndComesBackAsItWas() =
        runComposeUiTest {
            panel = "Event"
            changed = true
            showScreen()
            field().performClick()
            waitForIdle()

            // The cross, as Back would close the keyboard first.
            onNodeWithContentDescription("Close").performClick()
            waitForIdle()
            onNodeWithText("Discard your changes?").assertIsDisplayed()
            onNodeWithText("Save the event").assertDoesNotExist()
            field().assertDoesNotExist()

            onNodeWithContentDescription("Close").performClick()
            onNodeWithText("Discard your changes?").assertDoesNotExist()
            onNodeWithText("Ice skating").assertIsDisplayed()

            pressBack()
            // The question sinks with the panel; the form doesn't show again.
            mainClock.autoAdvance = false
            onNodeWithText("Discard the changes").performClick()
            mainClock.advanceTimeBy(64)
            onNodeWithText("Discard your changes?").assertExists()
            onNodeWithText("Ice skating").assertDoesNotExist()
            mainClock.autoAdvance = true
            waitForIdle()
            assertNull(panel)
            onNodeWithText("Milk").assertIsDisplayed()
        }

    @Test
    fun aSwipeDownOrATapOutsideClosesThePanel() =
        runComposeUiTest {
            showScreen()
            onNodeWithContentDescription("More options").performClick()
            waitForIdle()
            onNodeWithText("Milk").assertDoesNotExist()
            onNodeWithText("Event").performTouchInput { swipeDown(startY = centerY, endY = centerY + 400f, durationMillis = 100) }
            waitForIdle()
            assertNull(panel)

            onNodeWithContentDescription("More options").performClick()
            waitForIdle()
            onRoot().performTouchInput { click(Offset(20f, 40f)) }
            waitForIdle()
            assertNull(panel)
        }

    @Test
    fun theFieldSendsWithTheArrowAndClearsWithTheCross() =
        runComposeUiTest {
            showScreen()
            field().performTextInput(" Eggs ")
            onNodeWithContentDescription("Add it").performClick()
            assertEquals(listOf("Eggs"), sent)
            assertEquals("", item.text.toString())

            field().performTextInput("Bread")
            onNodeWithContentDescription("Clear what you typed").performClick()
            waitForIdle()
            assertEquals("", item.text.toString())
            field().assertIsNotFocused()
            assertEquals(listOf("Eggs"), sent)
        }

    @Test
    fun aSnackbarTakesTheNextStepsPlace() =
        runComposeUiTest {
            nextStep = DockNextStep("Start shopping", Res.drawable.ic_check) {}
            showScreen()
            onNodeWithText("Start shopping").assertIsDisplayed()

            scope.launch { snackbar.show("Milk deleted", "Undo") }
            waitForIdle()
            onNodeWithText("Milk deleted").assertIsDisplayed()
            onNodeWithText("Start shopping").assertDoesNotExist()

            onNodeWithText("Undo").performClick()
            waitForIdle()
            onNodeWithText("Start shopping").assertIsDisplayed()
        }

    @Test
    fun anOptionActsOnlyOnceItsPanelIsGone() =
        runComposeUiTest {
            panel = "Event"
            showScreen()
            mainClock.autoAdvance = false

            onNodeWithText("History").performClick()
            mainClock.advanceTimeBy(64)
            assertNull(panel)
            onNodeWithText("History").assertExists()
            assertFalse(acted)

            mainClock.autoAdvance = true
            waitForIdle()
            assertTrue(acted)
            onNodeWithText("History").assertDoesNotExist()
        }

    /** A screen that works its panel out through other composables can move the dock to another place in the composition. */
    @Test
    fun anOptionStillActsWhenTheDockIsComposedAnewAsItsPanelCloses() =
        runComposeUiTest {
            panel = "Event"
            setContent {
                NhaTheme {
                    ScreenLayout(
                        title = "Weekly shop",
                        modifier = Modifier.size(360.dp, 640.dp),
                        dock = { state -> key(panel) { Dock(state = state, panel = panel?.let(::formPanel)) {} } },
                    ) {}
                }
            }

            onNodeWithText("History").performClick()
            waitForIdle()
            assertTrue(acted)
            onNodeWithText("History").assertDoesNotExist()
        }

    @Test
    fun underAPanelOnlyTheCrossOfTheScreensRowStays() =
        runComposeUiTest {
            ownRow = false
            panel = "Event"
            showScreen()

            onNodeWithText("Add an item").assertDoesNotExist()
            onNodeWithContentDescription("Close").performClick()
            waitForIdle()

            assertNull(panel)
            onNodeWithText("Add an item").assertIsDisplayed()
        }

    @Test
    fun aFieldThatTookTheFocusAsItOpenedDoesNotTakeItAgainAfterAPanel() =
        runComposeUiTest {
            ownRow = false
            setContent {
                NhaTheme {
                    ScreenLayout(
                        title = "Weekly shop",
                        modifier = Modifier.size(360.dp, 640.dp),
                        dock = { state ->
                            Dock(state = state, panel = panel?.let(::formPanel)) {
                                DockFieldRow(state = TextFieldState(), placeholder = "Add an item", focusOnOpen = true)
                            }
                        },
                    ) {}
                }
            }
            field().assertIsFocused()

            panel = "Event"
            waitForIdle()
            panel = null
            waitForIdle()

            field().assertIsNotFocused()
        }

    @Test
    fun whatTheFieldFoundShowsAgainWhenItHasTheFocusAgain() =
        runComposeUiTest {
            setContent {
                back.Provide {
                    NhaTheme {
                        val find = rememberFindText()
                        ScreenLayout(
                            title = "Settings",
                            modifier = Modifier.size(360.dp, 640.dp),
                            dock = { state ->
                                val found = if (find.open) foundSettingsPanel(find, emptyList()) else null
                                Dock(state = state, panel = found) { FindSettingRow(find) }
                            },
                        ) {}
                    }
                }
            }
            val noMatch = "No setting matches"
            field().performTextInput("zzz")
            waitForIdle()
            onNodeWithText(noMatch).assertIsDisplayed()
            onRoot().performTouchInput { click(Offset(centerX, 40.dp.toPx())) }
            waitForIdle()
            onNodeWithText(noMatch).assertDoesNotExist()

            field().performClick()
            waitForIdle()

            onNodeWithText(noMatch).assertIsDisplayed()
        }

    @Test
    fun everyTabKeepsItsLabelAtUsualAndModeratelyLargeText() =
        runComposeUiTest {
            val labels =
                listOf(
                    listOf("Dziś", "Zakupy", "Kalendarz", "Czat", "Więcej"),
                    listOf("Today", "Shopping", "Calendar", "Chat", "More"),
                )
            var shown by mutableStateOf(labels.first())
            var fontScale by mutableStateOf(1f)
            setContent {
                NhaTheme {
                    WithFontScale(fontScale) {
                        // As wide as in the dock of a 360 dp phone.
                        Box(Modifier.width(344.dp)) {
                            DockTabs(shown.map { DockTab(it, Res.drawable.ic_house, selected = it == shown.first()) {} })
                        }
                    }
                }
            }
            labels.forEach { language ->
                listOf(1f, 1.3f).forEach { scale ->
                    shown = language
                    fontScale = scale
                    waitForIdle()
                    language.forEach { onNodeWithText(it).assertIsDisplayed() }
                }
            }
        }

    @Test
    fun atLargeTextOnlyTheActiveTabKeepsItsLabel() =
        runComposeUiTest {
            showScreen(
                fontScale = 2f,
                tabs =
                    listOf("Today", "Shopping", "Calendar", "Chat", "More").map {
                        DockTab(it, Res.drawable.ic_house, selected = it == "Chat") {}
                    },
            )

            onNodeWithText("Chat").assertIsDisplayed()
            onNodeWithText("Calendar").assertDoesNotExist()
            onNodeWithContentDescription("Calendar").assertMinimumTouchTarget()
        }

    @Test
    fun aLongValueLeavesTheTitleItsRoom() =
        runComposeUiTest {
            setContent {
                NhaTheme {
                    ScreenRow(
                        title = "Repeat",
                        value = "Every second Tuesday and Thursday of the month until June",
                        modifier = Modifier.width(360.dp),
                    )
                }
            }

            onNodeWithText("Repeat", useUnmergedTree = true).assertWidthIsAtLeast(40.dp)
        }

    @Test
    fun aRowOffersItsSwipeToScreenReaders() =
        runComposeUiTest {
            var bought = 0
            setContent {
                NhaTheme {
                    ScreenRow(
                        title = "Milk",
                        swipe = RowSwipe("Mark as bought", Res.drawable.ic_check) { bought++ },
                        onClick = {},
                    )
                }
            }

            val actions =
                onNodeWithText("Milk")
                    .fetchSemanticsNode()
                    .config
                    .getOrNull(SemanticsActions.CustomActions)
                    .orEmpty()
            assertEquals(listOf("Mark as bought"), actions.map { it.label })
            runOnUiThread { actions.single().action() }
            assertEquals(1, bought)
        }

    @Test
    fun aWritingRowSwapsTheOptionsForACrossAndHoldsBackAnEmptyMessage() =
        runComposeUiTest {
            var writing by mutableStateOf(false)
            setContent {
                NhaTheme {
                    DockWritingRow(
                        main = DockAction("Send") {},
                        onStop = DockAction("Stop writing") { writing = false }.takeIf { writing },
                        onOptions = {},
                        actionEnabled = writing,
                    ) { modifier -> Box(modifier) }
                }
            }
            onNodeWithContentDescription("Send").assertIsNotEnabled()
            onNodeWithContentDescription("Stop writing").assertDoesNotExist()

            writing = true
            waitForIdle()
            onNodeWithContentDescription("Send").assertIsEnabled()
            onNodeWithContentDescription("Stop writing").performClick()
            waitForIdle()

            onNodeWithContentDescription("Stop writing").assertDoesNotExist()
        }

    @Test
    fun aWritingRowHasItsSecondActionUntilThereIsAMainOne() =
        runComposeUiTest {
            var written by mutableStateOf(false)
            var attached = 0
            setContent {
                NhaTheme {
                    DockWritingRow(
                        main = DockAction("Send") {}.takeIf { written },
                        secondary = DockAction("Attach") { attached++ },
                    ) { modifier -> Box(modifier) }
                }
            }
            onNodeWithContentDescription("Attach").performClick()
            assertEquals(1, attached)
            onNodeWithContentDescription("Send").assertDoesNotExist()

            written = true
            waitForIdle()

            onNodeWithContentDescription("Send").assertIsEnabled()
            onNodeWithContentDescription("Attach").assertDoesNotExist()
        }

    @Test
    fun aToolActsOnTheTextWithoutTakingItsFocus() =
        runComposeUiTest {
            var bold by mutableStateOf(false)
            setContent {
                NhaTheme {
                    Column(Modifier.width(360.dp)) {
                        BasicTextField(state = item, modifier = Modifier.testTag("text"))
                        DockToolRow(
                            tools = listOf(DockTool("Bold", Res.drawable.ic_check, selected = bold) { bold = !bold }),
                            toolsLabel = "Format",
                            main = DockAction("Done writing", Res.drawable.ic_check) {},
                        )
                    }
                }
            }
            onNodeWithTag("text").performClick()

            onNodeWithContentDescription("Bold").performClick()

            onNodeWithContentDescription("Bold").assertIsSelected()
            onNodeWithTag("text").assertIsFocused()
        }

    @Test
    fun theDockOnlyGrowsAsAPanelThatStandsOnTheTabsOpensAndOnlyShrinksAsItCloses() =
        runComposeUiTest {
            ownRow = false
            standsOnTabs = true
            showScreen(tabs = listOf(DockTab("Today", Res.drawable.ic_house, selected = true, onClick = {})))

            assertDockTradesPlaces()
        }

    @Test
    fun aPanelWithAButtonOfItsOwnKeepsTheTabsUnderItUntilItAsksAboutUnsavedChanges() =
        runComposeUiTest {
            standsOnTabs = true
            changed = true
            showScreen(tabs = listOf(DockTab("Today", Res.drawable.ic_house, selected = true, onClick = {})))
            panel = "Event"
            waitForIdle()
            onNodeWithText("Save the event").assertIsDisplayed()
            onNodeWithText("Today").assertIsDisplayed()

            pressBack()

            onNodeWithText("Discard your changes?").assertIsDisplayed()
            onNodeWithText("Today").assertDoesNotExist()
        }

    @Test
    fun theDockOnlyGrowsAsAPanelWithAButtonOfItsOwnOpensAndOnlyShrinksAsItCloses() =
        runComposeUiTest {
            showScreen(tabs = listOf(DockTab("Today", Res.drawable.ic_house, selected = true, onClick = {})))

            assertDockTradesPlaces()
        }

    @Test
    fun theDockOnlyShrinksAsAFormTypedInIsDraggedAway() =
        runComposeUiTest {
            showScreen(tabs = listOf(DockTab("Today", Res.drawable.ic_house, selected = true, onClick = {})))
            val resting = dock.dockHeight
            panel = "Event"
            waitForIdle()
            onNode(hasSetTextAction()).performClick()
            waitForIdle()
            mainClock.autoAdvance = false

            onNodeWithText("Event").performTouchInput { down(center) }
            val dragged =
                List(DRAG_STEPS) {
                    onRoot().performTouchInput { moveBy(Offset(0f, 20f)) }
                    mainClock.advanceTimeByFrame()
                    dockHeight()
                }
            onRoot().performTouchInput { up() }
            val closing = dragged + dockHeights()

            assertEquals(closing.sortedDescending(), closing)
            assertEquals(resting, closing.last())
        }

    @Test
    fun aSavedFormsButtonStaysBusyAsItsPanelSinks() =
        runComposeUiTest {
            var saving by mutableStateOf(true)
            var closes by mutableStateOf(false)
            setContent {
                NhaTheme {
                    CompositionLocalProvider(LocalDockPanelCloses provides closes) {
                        DockButtonRow(text = "Save the event", onClick = {}, busy = saving)
                    }
                }
            }
            waitForIdle()

            saving = false
            closes = true
            onNodeWithText("Save the event").assertIsNotEnabled()

            closes = false
            onNodeWithText("Save the event").assertIsEnabled()
        }

    private fun ComposeUiTest.assertDockTradesPlaces() {
        mainClock.autoAdvance = false
        val resting = dock.dockHeight
        panel = "Event"
        val opening = dockHeights()
        panel = null
        val closing = dockHeights()

        assertEquals(opening.sorted(), opening)
        assertEquals(closing.sortedDescending(), closing)
        assertEquals(listOf(resting, resting), listOf(opening.first(), closing.last()))
        // Gradually: no frame makes up for most of the way.
        val way = opening.last() - resting
        assertTrue(opening.zipWithNext { before, after -> after - before }.max() < way / 2, "Opens as $opening")
        assertTrue(closing.zipWithNext { before, after -> before - after }.max() < way / 2, "Closes as $closing")
    }

    /** The dock's height, frame by frame, until its panel has settled. */
    private fun ComposeUiTest.dockHeights(): List<Int> =
        List(FRAMES_TO_SETTLE) {
            mainClock.advanceTimeByFrame()
            dockHeight()
        }

    private fun ComposeUiTest.dockHeight(): Int = onNodeWithTag("dock").fetchSemanticsNode().size.height

    @Test
    fun aRestingPanelOpensOnHalfTheScreenAtMostAndBackFoldsIt() =
        runComposeUiTest {
            resting = PanelView.Folded
            showScreen()

            onNodeWithContentDescription("Open the panel").performClick()
            waitForIdle()

            val top = onNodeWithText("Family").getBoundsInRoot().top
            assertTrue(top >= 320.dp, "The panel starts at $top of 640 dp")
            back.press()
            waitForIdle()
            assertEquals(PanelView.Folded, resting)
            onNodeWithText("Ola at school").assertIsDisplayed()
        }

    @Test
    fun onlyTheMapHidesTheRestingPanelAndTheTabsButNotTheRow() =
        runComposeUiTest {
            resting = PanelView.OnlyMap
            showScreen(tabs = listOf(DockTab("Today", Res.drawable.ic_house, selected = true, onClick = {})))

            onNodeWithText("Ola at school").assertDoesNotExist()
            onNodeWithText("Today").assertDoesNotExist()
            onNodeWithText("Add an item").assertIsDisplayed()
            back.press()
            waitForIdle()
            assertEquals(PanelView.Folded, resting)
        }
}

/** More rows than half the screen holds. */
private const val FAMILY_ROWS = 12

/** More frames than a panel takes to open. */
private const val FRAMES_TO_SETTLE = 24

/** Drags the form in [DockTest] about half way down. */
private const val DRAG_STEPS = 8
