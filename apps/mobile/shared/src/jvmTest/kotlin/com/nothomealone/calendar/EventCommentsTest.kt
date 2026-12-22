package com.nothomealone.calendar

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.auth.MemberRole
import com.nothomealone.calendar.data.CalendarPermissions
import com.nothomealone.comments.Comment
import com.nothomealone.comments.CommentProblems
import com.nothomealone.comments.commentRowTag
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.modules.ModulePermission
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.mentions.mentionRowTag
import com.nothomealone.ui.mentions.mentionToken
import com.nothomealone.waitFor
import io.ktor.http.Headers
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Instant

/** An event's comments (design 10.6 › Comments) as a panel over it: Swimming's 22 December occurrence. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class EventCommentsTest {
    @BeforeTest
    fun setMain() {
        // The view models' changes apply at once on the test's thread.
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    /** Tomek's comment, a Child's. */
    private val tomeks = Comment("c1", "m2", "Who takes the towels?", Instant.parse("2026-12-21T09:00:00Z"))
    private val field = hasSetTextAction() and hasContentDescription("Write a comment")
    private val send = hasContentDescription("Add the comment") and hasRole(Role.Button)

    /** Swimming's comments, opened from its panel, as the member of [permissions]. */
    private fun thread(
        permissions: CalendarPermissions,
        block: ComposeUiTest.(FakeCalendarRepository) -> Unit,
    ) = runDesktopComposeUiTest(width = 360, height = 1000) {
        val repository =
            CalendarFixture.repository().apply {
                commentsState.value = LoadState.Content(listOf(tomeks), FakeCalendarRepository.LOADED_AT)
            }
        show(EventPanelHost(permissions = permissions, repository = repository))
        onNode((hasContentDescription("Comments") or hasText("Comments · 1")) and hasRole(Role.Button)).performClick()
        waitFor(hasText("Swimming · 1"))
        waitForIdle()
        block(repository)
    }

    private fun mayDelete(
        permissions: CalendarPermissions,
        expected: Boolean,
    ) = thread(permissions) {
        onNode(hasTestTag(commentRowTag(tomeks.id))).performClick()
        waitFor(hasText("Copy the text"))
        assertEquals(expected, onAllNodes(hasTestTag("comment-delete")).fetchSemanticsNodes().isNotEmpty())
    }

    @Test
    fun aParentMayDeleteAnyonesComment() = mayDelete(viewer(id = "m1", role = MemberRole.Parent), expected = true)

    @Test
    fun anAdminMayDeleteAnyonesComment() = mayDelete(viewer(id = "m3", isAdmin = true), expected = true)

    @Test
    fun anyoneElseMayNotEvenWithEdit() = mayDelete(viewer(id = "m3", permission = ModulePermission.Edit), expected = false)

    @Test
    fun itsAuthorDeletesACommentOnceAsked() =
        thread(viewer(id = "m2")) { repository ->
            onNode(hasTestTag(commentRowTag(tomeks.id))).performClick()
            waitFor(hasTestTag("comment-delete"))
            onNode(hasTestTag("comment-delete")).performClick()
            waitFor(hasText("Delete this comment?"))
            assertEquals(emptyList(), repository.deletedComments)
            onNode(hasText("Delete the comment") and hasRole(Role.Button)).performClick()
            waitForIdle()

            assertEquals(listOf(tomeks.id), repository.deletedComments)
        }

    @Test
    fun aCommentIsSentWithWhomItMentions() =
        thread(viewer(id = "m1", role = MemberRole.Parent)) { repository ->
            onNode(field).performTextInput("@To")
            waitFor(hasTestTag(mentionRowTag("m2")))
            onNode(hasTestTag(mentionRowTag("m2"))).performClick()
            waitForIdle()
            onNode(field).performTextInput("I do")
            waitForIdle()
            onNode(send).performClick()
            waitUntil(timeoutMillis = 5_000) { repository.addedComments.isNotEmpty() }

            assertEquals(listOf("${mentionToken("m2")} I do"), repository.addedComments)
            onNode(field and hasText("I do", substring = true)).assertDoesNotExist()
        }

    @Test
    fun aCommentThatCouldNotBeSentIsBackInTheField() =
        thread(viewer(id = "m1", role = MemberRole.Parent)) { repository ->
            repository.failure =
                ApiProblemException(
                    ApiProblem(type = CommentProblems.UNKNOWN_MENTION, title = "Unknown mention", status = 422),
                    Headers.Empty,
                )
            onNode(field).performTextInput("See you at the pool")
            waitForIdle()
            onNode(send).performClick()

            waitFor(hasText("Someone you mentioned is no longer in the family. Take the mention out and send it again."))
            waitFor(field and hasText("See you at the pool"))
        }

    private fun viewer(
        id: String,
        role: MemberRole = MemberRole.Child,
        isAdmin: Boolean = false,
        permission: ModulePermission = ModulePermission.View,
    ) = CalendarPermissions(memberId = id, role = role, isAdmin = isAdmin, permission = permission)
}
