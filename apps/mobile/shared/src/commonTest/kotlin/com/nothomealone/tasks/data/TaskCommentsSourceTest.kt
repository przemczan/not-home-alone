package com.nothomealone.tasks.data

import com.nothomealone.auth.MemberRole
import com.nothomealone.comments.Comment
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.members.MembersRepository
import com.nothomealone.tasks.FakeTasksRepository
import com.nothomealone.tasks.ME
import com.nothomealone.tasks.OTHER
import com.nothomealone.tasks.task
import com.nothomealone.tasks.taskViewer
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class TaskCommentsSourceTest {
    private val anna = Member(ME, "Anna Nowak", "teal", null, MemberState.Active)
    private val ola = Member(OTHER, "Ola Nowak", "pink", null, MemberState.Active)
    private val members =
        object : MembersRepository {
            override val members: Flow<LoadState<List<Member>>> =
                MutableStateFlow(LoadState.Content(listOf(anna, ola), FakeTasksRepository.LOADED_AT))
        }
    private val viewer = MutableStateFlow(taskViewer())

    @Test
    fun aSharedTaskMentionsItsAssigneesButTheViewer() =
        runTest {
            val source = TaskCommentsSource("t1", FakeTasksRepository(listOf(task())), members, viewer)

            assertEquals(listOf(ola), source.mentionCandidates.first())
        }

    @Test
    fun aPrivateTaskMentionsNobody() =
        runTest {
            val source = TaskCommentsSource("t1", FakeTasksRepository(listOf(task(private = true, ownerId = ME))), members, viewer)

            assertEquals(emptyList<Member>(), source.mentionCandidates.first())
        }

    @Test
    fun commentsAreAddedAndDeletedThroughTheRepositoryAndDeletingFollowsTheViewer() =
        runTest {
            val repository = FakeTasksRepository(listOf(task()))
            val source = TaskCommentsSource("t1", repository, members, viewer)
            val olas = Comment("c0", OTHER, "Hi", FakeTasksRepository.LOADED_AT)

            source.add("Done <@m2>")

            assertEquals(listOf<FakeTasksRepository.Call>(FakeTasksRepository.Call.AddComment("t1", "Done <@m2>")), repository.calls)
            assertTrue(source.mayDelete((source.comments.first() as LoadState.Content).data.single()))
            assertFalse(source.mayDelete(olas))
            viewer.value = taskViewer(role = MemberRole.Parent)
            assertTrue(source.mayDelete(olas))
        }
}
