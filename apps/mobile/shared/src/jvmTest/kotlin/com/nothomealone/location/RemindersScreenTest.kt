package com.nothomealone.location

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.runComposeUiTest
import com.nothomealone.data.cache.LoadState
import com.nothomealone.location.data.OwnLocationBlock
import com.nothomealone.location.data.OwnLocationForReminders
import com.nothomealone.location.data.Reminder
import com.nothomealone.location.data.ReminderGroup
import com.nothomealone.location.data.ReminderList
import com.nothomealone.location.data.ReminderNotWorking
import com.nothomealone.location.data.ReminderProblem
import com.nothomealone.location.reminders.ReminderActions
import com.nothomealone.location.reminders.ReminderFamily
import com.nothomealone.location.reminders.ReminderForm
import com.nothomealone.location.reminders.RemindersActions
import com.nothomealone.location.reminders.RemindersContent
import com.nothomealone.location.reminders.RemindersUiState
import com.nothomealone.location.reminders.annaOff
import com.nothomealone.location.reminders.annaPaused
import com.nothomealone.location.reminders.annasLocation
import com.nothomealone.location.reminders.buyMilk
import com.nothomealone.location.setup.PhoneReadiness
import com.nothomealone.location.sharing.YourSharing
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Instant

/** The reminders at a place as the member uses them: finding and adding, and what an open one offers. */
@OptIn(ExperimentalTestApi::class)
class RemindersScreenTest {
    private val events = mutableListOf<String>()
    private var form: ReminderForm? by mutableStateOf(null)
    private var reminders: List<Reminder> by mutableStateOf(emptyList())

    private fun ComposeUiTest.show(
        reminder: Reminder = buyMilk,
        phone: PhoneReadiness? = PhoneReadiness(),
        yourLocation: YourSharing = annasLocation(),
        blockedBy: OwnLocationBlock? = null,
    ) {
        val family =
            ReminderFamily(
                meId = LocationStates.anna.id,
                canEdit = true,
                places = listOf(LocationStates.school),
                onMap = emptyList(),
                members = listOf(LocationStates.anna),
                yourLocation = yourLocation,
            )
        reminders = listOf(reminder)
        setContent {
            val list = ReminderList(reminders, OwnLocationForReminders(on = true, blockedBy = blockedBy))
            LocationHost {
                RemindersContent(
                    uiState = RemindersUiState(LoadState.Content(list, LocationStates.LOADED_AT), family, canSend = phone != null),
                    form = form,
                    phone = phone,
                    now = LocationStates.NOW,
                    timeZone = TimeZone.UTC,
                    actions =
                        RemindersActions(
                            onForm = { form = it },
                            onCloseForm = { form = null },
                            onSave = { events += "save" },
                            onSaveAndTurnOn = { events += "save and turn on" },
                            onTurnOnLocation = { events += "turn on for ${it.id}" },
                            onClear = { events += "clear" },
                            reminder =
                                ReminderActions(
                                    onDelete = { events += "delete ${it.id}" },
                                    onFix = { _, fix -> events += "fix $fix" },
                                ),
                        ),
                )
            }
        }
        waitForIdle()
    }

    private fun ComposeUiTest.open() {
        onNode(hasTestTag("location-reminder-r1")).performClick()
        waitForIdle()
    }

    private fun stopped(
        reason: ReminderProblem,
        pausedUntil: Instant? = null,
    ) = buyMilk.copy(group = ReminderGroup.NotWorking, notWorking = ReminderNotWorking(reason, pausedUntil))

    @Test
    fun whatIsTypedStartsANewReminder() =
        runComposeUiTest {
            show()
            onNode(hasSetTextAction()).performTextInput("batt")
            waitForIdle()
            onNode(hasText("Add “batt”")).performClick()
            waitForIdle()
            assertEquals("batt", form?.text?.text.toString())
            onNode(hasTestTag("reminder-form-save")).assertExists()
        }

    @Test
    fun aReminderIsDeletedFromItsOptions() =
        runComposeUiTest {
            show()
            open()
            onNode(hasText("Edit the reminder")).assertExists()
            onNode(hasContentDescription("More options")).performClick()
            waitForIdle()
            onNode(hasText("Delete the reminder")).performClick()
            waitForIdle()
            assertEquals(listOf("delete r1"), events)
        }

    @Test
    fun oneDeletedElsewhereWhileItIsOpenSaysSoAndTheDockWorksAgain() =
        runComposeUiTest {
            show()
            open()
            reminders = listOf(buyMilk.copy(id = "r2"))
            waitForIdle()
            onNode(hasText("Close")).performClick()
            waitForIdle()
            onNode(hasContentDescription("More options")).performClick()
            waitForIdle()
            onNode(hasTestTag("location-own-reminders-switch")).assertExists()
        }

    /** The switch is offered on the phone that lacks it; another phone's can't be put right from here. */
    @Test
    fun thePhonesLocationIsFixedOnlyWhereItIsOff() {
        runComposeUiTest {
            show(stopped(ReminderProblem.PhoneLocationOff), PhoneReadiness(locationOn = false))
            onNode(hasText("See what to fix")).performClick()
            waitForIdle()
            onNode(hasText("Turn on location")).performClick()
            waitForIdle()
            assertEquals(listOf("fix TurnOnLocation"), events)
        }
        runComposeUiTest {
            show(stopped(ReminderProblem.PhoneLocationOff), phone = null)
            onNode(hasText("See what to fix")).assertDoesNotExist()
            open()
            onNode(hasText("Edit the reminder")).assertExists()
        }
    }

    @Test
    fun whileTheSwitchIsOffTheListSaysWhatWaitsAndTurnsItOn() =
        runComposeUiTest {
            show(stopped(ReminderProblem.OwnLocationNotUsed), yourLocation = annaOff)
            onNode(hasText("1 waits for your location")).assertExists()
            onNode(hasText("Your location is off", substring = true)).assertExists()
            onNode(hasText("Turn on location")).performClick()
            assertEquals(listOf("turn on for ${buyMilk.id}"), events)

            onNode(hasContentDescription("More options")).performClick()
            waitForIdle()
            onNode(hasTestTag("location-own-reminders-switch")).assertDoesNotExist()
        }

    @Test
    fun aSharedDeviceOnlySaysWhatWaits() =
        runComposeUiTest {
            show(stopped(ReminderProblem.OwnLocationNotUsed), yourLocation = annaOff, blockedBy = OwnLocationBlock.SharedDevice)
            onNode(hasText("1 waits for your location")).assertExists()
            onNode(hasText("Turn on location")).assertDoesNotExist()
            open()
            onNode(hasText("Edit the reminder")).assertExists()
            form = ReminderForm()
            waitForIdle()
            onNode(hasText("Set it, and choose next", substring = true)).assertDoesNotExist()
        }

    @Test
    fun duringAPauseTheFormSaysWhenItWorksAndCanTurnLocationOnNow() =
        runComposeUiTest {
            show(stopped(ReminderProblem.OwnLocationNotUsed, annaPaused.pausedUntil), yourLocation = annaPaused)
            onNode(hasText("Paused until 18:00", substring = true)).assertExists()
            form = ReminderForm()
            waitForIdle()
            onNode(hasText("The reminder works after that.", substring = true)).assertExists()
            onNode(hasText("Turn on now", substring = true)).performScrollTo().performClick()
            assertEquals(listOf("save and turn on"), events)
        }

    @Test
    fun thoseThatCameAreClearedTogether() =
        runComposeUiTest {
            show(buyMilk.copy(group = ReminderGroup.Came, lastCameAt = LocationStates.NOW))
            onNode(hasText("Clear")).performClick()
            assertEquals(listOf("clear"), events)
        }
}
