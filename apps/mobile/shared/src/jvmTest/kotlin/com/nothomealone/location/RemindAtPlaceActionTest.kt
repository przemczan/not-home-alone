package com.nothomealone.location

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.runComposeUiTest
import com.nothomealone.chat.FakeShellNavigator
import com.nothomealone.data.cache.LoadState
import com.nothomealone.links.StoredLink
import com.nothomealone.location.data.ReminderNotWorking
import com.nothomealone.location.data.ReminderProblem
import com.nothomealone.location.phone.SendingWithoutSharing
import com.nothomealone.location.reminders.FakeRemindersRepository
import com.nothomealone.location.reminders.RemindAtPlaceAction
import com.nothomealone.location.reminders.ReminderFamily
import com.nothomealone.location.reminders.annaOff
import com.nothomealone.location.reminders.annasLocation
import com.nothomealone.location.setup.FakePhoneSetup
import com.nothomealone.location.setup.PhoneReadiness
import com.nothomealone.location.turnon.TurnOnFor
import com.nothomealone.location.turnon.TurnOnModels
import com.nothomealone.location.turnon.TurnOnViewModel
import com.nothomealone.modules.ActionItem
import com.nothomealone.modules.ItemActionSheetHost
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.waitFor
import kotlinx.coroutines.flow.flowOf
import org.koin.compose.KoinIsolatedContext
import org.koin.core.module.dsl.viewModel
import org.koin.dsl.koinApplication
import org.koin.dsl.module
import kotlin.test.AfterTest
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
    private val locationRepository = FakeLocationRepository()
    private val phone = FakePhoneSetup()
    private var family =
        ReminderFamily(
            meId = LocationStates.anna.id,
            canEdit = true,
            places = listOf(LocationStates.school),
            onMap = emptyList(),
            members = listOf(LocationStates.anna),
            yourLocation = annasLocation(),
        )
    private val koin =
        koinApplication {
            modules(
                module {
                    viewModel {
                        val sharing = flowOf(LoadState.Content(annaOff, LocationStates.LOADED_AT))
                        TurnOnViewModel(TurnOnModels(locationRepository, sharing, flowOf(1), flowOf(null)), phone, turnedOn = {})
                    }
                },
            )
        }

    @AfterTest
    fun closeKoin() = koin.close()

    private fun switchIsOff() {
        family = family.copy(yourLocation = annaOff)
        repository.answersNotWorking = ReminderNotWorking(ReminderProblem.OwnLocationNotUsed, pausedUntil = null)
    }

    private var closed: () -> Unit = {}

    private fun ComposeUiTest.setAtSchool(until: () -> Boolean = { "closed" in events }) {
        val clock =
            object : Clock {
                override fun now(): Instant = LocationStates.NOW
            }
        val action = RemindAtPlaceAction(repository, flowOf(family), SendingWithoutSharing(canSend = true), phone, clock)
        val host =
            ItemActionSheetHost(
                item = ActionItem(StoredLink(ModuleKeys.TASKS, "t1"), "Wrap the presents"),
                navigator = navigator,
                showSnackbar = { message, _, _ -> events += message },
                onClose = {
                    events += "closed"
                    closed()
                },
            )
        setContent {
            var open by remember { mutableStateOf(true) }
            closed = { open = false }
            LocationHost { KoinIsolatedContext(koin) { if (open) action.Sheet(host) } }
        }
        waitFor(hasTestTag("reminder-form-save"))
        onNode(hasTestTag("reminder-form-where")).performScrollTo().performClick()
        waitFor(hasText(LocationStates.school.name))
        onNode(hasText(LocationStates.school.name)).performClick()
        waitForIdle()
        onNode(hasText("Use this place")).performClick()
        waitFor(hasTestTag("reminder-form-save"))
        onNode(hasTestTag("reminder-form-save")).performClick()
        waitUntil(timeoutMillis = 5_000) { until() }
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

    @Test
    fun whileTheSwitchIsOffNotNowKeepsTheReminder() =
        runComposeUiTest {
            switchIsOff()

            setAtSchool(until = { onAllNodes(hasText("Not now")).fetchSemanticsNodes().isNotEmpty() })
            onNode(hasText("\"Wrap the presents\" is set", substring = true)).assertExists()
            onNode(hasText("Not now")).performClick()
            waitUntil(timeoutMillis = 5_000) { "closed" in events }

            assertEquals(listOf("add Wrap the presents"), repository.calls)
            assertEquals(emptyList(), locationRepository.calls)
            assertEquals(emptyList(), navigator.went)
        }

    @Test
    fun aPhoneThatDoesNotAllowLocationIsAskedInTheStep() =
        runComposeUiTest {
            switchIsOff()
            phone.readiness = PhoneReadiness(location = false, background = false)

            setAtSchool()

            assertEquals(listOf("push ${LocationTurnOnRoute(TurnOnFor.Reminder("Wrap the presents"))}"), navigator.went)
        }
}
