package com.nothomealone.tasks

import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.tasks.data.TaskStatus
import com.nothomealone.tasks.ui.TaskNotice
import com.nothomealone.tasks.ui.taskNoticeText
import com.nothomealone.tasks.ui.todayDueText
import com.nothomealone.text.ResourceText
import com.nothomealone.text.resolve
import io.ktor.http.Headers
import kotlinx.coroutines.test.runTest
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalTime
import org.jetbrains.compose.resources.getSystemResourceEnvironment
import java.util.Locale
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** The tasks' words: the snackbars of design 11.11 and when a task is due, in English and Polish. */
class TaskTextTest {
    private val systemLocale = Locale.getDefault()

    @AfterTest
    fun restoreTheLocale() {
        Locale.setDefault(systemLocale)
    }

    private suspend fun ResourceText.inLanguage(language: String): String {
        Locale.setDefault(Locale.forLanguageTag(language))
        return resolve(getSystemResourceEnvironment())
    }

    private val today = LocalDate(2026, 12, 21)
    private val done = task(status = TaskStatus.Done)

    @Test
    fun aTaskMarkedDoneSaysSo() =
        runTest {
            assertEquals("“Take the bins out” is done.", taskNoticeText(TaskNotice.Done(done, offersUndo = true)).inLanguage("en"))
            assertEquals(
                "Zadanie „Take the bins out” jest zrobione.",
                taskNoticeText(TaskNotice.Done(done, offersUndo = true)).inLanguage("pl"),
            )
        }

    @Test
    fun aRepeatingTaskSaysItsNextCopyIsOnTheListWithItsDueDateOnceLoaded() =
        runTest {
            val next = task(id = "t2", dueDate = LocalDate(2026, 12, 28), dueTime = LocalTime(18, 0))

            assertEquals(
                "“Take the bins out” is done. The next one is on the list. Due 28 Dec 2026 at 18:00.",
                taskNoticeText(TaskNotice.Done(done, offersUndo = true, madeNextCopy = true, nextCopy = next)).inLanguage("en"),
            )
            assertEquals(
                "“Take the bins out” is done. The next one is on the list.",
                taskNoticeText(TaskNotice.Done(done, offersUndo = true, madeNextCopy = true)).inLanguage("en"),
            )
        }

    @Test
    fun aChildsTaskWaitingForApprovalSaysSo() =
        runTest {
            val waiting = task(status = TaskStatus.WaitingForApproval)

            assertEquals(
                "Take the bins out marked done. It waits for a Parent's approval.",
                taskNoticeText(TaskNotice.Done(waiting, offersUndo = true)).inLanguage("en"),
            )
        }

    @Test
    fun anUndoThatKeptTheNextCopySaysWhy() =
        runTest {
            assertEquals(
                "The next one was kept. Someone changed it, so it stays on the list.",
                taskNoticeText(TaskNotice.NextCopyKept).inLanguage("en"),
            )
        }

    @Test
    fun aFailureSaysWhyInTheWebsWords() =
        runTest {
            val changed = ApiProblemException(ApiProblem("/problems/task-state-changed", "Changed", 409), Headers.Empty)
            val forbidden = ApiProblemException(ApiProblem("/problems/forbidden", "Forbidden", 403), Headers.Empty)

            assertEquals(
                "The task changed in the meantime, so this wasn't done. It now shows as it is.",
                taskNoticeText(TaskNotice.Failed(changed)).inLanguage("en"),
            )
            assertEquals("Only a Parent can do that.", taskNoticeText(TaskNotice.Failed(forbidden)).inLanguage("en"))
        }

    @Test
    fun todaySaysOverdueOrTheTime() =
        runTest {
            assertEquals("Overdue · 13 Dec", todayDueText(task(dueDate = LocalDate(2026, 12, 13)), today)!!.inLanguage("en"))
            assertEquals("18:00", todayDueText(task(dueDate = today, dueTime = LocalTime(18, 0)), today)!!.inLanguage("en"))
            assertNull(todayDueText(task(dueDate = today), today))
            assertEquals("Po terminie · 13 gru", todayDueText(task(dueDate = LocalDate(2026, 12, 13)), today)!!.inLanguage("pl"))
        }
}
