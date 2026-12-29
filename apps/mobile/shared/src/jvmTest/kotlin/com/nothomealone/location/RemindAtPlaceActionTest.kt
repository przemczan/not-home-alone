package com.nothomealone.location

import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.runComposeUiTest
import com.nothomealone.chat.FakeShellNavigator
import com.nothomealone.links.StoredLink
import com.nothomealone.location.data.ReminderNotWorking
import com.nothomealone.location.data.ReminderProblem
import com.nothomealone.location.phone.SendingWithoutSharing
import com.nothomealone.location.reminders.FakeRemindersRepository
import com.nothomealone.location.reminders.RemindAtPlaceAction
import com.nothomealone.location.reminders.ReminderFamily
import com.nothomealone.modules.ActionItem
import com.nothomealone.modules.ItemActionSheetHost
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.waitFor
import kotlinx.coroutines.flow.flowOf
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Clock
import kotlin.time.Instant

/** "Remind me at a place" chosen on Anna's task, through its [RemindAtPlaceAction]. */
@OptIn(ExperimentalTestApi::class)
class RemindAtPlaceActionTest {
    private val repository = FakeRemindersRepository()
    private val navigator = FakeShellNavigator()
    private val events = mutableListOf<String>()
    private val family =
        ReminderFamily(
            meId = LocationStates.anna.id,
            canEdit = true,
            places = listOf(LocationStates.school),
            onMap = emptyList(),
            members = listOf(LocationStates.anna),
        )

    private fun ComposeUiTest.setAtSchool() {
        val clock =
            object : Clock {
                override fun now(): Instant = LocationStates.NOW
            }
        val action = RemindAtPlaceAction(repository, flowOf(family), SendingWithoutSharing(canSend = true), clock)
        val host =
            ItemActionSheetHost(
                item = ActionItem(StoredLink(ModuleKeys.TASKS, "t1"), "Wrap the presents"),
                navigator = navigator,
                showSnackbar = { message, _, _ -> events += message },
                onClose = { events += "closed" },
            )
        setContent { LocationHost { action.Sheet(host) } }
        waitFor(hasTestTag("reminder-form-save"))
        onNode(hasTestTag("reminder-form-where")).performScrollTo().performClick()
        waitFor(hasText(LocationStates.school.name))
        onNode(hasText(LocationStates.school.name)).performClick()
        waitForIdle()
        onNode(hasText("Use this place")).performClick()
        waitFor(hasTestTag("reminder-form-save"))
        onNode(hasTestTag("reminder-form-save")).performClick()
        waitUntil(timeoutMillis = 5_000) { "closed" in events }
    }

    @Test
    fun itSetsAReminderOfTheItemAndSaysSo() =
        runComposeUiTest {
            setAtSchool()

            assertEquals(listOf("add Wrap the presents"), repository.calls)
            assertEquals(listOf("Reminder set", "closed"), events)
            assertEquals(emptyList(), navigator.went)
        }

    @Test
    fun oneThatNeedsTheMembersLocationOffersToUseIt() =
        runComposeUiTest {
            repository.answersNotWorking = ReminderNotWorking(ReminderProblem.OwnLocationNotUsed, pausedUntil = null)

            setAtSchool()

            assertEquals(listOf("closed"), events)
            assertEquals(listOf("push ${LocationSetupRoute(ownReminders = true, offer = true)}"), navigator.went)
        }
}
