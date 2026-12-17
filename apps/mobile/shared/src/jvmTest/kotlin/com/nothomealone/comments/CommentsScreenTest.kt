package com.nothomealone.comments

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.auth.Family
import com.nothomealone.auth.ServerAddress
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.calendar.FakeMembersRepository
import com.nothomealone.chat.ChatComponentFixture
import com.nothomealone.chat.ChatComponentFixture.ANNA
import com.nothomealone.chat.ChatComponentFixture.TOMEK
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.mentions.MENTION_LIST_TAG
import com.nothomealone.ui.mentions.mentionRowTag
import com.nothomealone.ui.mentions.mentionToken
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import io.ktor.http.Headers
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlin.time.Instant

/** A thing's comments (design 9.6), on [CommentsViewModel] over [FakeCommentsSource], as Anna. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class CommentsScreenTest {
    @BeforeTest
    fun setMain() {
        // The view model's changes apply at once on the test's thread.
        Dispatchers.setMain(UnconfinedTestDispatcher())
    }

    @AfterTest
    fun reset() {
        Dispatchers.resetMain()
    }

    private val tomeks = comment("c1", TOMEK, "The yellow bin is full again. ${mentionToken(ANNA)} can you squash the boxes?")
    private val annas = comment("c2", ANNA, "OK, after football.")

    private val field = hasSetTextAction() and hasContentDescription("Comment")
    private val send = hasContentDescription("Send") and hasRole(Role.Button)

    private fun button(text: String): SemanticsMatcher = hasText(text) and hasRole(Role.Button)

    /** The comments screen over [source], as Anna. */
    private fun test(
        source: FakeCommentsSource =
            FakeCommentsSource(
                comments = listOf(tomeks, annas),
                candidates = ChatComponentFixture.members - ChatComponentFixture.anna,
                viewerId = ANNA,
            ),
        block: ComposeUiTest.(FakeCommentsSource) -> Unit,
    ) = runDesktopComposeUiTest(width = 360, height = 800) {
        val viewModel = CommentsViewModel(source, FakeMembersRepository(ChatComponentFixture.members), MutableStateFlow(signedIn))
        setContent {
            NhaTheme {
                CommentsScreen(title = "Take the bins out", viewModel = viewModel, onBack = {})
            }
        }
        waitFor(field)
        waitForIdle()
        block(source)
    }

    @Test
    fun showsTheCommentsWithTheirAuthorsAndMentionsByName() =
        test {
            waitFor(hasText("Comments"))
            onNode(hasText("Take the bins out")).assertExists()
            onNode(hasTestTag(commentRowTag("c1")) and hasText("Tomek", substring = true)).assertExists()
            onNode(hasText("The yellow bin is full again. @Anna Kowalska can you squash the boxes?")).assertExists()
            onNode(hasText("OK, after football.")).assertExists()
        }

    @Test
    fun noCommentsShowsTheEmptyState() =
        test(FakeCommentsSource(viewerId = ANNA)) {
            waitFor(hasText("No comments yet."))
        }

    @Test
    fun typingAtOffersTheCandidatesAndSendingPutsTheMentionAsItsToken() =
        test { source ->
            onNode(send).assertIsNotEnabled()
            onNode(field).performTextInput("Thanks @to")
            waitFor(hasTestTag(MENTION_LIST_TAG))
            onNode(hasTestTag(mentionRowTag(TOMEK))).assertExists()
            onNode(hasTestTag(mentionRowTag(ChatComponentFixture.TOSIA))).assertExists()
            // The author is never among the candidates.
            onNode(hasTestTag(mentionRowTag(ANNA))).assertDoesNotExist()

            onNode(hasTestTag(mentionRowTag(TOMEK))).performClick()
            waitForIdle()
            onNode(send).assertIsEnabled().performClick()
            waitForIdle()

            assertEquals(listOf("Thanks ${mentionToken(TOMEK)}"), source.added)
            waitFor(hasText("Thanks @Tomek"))
            onNode(field and hasText("Thanks @Tomek ")).assertDoesNotExist()
            onNode(send).assertIsNotEnabled()
        }

    @Test
    fun deleteIsOfferedOnlyOnACommentTheMemberMayDelete() =
        test {
            onNode(hasTestTag(commentRowTag("c1"))).performTouchInput { longClick() }
            waitForIdle()
            onNode(hasText("Delete comment")).assertDoesNotExist()

            onNode(hasTestTag(commentRowTag("c2"))).performTouchInput { longClick() }
            waitFor(hasText("Delete comment"))
        }

    @Test
    fun deletingAsksFirstAndCancelKeepsTheComment() =
        test { source ->
            onNode(hasTestTag(commentRowTag("c2"))).performTouchInput { longClick() }
            waitFor(hasText("Delete comment"))
            onNode(hasText("Delete comment")).performClick()
            waitFor(hasText("Delete this comment?"))

            onNode(button("Cancel")).performClick()
            waitForIdle()
            onNode(hasText("Delete this comment?")).assertDoesNotExist()
            assertTrue(source.deleted.isEmpty())

            onNode(hasTestTag(commentRowTag("c2"))).performTouchInput { longClick() }
            waitFor(hasText("Delete comment"))
            onNode(hasText("Delete comment")).performClick()
            waitFor(button("Delete the comment"))
            onNode(button("Delete the comment")).performClick()
            waitForIdle()

            assertEquals(listOf("c2"), source.deleted)
            waitUntil(timeoutMillis = 5_000) { onAllNodes(hasTestTag(commentRowTag("c2"))).fetchSemanticsNodes().isEmpty() }
        }

    @Test
    fun aMentionOfSomeoneGoneShowsASnackbarAndKeepsTheText() =
        test { source ->
            source.addFailure =
                ApiProblemException(ApiProblem(type = "/problems/unknown-mention", title = "Unknown mention", status = 422), Headers.Empty)
            onNode(field).performTextInput("See you there")
            waitForIdle()
            onNode(send).performClick()

            waitFor(hasText("Someone you mentioned is no longer in the family. Take the mention out and send it again."))
            onNode(field and hasText("See you there")).assertExists()
        }

    private companion object {
        val signedIn =
            SessionState.SignedIn(
                server = checkNotNull(ServerAddress.fromSaved("home.example")),
                member = SignedInMember(id = ANNA, displayName = "Anna Kowalska", isAdmin = false),
                family = Family(name = null),
            )

        fun comment(
            id: String,
            authorId: String,
            body: String,
        ) = Comment(id = id, authorId = authorId, body = body, createdAt = Instant.parse("2026-12-14T19:02:00Z"))
    }
}
