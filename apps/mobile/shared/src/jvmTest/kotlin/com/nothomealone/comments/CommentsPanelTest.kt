package com.nothomealone.comments

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.platform.ClipEntry
import androidx.compose.ui.platform.Clipboard
import androidx.compose.ui.platform.LocalClipboard
import androidx.compose.ui.platform.NativeClipboard
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.auth.Family
import com.nothomealone.auth.ServerAddress
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.calendar.FakeMembersRepository
import com.nothomealone.chat.ChatComponentFixture
import com.nothomealone.chat.ChatComponentFixture.ANNA
import com.nothomealone.chat.ChatComponentFixture.TOMEK
import com.nothomealone.tasks.ui.TaskPanelHost
import com.nothomealone.tasks.ui.tap
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.mentions.mentionToken
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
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
import kotlin.time.Instant

/** A thing's comments as Anna reads them. Sending, mentioning and who may delete are EventCommentsTest's. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class CommentsPanelTest {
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

    private fun viewModel(source: FakeCommentsSource) =
        CommentsViewModel(source, FakeMembersRepository(ChatComponentFixture.members), MutableStateFlow(signedIn))

    private fun ComposeUiTest.show(source: FakeCommentsSource) {
        val viewModel = viewModel(source)
        setContent {
            NhaTheme {
                CompositionLocalProvider(LocalClipboard provides EmptyClipboard) {
                    TaskPanelHost { snackbar -> commentsPanel("Take the bins out", viewModel, snackbar, onClose = {}) }
                }
            }
        }
        waitForIdle()
    }

    @Test
    fun theThreadNamesItsAuthorsAndWhomTheyMention() =
        runDesktopComposeUiTest(width = 360, height = 800) {
            show(FakeCommentsSource(listOf(tomeks, annas), viewerId = ANNA))

            waitFor(hasText("Take the bins out · 2"))
            onNode(hasTestTag(commentRowTag("c1")) and hasText("Tomek", substring = true)).assertExists()
            onNode(hasText("The yellow bin is full again. @Anna Kowalska can you squash the boxes?")).assertExists()
            onNode(hasText("OK, after football.")).assertExists()
        }

    @Test
    fun withoutCommentsItSaysWhoReadsThem() =
        runDesktopComposeUiTest(width = 360, height = 800) {
            show(FakeCommentsSource(viewerId = ANNA))

            waitFor(hasText("Take the bins out · none yet"))
            onNode(hasText("Everyone who can open this reads what you write here.")).assertExists()
        }

    @Test
    fun closingTheDeleteQuestionKeepsTheComment() =
        runDesktopComposeUiTest(width = 360, height = 800) {
            val source = FakeCommentsSource(listOf(tomeks, annas), viewerId = ANNA)
            show(source)
            tap(hasTestTag(commentRowTag("c2")))
            tap(hasTestTag("comment-delete"))
            waitFor(hasText("Delete this comment?"))

            tap(hasContentDescription("Close") and hasRole(Role.Button))

            // Back at the comment's options.
            waitFor(hasText("Copy the text"))
            assertEquals(emptyList(), source.deleted)
        }

    @Test
    fun aCopiedCommentIsConfirmedOnceItsOptionsClosed() =
        runDesktopComposeUiTest(width = 360, height = 800) {
            show(FakeCommentsSource(listOf(tomeks, annas), viewerId = ANNA))
            tap(hasTestTag(commentRowTag("c2")))

            tap(hasText("Copy the text") and hasRole(Role.Button))

            waitFor(hasText("Text copied"))
            onNode(hasTestTag(commentRowTag("c2"))).assertExists()
        }

    @Test
    fun backFromACommentTheThreadIsWhereItWas() =
        runDesktopComposeUiTest(width = 360, height = 800) {
            show(FakeCommentsSource(List(20) { comment("n$it", TOMEK, "Comment $it") }, viewerId = ANNA))
            onNode(hasTestTag(commentRowTag("n19"))).assertIsDisplayed()
            tap(hasTestTag(commentRowTag("n0")), below = true)
            waitFor(hasText("Copy the text"))

            tap(hasContentDescription("Close") and hasRole(Role.Button))

            waitFor(hasTestTag(commentRowTag("n0")))
            onNode(hasTestTag(commentRowTag("n0"))).assertIsDisplayed()
        }

    @Test
    fun aCommentThatCouldNotBeSentWaitsWhileAnotherIsWritten() {
        val viewModel = viewModel(FakeCommentsSource(viewerId = ANNA).apply { addFailure = IllegalStateException("No answer") })

        viewModel.sendText("The first")
        viewModel.onTextChange("The second")
        assertEquals("The second", viewModel.takeReturned().text)
        viewModel.sendText("The second")

        assertEquals("The first", viewModel.takeReturned().text)
        viewModel.onTextChange("")
        assertEquals("The second", viewModel.takeReturned().text)
    }

    /** A clipboard that forgets what it is given, as the tests have none of the system's. */
    @OptIn(ExperimentalComposeUiApi::class)
    private object EmptyClipboard : Clipboard {
        override suspend fun getClipEntry(): ClipEntry? = null

        override suspend fun setClipEntry(clipEntry: ClipEntry?) = Unit

        @Suppress("OVERRIDE_DEPRECATION")
        override val nativeClipboard: NativeClipboard get() = error("The tests have no system clipboard")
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
