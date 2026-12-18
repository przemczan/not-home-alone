package com.nothomealone.tasks.data

import app.cash.turbine.test
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.api.FieldChange
import com.nothomealone.data.cache.LoadState
import com.nothomealone.repeat.Repeat
import com.nothomealone.repeat.RepeatEnd
import io.ktor.http.ContentType
import io.ktor.http.HttpMethod
import kotlinx.coroutines.test.runTest
import kotlinx.datetime.DayOfWeek
import kotlinx.datetime.LocalDate
import kotlinx.datetime.LocalTime
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertTrue
import kotlin.time.Instant

class ApiTasksRepositoryTest {
    private val server = TasksServer()
    private val repository = server.repository

    @Test
    fun aTaskMapsEveryField() =
        runTest {
            repository.task("t1").test {
                assertIs<LoadState.Loading>(awaitItem())
                val task = assertIs<LoadState.Content<Task>>(awaitItem()).data

                assertEquals(
                    Task(
                        id = "t1",
                        title = "Take the bins out",
                        description = "Both bins",
                        category = TaskCategory.Cleaning,
                        priority = TaskPriority.High,
                        assigneeId = "m1",
                        private = false,
                        ownerId = "m2",
                        dueDate = LocalDate(2026, 12, 21),
                        dueTime = LocalTime(18, 0),
                        points = 5,
                        status = TaskStatus.Open,
                        doneBy = null,
                        doneAt = null,
                        pointsMemberId = null,
                        pointsAdded = 0,
                        approvedBy = null,
                        approvedAt = null,
                        sentBack = null,
                        createdAt = Instant.parse("2026-12-01T10:00:00Z"),
                        checklist = listOf(ChecklistStep("s1", "Paper", true), ChecklistStep("s2", "Glass", false)),
                        repeat = Repeat.Weekly(1, setOf(DayOfWeek.MONDAY), RepeatEnd.Never),
                        seriesId = "series-1",
                    ),
                    task,
                )
            }
            assertEquals("/api/v1/tasks/t1", server.lastRequest.url.encodedPath)
        }

    @Test
    fun anOpenViewLoadsEveryTaskAtOnce() =
        runTest {
            repository.tasks(TaskView.Mine).test {
                assertIs<LoadState.Loading>(awaitItem())
                val list = assertIs<LoadState.Content<TaskList>>(awaitItem()).data

                assertEquals(listOf("t1", "t2"), list.tasks.map { it.id })
                assertFalse(list.hasMore)
            }
            assertEquals("mine", server.lastRequest.url.parameters["view"])
            assertEquals(null, server.lastRequest.url.parameters["cursor"])
        }

    @Test
    fun completedLoadsItsNextPageOntoTheOnesLoaded() =
        runTest {
            repository.tasks(TaskView.Completed).test {
                assertIs<LoadState.Loading>(awaitItem())
                val first = assertIs<LoadState.Content<TaskList>>(awaitItem()).data
                assertEquals(listOf("t1", "t2"), first.tasks.map { it.id })
                assertTrue(first.hasMore)

                repository.loadMoreCompleted()

                val both = assertIs<LoadState.Content<TaskList>>(awaitItem()).data
                assertEquals(listOf("t1", "t2", "t3"), both.tasks.map { it.id })
                assertFalse(both.hasMore)
                assertEquals("page-2", server.lastRequest.url.parameters["cursor"])
                assertEquals("completed", server.lastRequest.url.parameters["view"])

                // The last page loaded, there is none to ask for.
                val asked = server.requests.size
                repository.loadMoreCompleted()
                assertEquals(asked, server.requests.size)

                // Refreshing loads again from the first page as many pages as were loaded.
                repository.refreshTasks(TaskView.Completed)
                val again = assertIs<LoadState.Content<TaskList>>(awaitItem()).data
                assertEquals(listOf("t1", "t2", "t3"), again.tasks.map { it.id })
                assertFalse(again.hasMore)
                assertEquals(listOf(null, "page-2"), server.requests.takeLast(2).map { (request) -> request.url.parameters["cursor"] })
            }
        }

    @Test
    fun changingSendsOnlyWhatChangedWithClearedFieldsAsNull() =
        runTest {
            val changes =
                TaskChanges(
                    title = "Take the bins out tonight",
                    assigneeId = FieldChange(null),
                    dueDate = FieldChange(LocalDate(2026, 12, 22)),
                    dueTime = FieldChange(null),
                    repeat = FieldChange(null),
                )

            val changed = repository.changeTask("t1", changes)

            assertEquals(HttpMethod.Patch, server.lastRequest.method)
            assertEquals("/api/v1/tasks/t1", server.lastRequest.url.encodedPath)
            assertEquals(
                ContentType.Application.Json,
                server.lastRequest.body.contentType
                    ?.withoutParameters(),
            )
            // Points a Parent set are left out, so they stay.
            assertJson(
                """{"title":"Take the bins out tonight","assigneeId":null,"dueDate":"2026-12-22","dueTime":null,"repeat":null}""",
                server.lastBody,
            )
            assertEquals("t1", changed.id)
        }

    @Test
    fun changingSendsTheNewRepeatChecklistTimeAndAssignee() =
        runTest {
            val changes =
                TaskChanges(
                    category = TaskCategory.PetCare,
                    assigneeId = FieldChange("m2"),
                    dueTime = FieldChange(LocalTime(7, 5)),
                    checklist = listOf(ChecklistStepChange("s1", "Paper"), ChecklistStepChange(null, "Cans")),
                    repeat = FieldChange(Repeat.Monthly(2, 31, RepeatEnd.After(3))),
                    points = 10,
                )

            repository.changeTask("t1", changes)

            assertJson(
                """{"category":"pet-care","assigneeId":"m2","dueTime":"07:05",""" +
                    """"checklist":[{"text":"Paper","id":"s1"},{"text":"Cans"}],""" +
                    """"repeat":{"unit":"month","interval":2,"dayOfMonth":31,"ends":{"kind":"after","times":3}},"points":10}""",
                server.lastBody,
            )
        }

    @Test
    fun aNewTaskSendsItsFieldsAndNoPointsUnlessSet() =
        runTest {
            repository.createTask(newTask)

            assertEquals(HttpMethod.Post, server.lastRequest.method)
            assertEquals("/api/v1/tasks", server.lastRequest.url.encodedPath)
            assertJson(
                """{"title":"Feed the cat","description":"","category":"pet-care","priority":"low","assigneeId":"m2",""" +
                    """"private":false,"dueDate":"2026-12-21","dueTime":"18:30","checklist":[{"text":"Food"},{"text":"Water"}],""" +
                    """"repeat":{"unit":"day","interval":1,"ends":{"kind":"on","date":"2027-01-31"}}}""",
                server.lastBody,
            )
        }

    @Test
    fun aRefusedAssigneeBecomesItsFormError() =
        runTest {
            server.problem = problem("/problems/assignee-not-allowed")

            val refused = assertFailsWith<TaskFormException> { repository.changeTask("t1", TaskChanges(assigneeId = FieldChange("m9"))) }
            val refusedNew = assertFailsWith<TaskFormException> { repository.createTask(newTask) }

            assertEquals(TaskFormError.AssigneeNotAllowed, refused.error)
            assertEquals(TaskFormError.AssigneeNotAllowed, refusedNew.error)
        }

    @Test
    fun anotherProblemStaysAsItIs() =
        runTest {
            server.problem = problem("/problems/validation-failed")

            assertFailsWith<ApiProblemException> { repository.createTask(newTask) }
        }

    @Test
    fun deletingSendsTheScopeInTheQuery() =
        runTest {
            repository.deleteTask("t1", DeleteScope.Series)
            val series = server.lastRequest
            repository.deleteTask("t2", null)
            val single = server.lastRequest

            assertEquals(HttpMethod.Delete, series.method)
            assertEquals("/api/v1/tasks/t1", series.url.encodedPath)
            assertEquals("series", series.url.parameters["scope"])
            assertEquals(emptySet(), single.url.parameters.names())
        }

    @Test
    fun aChangeLoadsTheViewsAgainAndKeepsTheAnswerAsItsTask() =
        runTest {
            repository.tasks(TaskView.All).test {
                assertIs<LoadState.Loading>(awaitItem())
                assertIs<LoadState.Content<*>>(awaitItem())

                repository.tickChecklistStep("t1", "s2")

                assertIs<LoadState.Content<*>>(awaitItem())
            }
            val tick = server.requests[1].first
            assertEquals("/api/v1/tasks/t1/checklist/s2/ticked", tick.url.encodedPath)
            assertEquals(HttpMethod.Put, tick.method)
            assertEquals(2, server.requests.count { (request) -> request.url.encodedPath == "/api/v1/tasks" })

            repository.task("t1").test {
                assertEquals("Take the bins out", assertIs<LoadState.Content<Task>>(awaitItem()).data.title)
            }
            assertEquals(0, server.requests.count { (request) -> request.url.encodedPath == "/api/v1/tasks/t1" })
        }

    @Test
    fun markingDoneAndUndoingAnswerTheTaskAndItsNextCopy() =
        runTest {
            val marked = repository.markTaskDone("t1")
            assertEquals(HttpMethod.Put, server.lastRequest.method)
            val undone = repository.undoTaskDone("t1")
            assertEquals(HttpMethod.Delete, server.lastRequest.method)

            assertEquals(TaskStatus.Done, marked.task.status)
            assertEquals("t2", marked.nextTaskId)
            assertEquals(NextTaskOutcome.Removed, undone.nextTask)
        }

    @Test
    fun approvingPostsToTheTasksApproveAndAnswersTheTask() =
        runTest {
            val approved = repository.approveTask("t1")

            assertEquals(HttpMethod.Post, server.lastRequest.method)
            assertEquals("/api/v1/tasks/t1/approve", server.lastRequest.url.encodedPath)
            assertEquals("t1", approved.id)
        }

    @Test
    fun sendingBackPostsTheReason() =
        runTest {
            val sent = repository.sendBackTask("t1", "The bed isn't made.")

            assertEquals(HttpMethod.Post, server.lastRequest.method)
            assertEquals("/api/v1/tasks/t1/send-back", server.lastRequest.url.encodedPath)
            assertJson("""{"reason":"The bed isn't made."}""", server.lastBody)
            assertEquals("t1", sent.id)
        }

    @Test
    fun approvingATaskNoLongerWaitingThrowsItsProblem() =
        runTest {
            server.problem = problem("/problems/task-state-changed")

            val approve = assertFailsWith<ApiProblemException> { repository.approveTask("t1") }
            val sendBack = assertFailsWith<ApiProblemException> { repository.sendBackTask("t1", "No") }

            assertEquals("/problems/task-state-changed", approve.problem.type)
            assertEquals("/problems/task-state-changed", sendBack.problem.type)
        }

    @Test
    fun approvingLoadsTheViewsAgain() =
        runTest {
            repository.tasks(TaskView.All).test {
                assertIs<LoadState.Loading>(awaitItem())
                assertIs<LoadState.Content<*>>(awaitItem())

                repository.approveTask("t1")

                assertIs<LoadState.Content<*>>(awaitItem())
            }
        }

    @Test
    fun pointsWhileRewardsIsOffBecomeTheirFormError() =
        runTest {
            server.problem = """{"type":"/problems/points-need-rewards","title":"Points need Rewards","status":409}"""

            val refused = assertFailsWith<TaskFormException> { repository.changeTask("t1", TaskChanges(points = 5)) }
            val refusedNew = assertFailsWith<TaskFormException> { repository.createTask(newTask.copy(points = 5)) }

            assertEquals(TaskFormError.PointsNeedRewards, refused.error)
            assertEquals(TaskFormError.PointsNeedRewards, refusedNew.error)
        }

    @Test
    fun aNewTasksPointsAreSentWhenSet() =
        runTest {
            repository.createTask(newTask.copy(points = 5))

            assertEquals(JsonPrimitive(5), Json.parseToJsonElement(server.lastBody).jsonObject["points"])
        }

    @Test
    fun theReminderSettingReadsAndSendsItsTimeAsHoursAndMinutes() =
        runTest {
            repository.reminderSetting.test {
                assertIs<LoadState.Loading>(awaitItem())
                assertEquals(TaskReminderSetting(LocalTime(7, 30), 15), assertIs<LoadState.Content<TaskReminderSetting>>(awaitItem()).data)
            }

            repository.setReminderSetting(TaskReminderSetting(LocalTime(8, 0), 60))

            assertEquals(HttpMethod.Put, server.lastRequest.method)
            assertJson("""{"dayTime":"08:00","minutesBefore":60}""", server.lastBody)
        }

    @Test
    fun commentsMapAndAddingOneLoadsThemAgain() =
        runTest {
            repository.comments("t1").test {
                assertIs<LoadState.Loading>(awaitItem())
                val comments = assertIs<LoadState.Content<List<com.nothomealone.comments.Comment>>>(awaitItem()).data
                assertEquals(listOf("Done <@m1>?"), comments.map { it.body })

                repository.addComment("t1", "Yes")

                assertIs<LoadState.Content<*>>(awaitItem())
            }
            assertJson("""{"body":"Yes"}""", server.requests[1].second)
            assertEquals(2, server.requests.count { (request) -> request.method == HttpMethod.Get })
        }

    private fun assertJson(
        expected: String,
        actual: String,
    ) = assertEquals(Json.parseToJsonElement(expected), Json.parseToJsonElement(actual))

    private fun problem(type: String): String = """{"type":"$type","title":"Refused","status":400}"""

    private companion object {
        val newTask =
            NewTask(
                title = "Feed the cat",
                description = "",
                category = TaskCategory.PetCare,
                priority = TaskPriority.Low,
                assigneeId = "m2",
                private = false,
                dueDate = LocalDate(2026, 12, 21),
                dueTime = LocalTime(18, 30),
                checklist = listOf("Food", "Water"),
                repeat = Repeat.Daily(1, RepeatEnd.On(LocalDate(2027, 1, 31))),
            )
    }
}
