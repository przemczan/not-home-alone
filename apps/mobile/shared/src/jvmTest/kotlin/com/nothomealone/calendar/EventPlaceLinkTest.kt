package com.nothomealone.calendar

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.links.ResolvedLink
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.itemactions.NoNavigation
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals

/** An event's place on its panel (design 10.6): written, it opens the maps app; linked, it opens in the app. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class EventPlaceLinkTest {
    private val links = mutableListOf<String>()
    private val navigator =
        object : ShellNavigator by NoNavigation {
            override fun openLink(path: String) {
                links += path
            }
        }

    @BeforeTest
    fun setMain() {
        // The view models' changes apply at once on the test's thread.
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private fun at(link: ResolvedLink) = EventPanelHost(CalendarFixture.swimming.copy(place = "", placeLink = link), navigator = navigator)

    @Test
    fun aWrittenPlaceOpensTheMapsApp() =
        runDesktopComposeUiTest(width = 360, height = 1000) {
            val host = EventPanelHost()
            show(host)
            onNode(hasTestTag("event-place")).performClick()

            assertEquals(listOf("Aquapark"), host.openedPlaces)
        }

    @Test
    fun aLinkedPlaceOpensInTheAppAtItsPath() =
        runDesktopComposeUiTest(width = 360, height = 1000) {
            show(at(ResolvedLink.Available("location", "p1", "School", "/location/places/p1")))
            onNode(hasTestTag("event-place-link")).performClick()

            assertEquals(listOf("/location/places/p1"), links)
        }

    @Test
    fun aLinkedPlaceTheMemberCantOpenSaysSo() =
        runDesktopComposeUiTest(width = 360, height = 1000) {
            show(at(ResolvedLink.NotAvailable("location")))

            onNode(hasText("Not available")).assertExists()
            onNode(hasTestTag("event-place")).assertDoesNotExist()
        }
}
