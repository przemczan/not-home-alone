package com.nothomealone.calendar.data

import com.nothomealone.auth.MemberRole
import com.nothomealone.calendar.FakeCalendarRepository
import com.nothomealone.comments.Comment
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.members.MembersRepository
import com.nothomealone.modules.ModulePermission
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** The web's event-comments.tsx, on [CalendarCommentsSource] over the fake repository, as Anna (m1), a Child. */
class CalendarCommentsSourceTest {
    private val anna = Member("m1", "Anna Nowak", "teal", null, MemberState.Active)
    private val ola = Member("m2", "Ola Nowak", "pink", null, MemberState.Active)
    private val members =
        object : MembersRepository {
            override val members: Flow<LoadState<List<Member>>> =
                MutableStateFlow(LoadState.Content(listOf(anna, ola), FakeCalendarRepository.LOADED_AT))
        }
    private val permissions =
        MutableStateFlow(CalendarPermissions(memberId = "m1", role = MemberRole.Child, isAdmin = false, permission = ModulePermission.View))

    private fun source(repository: FakeCalendarRepository = FakeCalendarRepository()) =
        CalendarCommentsSource("e1", OCCURRENCE, repository, members, permissions)

    @Test
    fun aSharedEventMentionsWhoMayTakePartButTheViewer() =
        runTest {
            assertEquals(listOf(ola), source().mentionCandidates.first())
        }

    @Test
    fun aPrivateEventMentionsNobody() =
        runTest {
            val repository = FakeCalendarRepository(event = FakeCalendarRepository.event(private = true))

            assertEquals(emptyList<Member>(), source(repository).mentionCandidates.first())
        }

    @Test
    fun nobodyIsOfferedUntilTheParticipantsLoad() =
        runTest {
            val repository = FakeCalendarRepository().apply { participantsState.value = LoadState.Loading }

            assertEquals(emptyList<Member>(), source(repository).mentionCandidates.first())
        }

    @Test
    fun commentsAreAddedAndDeletedThroughTheRepositoryAndDeletingFollowsThePermissions() =
        runTest {
            val repository = FakeCalendarRepository()
            val source = source(repository)
            val annas = Comment("c1", "m1", "Hi", FakeCalendarRepository.LOADED_AT)
            val olas = Comment("c2", "m2", "Hello", FakeCalendarRepository.LOADED_AT)

            source.add("Towels <@m2>")
            source.delete("c1")
            source.refresh()

            assertEquals(listOf("Towels <@m2>"), repository.addedComments)
            assertEquals(listOf("c1"), repository.deletedComments)
            assertEquals(listOf("comments e1 $OCCURRENCE"), repository.refreshes)
            assertTrue(source.mayDelete(annas))
            assertFalse(source.mayDelete(olas))
            permissions.value = permissions.value.copy(role = MemberRole.Parent)
            assertTrue(source.mayDelete(olas))
        }

    private companion object {
        const val OCCURRENCE = "2026-12-21T18:00"
    }
}
