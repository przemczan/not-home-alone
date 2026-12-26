package com.nothomealone.tasks

import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.calendar.FakeMembersRepository
import com.nothomealone.justsayit.SuggestedThingHost
import com.nothomealone.modules.SuggestedPerson
import com.nothomealone.modules.Suggestion
import com.nothomealone.tasks.FakeTasksRepository.Call
import com.nothomealone.tasks.data.NewTask
import com.nothomealone.tasks.data.TaskCategory
import com.nothomealone.tasks.data.TaskPriority
import com.nothomealone.tasks.ui.justsayit.TaskSuggestionSlot
import com.nothomealone.waitFor
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.runBlocking
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalTime
import kotlinx.datetime.TimeZone
import java.io.IOException
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlin.time.Clock
import kotlin.time.Instant

/** A task "Just say it" suggests: whom it goes to, and what happens when the server doesn't answer. */
@OptIn(ExperimentalTestApi::class)
class TaskSuggestionSlotTest {
    private val repository = FakeTasksRepository()
    private val clock =
        object : Clock {
            override fun now(): Instant = Instant.parse("2026-12-21T12:00:00Z")
        }
    private val slot =
        TaskSuggestionSlot(repository, FakeMembersRepository(TasksStates.members), flowOf(taskViewer()), flowOf(TimeZone.UTC), clock)

    @Test
    fun aTaskForSomeoneWithADueDayIsAddedAsSuggested() =
        runComposeUiTest {
            val due = LocalDate(2026, 12, 28)
            val host = hostOf(task(SuggestedPerson("Ola", OTHER), due, LocalTime(17, 0)))
            waitUntil { host.look?.supporting == "For Ola · due 28 Dec, 17:00" }
            assertNull(assertNotNull(host.look).choice)

            assertTrue(runBlocking { host.thing.add() })
            assertEquals(listOf<Call>(Call.Create(newTask(OTHER, due, LocalTime(17, 0)))), repository.calls)
        }

    @Test
    fun anUnknownPersonMustBeChosenBeforeItIsAdded() =
        runComposeUiTest {
            val host = hostOf(task(SuggestedPerson("Kasia", null)))
            waitUntil { host.look?.choice != null }
            assertEquals("“Kasia” isn't in your family here. Who is it for?", host.look?.choice?.question)
            assertNull(assertNotNull(host.look).supporting)
            assertFalse(runBlocking { host.thing.add() })

            host.open = SuggestedThingHost.Panel.Choose
            waitFor(hasText("Ola"))
            onNodeWithText("Ola").performClick()
            onNodeWithText("Give it to Ola").performClick()
            waitUntil { host.look?.supporting == "For Ola" }

            assertTrue(runBlocking { host.thing.add() })
            assertEquals(listOf<Call>(Call.Create(newTask(OTHER))), repository.calls)
        }

    @Test
    fun aMemberWhoMayNotHaveTasksIsNotSaidToBeAStranger() =
        runComposeUiTest {
            val host = hostOf(task(SuggestedPerson("tómek", null)))
            waitUntil { host.look?.choice?.question == "“tómek” can't be chosen for this. Who is it for?" }
        }

    @Test
    fun withNoAnswerItSaysTheTaskMayBeThereAlready() =
        runComposeUiTest {
            val host = hostOf(task(person = null))
            waitUntil { host.look?.supporting == "For anyone" }
            repository.failure = IOException("No answer")

            assertFalse(runBlocking { host.thing.add() })
            waitUntil {
                host.look?.failure == "The server didn't answer, so this may be added already. Check before you try again."
            }
        }

    private fun task(
        person: SuggestedPerson?,
        dueDate: LocalDate? = null,
        dueTime: LocalTime? = null,
    ) = Suggestion.Task("Water the plants", dueDate, dueTime, person)

    private fun newTask(
        assigneeId: String,
        dueDate: LocalDate? = null,
        dueTime: LocalTime? = null,
    ) = NewTask(
        title = "Water the plants",
        description = "",
        category = TaskCategory.Other,
        priority = TaskPriority.Medium,
        assigneeId = assigneeId,
        private = false,
        dueDate = dueDate,
        dueTime = dueTime,
        checklist = emptyList(),
        repeat = null,
        points = null,
    )

    private fun ComposeUiTest.hostOf(suggestion: Suggestion): SuggestedThingHost {
        val host = SuggestedThingHost(assertNotNull(slot.suggestedOf(suggestion)))
        setContent { host.Content() }
        return host
    }
}
