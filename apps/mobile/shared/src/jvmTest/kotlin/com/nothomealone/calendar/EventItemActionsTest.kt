package com.nothomealone.calendar

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.calendar.data.CalendarEvent
import com.nothomealone.calendar.ui.event.EventSheet
import com.nothomealone.calendar.ui.event.EventViewModel
import com.nothomealone.links.StoredLink
import com.nothomealone.live.FakeNetworkMonitor
import com.nothomealone.modules.ActionItem
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.platform.MapsLauncher
import com.nothomealone.shell.itemactions.FakeSendToChat
import com.nothomealone.shell.itemactions.ItemActionRouter
import com.nothomealone.shell.itemactions.NoNavigation
import com.nothomealone.shell.itemactions.fakeItemActionRouter
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.datetime.TimeZone
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals

/** The actions other modules offer in the event sheet's overflow (design 10.6), such as Send to chat. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class EventItemActionsTest {
    private val sendToChat = FakeSendToChat()
    private val sendToChatItem = hasText("Send to chat") and hasRole(Role.Button)

    @BeforeTest
    fun setMain() {
        // The view model's changes apply at once on the test's thread.
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    /** [event]'s sheet as an editor sees it, with the actions [router] offers on it. */
    private fun ComposeUiTest.showEvent(
        event: CalendarEvent,
        router: ItemActionRouter = fakeItemActionRouter(sendToChat),
    ) {
        val viewModel =
            EventViewModel(
                event.id,
                event.occurrence,
                CalendarFixture.repository(event),
                FakeMembersRepository(),
                flowOf(CalendarFixture.editor),
                NoMaps,
            )
        setContent {
            NhaTheme {
                Box(modifier = Modifier.fillMaxSize()) {
                    EventSheet(
                        eventId = event.id,
                        occurrence = event.occurrence,
                        shownZone = TimeZone.of(CalendarFixture.FAMILY_ZONE),
                        navigator = NoNavigation,
                        onDismiss = {},
                        onEdit = {},
                        onOpenComments = {},
                        viewModel = viewModel,
                        itemActionRouter = router,
                    )
                }
            }
        }
        waitFor(hasText(event.title))
        waitForIdle()
    }

    private fun ComposeUiTest.openOverflow() {
        onNode(hasTestTag("event-more")).performClick()
        waitForIdle()
    }

    @Test
    fun aRepeatingEventIsSentToChatWithTheOpenedOccurrence() =
        runDesktopComposeUiTest(width = 360, height = 2000) {
            showEvent(CalendarFixture.swimming)
            openOverflow()

            onNode(sendToChatItem).assertIsEnabled().performClick()

            waitUntil(timeoutMillis = 5_000) { sendToChat.openedOn.isNotEmpty() }
            val item = sendToChat.openedOn.single()
            assertEquals(StoredLink(ModuleKeys.CALENDAR, "swimming"), item.link)
            assertEquals("Swimming", item.title)
            assertEquals("Tuesday 22 December, 16:30–17:30", item.suggestedText)
        }

    @Test
    fun aRepeatingAllDayEventIsSentWithItsDateAlone() =
        runDesktopComposeUiTest(width = 360, height = 2000) {
            showEvent(CalendarFixture.birthday)
            openOverflow()

            onNode(sendToChatItem).performClick()

            waitUntil(timeoutMillis = 5_000) { sendToChat.openedOn.isNotEmpty() }
            assertEquals("Monday 28 December", sendToChat.openedOn.single().suggestedText)
        }

    @Test
    fun anEventThatDoesNotRepeatIsSentWithoutASuggestedText() =
        runDesktopComposeUiTest(width = 360, height = 2000) {
            showEvent(CalendarFixture.dentist)
            openOverflow()

            onNode(sendToChatItem).performClick()

            waitUntil(timeoutMillis = 5_000) { sendToChat.openedOn.isNotEmpty() }
            assertEquals(listOf(ActionItem(StoredLink(ModuleKeys.CALENDAR, "dentist"), "Dentist")), sendToChat.openedOn)
        }

    @Test
    fun aPrivateEventIsNotOfferedToChat() =
        runDesktopComposeUiTest(width = 360, height = 2000) {
            showEvent(CalendarFixture.dentist.copy(private = true))
            openOverflow()

            onNode(hasTestTag("event-share")).assertExists()
            onNode(sendToChatItem).assertDoesNotExist()
        }

    @Test
    fun whileChatIsOffNoEventIsOfferedToIt() =
        runDesktopComposeUiTest(width = 360, height = 2000) {
            showEvent(CalendarFixture.dentist, router = fakeItemActionRouter(sendToChat, chatOn = false))

            // A shared event offers nothing else there, so the overflow goes with it.
            onNode(hasTestTag("event-more")).assertDoesNotExist()
        }

    @Test
    fun offlineSendToChatIsOffAndSaysWhy() =
        runDesktopComposeUiTest(width = 360, height = 2000) {
            val offline = FakeNetworkMonitor().apply { network.value = null }
            showEvent(CalendarFixture.dentist, router = fakeItemActionRouter(sendToChat, network = offline))
            openOverflow()

            onNode(sendToChatItem).assertIsNotEnabled()
            onNode(hasText("Needs a connection")).assertExists()
        }

    private object NoMaps : MapsLauncher {
        override fun openPlace(place: String): Boolean = false
    }
}
