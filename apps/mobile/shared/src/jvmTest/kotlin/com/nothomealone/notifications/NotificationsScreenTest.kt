package com.nothomealone.notifications

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeLeft
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import io.ktor.http.HttpMethod
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Instant

// The Notifications list (design 3.2) against a MockEngine server, in English.
@OptIn(ExperimentalTestApi::class)
class NotificationsScreenTest {
    private val server =
        NotificationsServer(
            pages =
                mapOf(
                    null to
                        pageJson(
                            listOf(
                                notificationJson(
                                    "n3",
                                    "2026-12-16T09:12:00Z",
                                    titleKey = "admin-reset.title",
                                    bodyKey = "admin-reset.body",
                                    params = """{"adminName":"Tomek"}""",
                                    link = "/settings/audit-log",
                                ),
                                notificationJson(
                                    "n2",
                                    "2026-12-15T18:05:00Z",
                                    titleKey = "backup-failed.title",
                                    bodyKey = "backup-failed.body",
                                    params = """{"context":"out-of-space","day":"15 December"}""",
                                ),
                                notificationJson("n1", "2026-12-14T03:10:00Z", readAt = "2026-12-14T08:00:00Z"),
                            ),
                            nextCursor = "c1",
                        ),
                    "c1" to pageJson(listOf(notificationJson("n0", "2025-11-02T08:00:00Z", readAt = "2025-11-02T09:00:00Z"))),
                ),
        )
    private val navigator = RecordingNavigator()

    private fun ComposeUiTest.showTheList() {
        setContent {
            NhaTheme {
                NotificationsScreen(
                    navigator = navigator,
                    repository = server.repository,
                    now = { Instant.parse("2026-12-16T10:00:00Z") },
                    timeZone = TimeZone.UTC,
                )
            }
        }
        waitFor(hasText("An admin was reset"))
    }

    private fun row(title: String): SemanticsMatcher = hasText(title, substring = true) and hasClickAction()

    private fun posts(): List<Pair<String, String>> =
        server.requests
            .filter { (request) -> request.method != HttpMethod.Get }
            .map { (request, body) -> request.url.encodedPath to body.filterNot(Char::isWhitespace) }

    @Test
    fun unreadAndEarlierAreSectionsWithTheirTimes() =
        runComposeUiTest {
            showTheList()

            onNode(hasText("Unread") and isHeading()).assertIsDisplayed()
            onNode(hasText("Earlier") and isHeading()).assertIsDisplayed()
            onNode(hasText("09:12", substring = true)).assertIsDisplayed()
            onNode(hasText("Yesterday, 18:05", substring = true)).assertIsDisplayed()
            onNode(hasText("Mon 03:10", substring = true)).assertIsDisplayed()
            onNode(row("the backup destination is full")).assertIsDisplayed()
        }

    @Test
    fun theListLoadsTheNextPageAtItsEnd() =
        runComposeUiTest {
            showTheList()

            waitFor(hasText("2 November 2025", substring = true))
            assertEquals(listOf(null, null, "c1"), server.listCursors)
        }

    @Test
    fun tappingANotificationMarksItReadAndOpensItsLink() =
        runComposeUiTest {
            showTheList()

            onNode(row("An admin was reset")).performClick()
            waitUntil { posts().isNotEmpty() }

            assertEquals(listOf("/settings/audit-log"), navigator.links)
            assertEquals("/api/v1/notifications/n3/read", posts().single().first)
        }

    @Test
    fun swipingAnUnreadNotificationMarksItRead() =
        runComposeUiTest {
            showTheList()

            onNode(row("A backup failed")).performTouchInput { swipeLeft() }
            waitUntil { posts().isNotEmpty() }

            assertEquals("/api/v1/notifications/n2/read", posts().single().first)
            assertEquals(emptyList(), navigator.links)
        }

    @Test
    fun markAllReadSendsTheNewestShownAndEmptiesUnread() =
        runComposeUiTest {
            showTheList()

            onNode(hasContentDescription("Mark all as read") and hasRole(Role.Button)).performClick()
            waitUntil { posts().isNotEmpty() }

            assertEquals("/api/v1/notifications/read" to """{"until":"2026-12-16T09:12:00Z"}""", posts().single())
            waitUntil { onAllNodes(hasText("Unread") and isHeading()).fetchSemanticsNodes().isEmpty() }
            onNode(hasContentDescription("Mark all as read")).assertDoesNotExist()
        }

    @Test
    fun aMarkTheServerRefusesShowsUnreadAgainWithASnackbar() =
        runComposeUiTest {
            server.marksFail = true
            showTheList()

            onNode(row("A backup failed")).performTouchInput { swipeLeft() }

            waitFor(hasText("The notification couldn't be marked read. Try again."))
            onNode(hasText("Unread") and isHeading()).assertIsDisplayed()
        }

    @Test
    fun noNotificationsShowsTheEmptyState() =
        runComposeUiTest {
            server.pages = mapOf(null to pageJson(emptyList()))
            setContent {
                NhaTheme { NotificationsScreen(navigator = navigator, repository = server.repository, timeZone = TimeZone.UTC) }
            }

            waitFor(hasText("No notifications yet"))
        }
}

private class RecordingNavigator : ShellNavigator {
    val links = mutableListOf<String>()

    override fun push(route: Any) = Unit

    override fun back() = Unit

    override fun openModule(moduleKey: String) = Unit

    override fun openNotifications() = Unit

    override fun openLink(path: String) {
        links += path
    }
}
