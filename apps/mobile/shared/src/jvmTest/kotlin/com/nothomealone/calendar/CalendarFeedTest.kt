package com.nothomealone.calendar

import androidx.compose.runtime.getValue
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.click
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.pressKey
import androidx.compose.ui.test.swipeDown
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.calendar.data.CalendarFeedLink
import com.nothomealone.calendar.ui.feed.CalendarFeedActions
import com.nothomealone.calendar.ui.feed.CalendarFeedContent
import com.nothomealone.calendar.ui.feed.CalendarFeedNotice
import com.nothomealone.calendar.ui.feed.CalendarFeedViewModel
import com.nothomealone.calendar.ui.feed.FeedConfirm
import com.nothomealone.data.cache.LoadState
import com.nothomealone.di.AppScope
import com.nothomealone.platform.BrowserLauncher
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.states.OfflineState
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** The phone calendar link: what it writes, what it asks first, and that its address shows only in its panel, once. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class CalendarFeedTest {
    private val repository = FakeCalendarRepository()
    private val browser = RecordingBrowser()
    private val url = FakeCalendarRepository.MADE_LINK_URL

    @BeforeTest
    fun setMain() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private fun active(onlyTakingPart: Boolean = false) {
        repository.feedLinkState.value =
            LoadState.Content(CalendarFeedLink(onlyTakingPart, CalendarFixture.NOW, null), FakeCalendarRepository.LOADED_AT)
    }

    /** The model with its state collected, as the screen collects it. */
    private fun TestScope.model(): CalendarFeedViewModel {
        val model = CalendarFeedViewModel(repository, browser, OfflineState(JvmNetworkMonitor()), AppScope())
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.uiState.collect {} }
        return model
    }

    @Test
    fun aMadeLinkIsKeptOnlyUntilSaved() =
        runTest {
            val model = model()

            model.onOnlyTakingPartChange(true)
            model.onMake()

            assertEquals(listOf("make true"), repository.feedWrites)
            assertEquals(
                url,
                model.uiState.value.made
                    ?.url,
            )
            // The cache holds the link without its address.
            val cached = assertNotNull((repository.feedLinkState.value as LoadState.Content).data)
            assertFalse(url in cached.toString())

            model.onLinkSaved()

            assertNull(model.uiState.value.made)
            assertFalse(url in model.uiState.value.toString())
        }

    @Test
    fun aNewLinkAndTurningOffAskFirst() =
        runTest {
            active(onlyTakingPart = true)
            val model = model()
            val notices = mutableListOf<CalendarFeedNotice>()
            backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { model.notices.collect { notices += it } }

            model.onRenew()
            assertEquals(FeedConfirm.Renew, model.uiState.value.confirming)
            model.onConfirmDismissed()
            assertNull(model.uiState.value.confirming)
            assertTrue(repository.feedWrites.isEmpty())

            model.onRenew()
            model.onConfirmed()
            assertEquals(listOf("make true"), repository.feedWrites)
            model.onLinkSaved()

            model.onTurnOff()
            assertEquals(FeedConfirm.TurnOff, model.uiState.value.confirming)
            model.onConfirmed()
            assertEquals(listOf("make true", "off"), repository.feedWrites)
            assertEquals(listOf(CalendarFeedNotice.TurnedOn, CalendarFeedNotice.TurnedOff), notices)
        }

    @Test
    fun theSwitchSavesAnActiveLinkAtOnce() =
        runTest {
            active()
            val model = model()

            model.onOnlyTakingPartChange(true)

            assertEquals(listOf("set true"), repository.feedWrites)
            assertEquals(true, (model.uiState.value.link as LoadState.Content).data?.onlyTakingPart)
        }

    @Test
    fun addToCalendarHandsOnTheWebcalLinkOrSaysNoAppTakesIt() =
        runTest {
            val model = model()
            model.onMake()

            browser.opens = true
            model.onAddToCalendar()
            assertEquals(listOf(url.replace("https://", "webcal://")), browser.opened)
            assertFalse(model.uiState.value.noCalendarApp)

            browser.opens = false
            model.onAddToCalendar()
            assertTrue(model.uiState.value.noCalendarApp)
        }

    /** The screen on a real model, as [com.nothomealone.calendar.ui.feed.CalendarFeedScreen] wires it. */
    private fun ComposeUiTest.showScreen(model: CalendarFeedViewModel) {
        setContent {
            NhaTheme {
                val uiState by model.uiState.collectAsStateWithLifecycle()
                CalendarFeedContent(
                    uiState = uiState,
                    snackbar = rememberSnackbarHostState(),
                    timeZone = CalendarStates.zone,
                    actions =
                        CalendarFeedActions(
                            onOnlyTakingPartChange = model::onOnlyTakingPartChange,
                            onMake = model::onMake,
                            onRenew = model::onRenew,
                            onTurnOff = model::onTurnOff,
                            onConfirmed = model::onConfirmed,
                            onConfirmDismissed = model::onConfirmDismissed,
                            onAddToCalendar = model::onAddToCalendar,
                            onLinkSaved = model::onLinkSaved,
                        ),
                )
            }
        }
        waitForIdle()
    }

    private val panelTitle = hasText("Your private link")

    @Test
    fun theMadeLinkPanelClosesOnlyOnceSaved() =
        runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
            val model = CalendarFeedViewModel(repository, browser, OfflineState(JvmNetworkMonitor()), AppScope())
            showScreen(model)

            onNode(hasTestTag("feed-make")).performClick()
            waitFor(panelTitle)

            // Back, which on the desktop is Escape.
            onNode(panelTitle).performKeyInput { pressKey(Key.Escape) }
            waitForIdle()
            // A tap on the scrim above the panel.
            onNode(isRoot()).performTouchInput { click(Offset(centerX, 4f)) }
            waitForIdle()
            // A swipe down from the title.
            onNode(panelTitle).performTouchInput { swipeDown() }
            waitForIdle()

            onNode(panelTitle).assertIsDisplayed()
            assertEquals(
                url,
                model.uiState.value.made
                    ?.url,
            )

            onNode(hasTestTag("feed-link-saved")).performClick()
            waitForIdle()

            onNode(panelTitle).assertDoesNotExist()
            assertNull(model.uiState.value.made)
        }

    @Test
    fun makeANewLinkAsksToConfirm() =
        runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
            active()
            val model = CalendarFeedViewModel(repository, browser, OfflineState(JvmNetworkMonitor()), AppScope())
            showScreen(model)

            onNode(hasTestTag("feed-renew")).performClick()
            waitFor(hasText("Create a new link?"))
            assertTrue(repository.feedWrites.isEmpty())

            onNode(hasText("Create new link") and hasRole(Role.Button) and !hasTestTag("feed-renew")).performClick()
            waitFor(panelTitle)

            assertEquals(listOf("make false"), repository.feedWrites)
        }

    @Test
    fun theAddressShowsOnlyInThePanel() =
        runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
            val model = CalendarFeedViewModel(repository, browser, OfflineState(JvmNetworkMonitor()), AppScope())
            showScreen(model)
            val address = hasText(url, substring = true)
            onAllNodes(address, useUnmergedTree = true).assertCountEquals(0)

            onNode(hasTestTag("feed-make")).performClick()
            waitFor(panelTitle)
            val shown = onAllNodes(address, useUnmergedTree = true).fetchSemanticsNodes().size
            assertEquals(1, shown)
            onNode(address and hasTestTag("feed-link-url"), useUnmergedTree = true).assertExists()

            onNode(hasTestTag("feed-link-saved")).performClick()
            waitForIdle()

            onNode(hasText("On · not read yet")).assertIsDisplayed()
            onAllNodes(address, useUnmergedTree = true).assertCountEquals(0)
        }

    private class RecordingBrowser : BrowserLauncher {
        var opens = true
        val opened = mutableListOf<String>()

        override fun openInTab(url: String) = openExternally(url)

        override fun openExternally(url: String): Boolean {
            opened += url
            return opens
        }
    }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
    }
}
