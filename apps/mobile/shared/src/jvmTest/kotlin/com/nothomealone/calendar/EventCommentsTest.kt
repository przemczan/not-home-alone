package com.nothomealone.calendar

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.auth.Family
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.ServerAddress
import com.nothomealone.auth.SessionState
import com.nothomealone.auth.SignedInMember
import com.nothomealone.calendar.data.CalendarCommentsSource
import com.nothomealone.calendar.data.CalendarPermissions
import com.nothomealone.calendar.ui.event.EventSheet
import com.nothomealone.calendar.ui.event.EventViewModel
import com.nothomealone.comments.Comment
import com.nothomealone.comments.CommentProblems
import com.nothomealone.comments.CommentsScreen
import com.nothomealone.comments.CommentsViewModel
import com.nothomealone.comments.commentRowTag
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.modules.ModulePermission
import com.nothomealone.platform.MapsLauncher
import com.nothomealone.shell.itemactions.NoNavigation
import com.nothomealone.shell.itemactions.fakeItemActionRouter
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import io.ktor.http.Headers
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.datetime.TimeZone
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Instant

/**
 * An event's comments (design 10.6 › Comments): the sheet's Comments row, and the shared thread over
 * [CalendarCommentsSource] on the fake repository, Swimming's 22 December occurrence.
 */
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

    private val swimming = CalendarFixture.swimming

    /** Tomek's comment, a Child's. */
    private val tomeks = Comment("c1", "m2", "Who takes the towels?", Instant.parse("2026-12-21T09:00:00Z"))

    private fun repository(): FakeCalendarRepository =
        CalendarFixture.repository().apply { commentsState.value = LoadState.Content(listOf(tomeks), FakeCalendarRepository.LOADED_AT) }

    /** The thread over [repository] as the member [permissions] name. */
    private fun thread(
        permissions: CalendarPermissions,
        repository: FakeCalendarRepository = repository(),
        block: ComposeUiTest.(FakeCalendarRepository) -> Unit,
    ) = runDesktopComposeUiTest(width = 360, height = 800) {
        val source =
            CalendarCommentsSource(swimming.id, swimming.occurrence, repository, FakeMembersRepository(), MutableStateFlow(permissions))
        val viewModel = CommentsViewModel(source, FakeMembersRepository(), MutableStateFlow(signedIn(permissions)))
        setContent {
            NhaTheme { CommentsScreen(title = swimming.title, viewModel = viewModel, onBack = {}) }
        }
        waitFor(hasTestTag(commentRowTag(tomeks.id)))
        waitForIdle()
        block(repository)
    }

    private fun ComposeUiTest.longPressTomeks() {
        onNode(hasTestTag(commentRowTag(tomeks.id))).performTouchInput { longClick() }
        waitForIdle()
    }

    @Test
    fun itsAuthorMayDeleteAComment() =
        thread(viewer(id = "m2")) {
            longPressTomeks()
            waitFor(hasText("Delete comment"))
        }

    @Test
    fun aParentMayDeleteAnyonesComment() =
        thread(viewer(id = "m1", role = MemberRole.Parent)) {
            longPressTomeks()
            waitFor(hasText("Delete comment"))
        }

    @Test
    fun anAdminMayDeleteAnyonesComment() =
        thread(viewer(id = "m3", isAdmin = true)) {
            longPressTomeks()
            waitFor(hasText("Delete comment"))
        }

    @Test
    fun anyoneElseMayNotEvenWithEdit() =
        thread(viewer(id = "m3", permission = ModulePermission.Edit)) {
            longPressTomeks()
            onNode(hasText("Delete comment")).assertDoesNotExist()
        }

    @Test
    fun deletingAsksFirstThenDeletesThroughTheRepository() =
        thread(viewer(id = "m2")) { repository ->
            longPressTomeks()
            waitFor(hasText("Delete comment"))
            onNode(hasText("Delete comment")).performClick()
            val confirm = hasText("Delete the comment") and hasRole(Role.Button)
            waitFor(confirm)
            onNode(confirm).performClick()
            waitForIdle()

            assertEquals(listOf(tomeks.id), repository.deletedComments)
        }

    @Test
    fun aMentionOfSomeoneGoneShowsASnackbar() =
        thread(viewer(id = "m1", role = MemberRole.Parent)) { repository ->
            repository.failure =
                ApiProblemException(
                    ApiProblem(type = CommentProblems.UNKNOWN_MENTION, title = "Unknown mention", status = 422),
                    Headers.Empty,
                )
            val field = hasSetTextAction() and hasContentDescription("Comment")
            onNode(field).performTextInput("See you at the pool")
            waitForIdle()
            onNode(hasContentDescription("Send") and hasRole(Role.Button)).performClick()

            waitFor(hasText("Someone you mentioned is no longer in the family. Take the mention out and send it again."))
            onNode(field and hasText("See you at the pool")).assertExists()
        }

    @Test
    fun theSheetsCommentsRowCountsThemAndOpensTheThread() =
        runDesktopComposeUiTest(width = 360, height = 2000) {
            val repository = repository()
            val viewModel =
                EventViewModel(
                    swimming.id,
                    swimming.occurrence,
                    repository,
                    FakeMembersRepository(),
                    flowOf(CalendarFixture.editor),
                    NoMaps,
                )
            var opened = 0
            setContent {
                NhaTheme {
                    Box(modifier = Modifier.fillMaxSize()) {
                        EventSheet(
                            eventId = swimming.id,
                            occurrence = swimming.occurrence,
                            shownZone = TimeZone.of(CalendarFixture.FAMILY_ZONE),
                            navigator = NoNavigation,
                            onDismiss = {},
                            onEdit = {},
                            onOpenComments = { opened++ },
                            viewModel = viewModel,
                            itemActionRouter = fakeItemActionRouter(),
                        )
                    }
                }
            }
            val row = hasTestTag("event-comments")
            waitFor(row and hasText("Comments", substring = true))
            onNode(row).performScrollTo()
            onNode(row and hasText("1", substring = true)).assertExists()

            onNode(row).performClick()
            waitForIdle()

            assertEquals(1, opened)
        }

    private fun viewer(
        id: String,
        role: MemberRole = MemberRole.Child,
        isAdmin: Boolean = false,
        permission: ModulePermission = ModulePermission.View,
    ) = CalendarPermissions(memberId = id, role = role, isAdmin = isAdmin, permission = permission)

    private fun signedIn(permissions: CalendarPermissions) =
        SessionState.SignedIn(
            server = checkNotNull(ServerAddress.fromSaved("home.example")),
            member =
                SignedInMember(
                    id = checkNotNull(permissions.memberId),
                    displayName = "Viewer",
                    isAdmin = permissions.isAdmin,
                    role = checkNotNull(permissions.role),
                ),
            family = Family(name = null),
        )

    private object NoMaps : MapsLauncher {
        override fun openPlace(place: String): Boolean = false
    }
}
