package com.nothomealone.calendar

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
import com.nothomealone.links.StoredLink
import com.nothomealone.live.FakeNetworkMonitor
import com.nothomealone.modules.ActionItem
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.shell.itemactions.FakeSendToChat
import com.nothomealone.shell.itemactions.ItemActionRouter
import com.nothomealone.shell.itemactions.fakeItemActionRouter
import com.nothomealone.ui.components.hasRole
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals

/** The actions other modules offer among an event's options (design 10.6), such as Send to chat. */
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

    /** [event]'s options as an editor sees them, with the actions [router] offers on it. */
    private fun ComposeUiTest.showOptions(
        event: CalendarEvent,
        router: ItemActionRouter = fakeItemActionRouter(sendToChat),
    ) {
        show(EventPanelHost(event, router = router))
        openEventOptions()
    }

    @Test
    fun aRepeatingEventIsSentToChatWithTheOpenedOccurrence() =
        runDesktopComposeUiTest(width = 360, height = 1000) {
            showOptions(CalendarFixture.swimming)

            onNode(sendToChatItem).assertIsEnabled().performClick()

            waitUntil(timeoutMillis = 5_000) { sendToChat.openedOn.isNotEmpty() }
            val item = sendToChat.openedOn.single()
            assertEquals(StoredLink(ModuleKeys.CALENDAR, "swimming"), item.link)
            assertEquals("Swimming", item.title)
            assertEquals("Tuesday 22 December, 16:30–17:30", item.suggestedText)
        }

    @Test
    fun aRepeatingAllDayEventIsSentWithItsDateAlone() =
        runDesktopComposeUiTest(width = 360, height = 1000) {
            showOptions(CalendarFixture.birthday)

            onNode(sendToChatItem).performClick()

            waitUntil(timeoutMillis = 5_000) { sendToChat.openedOn.isNotEmpty() }
            assertEquals("Monday 28 December", sendToChat.openedOn.single().suggestedText)
        }

    @Test
    fun anEventThatDoesNotRepeatIsSentWithoutASuggestedText() =
        runDesktopComposeUiTest(width = 360, height = 1000) {
            showOptions(CalendarFixture.dentist)

            onNode(sendToChatItem).performClick()

            waitUntil(timeoutMillis = 5_000) { sendToChat.openedOn.isNotEmpty() }
            assertEquals(listOf(ActionItem(StoredLink(ModuleKeys.CALENDAR, "dentist"), "Dentist")), sendToChat.openedOn)
        }

    @Test
    fun aPrivateEventIsNotOfferedToChat() =
        runDesktopComposeUiTest(width = 360, height = 1000) {
            showOptions(CalendarFixture.dentist.copy(private = true))

            onNode(hasTestTag("event-share")).assertExists()
            onNode(sendToChatItem).assertDoesNotExist()
        }

    @Test
    fun whileChatIsOffNoEventIsOfferedToIt() =
        runDesktopComposeUiTest(width = 360, height = 1000) {
            showOptions(CalendarFixture.dentist, router = fakeItemActionRouter(sendToChat, chatOn = false))

            onNode(sendToChatItem).assertDoesNotExist()
        }

    @Test
    fun offlineSendToChatIsOffAndSaysWhy() =
        runDesktopComposeUiTest(width = 360, height = 1000) {
            val offline = FakeNetworkMonitor().apply { network.value = null }
            showOptions(CalendarFixture.dentist, router = fakeItemActionRouter(sendToChat, network = offline))

            onNode(sendToChatItem).assertIsNotEnabled()
            onNode(hasText("Needs a connection")).assertExists()
        }
}
