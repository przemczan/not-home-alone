package com.nothomealone.notifications

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasStateDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeRight
import androidx.compose.ui.test.v2.runComposeUiTest
import com.nothomealone.calendar.FakeMembersRepository
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.settings.NotificationSettingsRoute
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.OfflineState
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import io.ktor.http.HttpMethod
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Instant

// The Notifications list against a MockEngine server, in English.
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

    private fun ComposeUiTest.showTheScreen() {
        setContent {
            NhaTheme {
                NotificationsScreen(
                    navigator = navigator,
                    repository = server.repository,
                    membersRepository = FakeMembersRepository(emptyList()),
                    offlineState = OfflineState(JvmNetworkMonitor()),
                    now = { Instant.parse("2026-12-16T10:00:00Z") },
                    timeZone = TimeZone.UTC,
                )
            }
        }
    }

    private fun ComposeUiTest.showTheList() {
        showTheScreen()
        waitFor(hasText("An admin was reset"))
    }

    private fun button(text: String): SemanticsMatcher = hasText(text) and hasRole(Role.Button)

    private fun row(title: String): SemanticsMatcher = hasText(title, substring = true) and hasClickAction()

    private fun posts(): List<Pair<String, String>> =
        server.requests
            .filter { (request) -> request.method != HttpMethod.Get }
            .map { (request, body) -> request.url.encodedPath to body.filterNot(Char::isWhitespace) }

    @Test
    fun newAndEarlierAreSectionsWithTheirTimes() =
        runComposeUiTest {
            showTheList()

            onNode(hasText("2 new")).assertIsDisplayed()
            onNode(hasText("New") and isHeading()).assertIsDisplayed()
            onNode(hasText("Earlier") and isHeading()).assertIsDisplayed()
            onNode(hasText("09:12", substring = true)).assertIsDisplayed()
            onNode(hasText("Yesterday")).assertIsDisplayed()
            onNode(hasText("Mon")).assertIsDisplayed()
            onNode(row("the backup destination is full") and hasStateDescription("New")).assertIsDisplayed()
        }

    @Test
    fun theListLoadsTheNextPageAtItsEnd() =
        runComposeUiTest {
            showTheList()

            waitFor(hasText("2 November 2025", substring = true))
            assertEquals(listOf(null, null, "c1"), server.listCursors)
        }

    @Test
    fun aNextPageThatFailedIsTriedAgainFromTheListsEnd() =
        runComposeUiTest {
            server.failingCursors += "c1"
            showTheList()
            val failed = button("The older notifications didn't load")
            waitFor(failed)

            server.failingCursors.clear()
            onNode(failed).performClick()

            waitFor(hasText("2 November 2025"))
        }

    @Test
    fun aListThatCouldntLoadIsTriedAgainFromTheDock() =
        runComposeUiTest {
            server.failingCursors += null
            showTheScreen()
            waitFor(hasText("Couldn't load"))

            server.failingCursors.clear()
            onNode(button("Try again")).performClick()

            waitFor(hasText("An admin was reset"))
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
    fun tappingOneWithNoLinkShowsItsWholeTextInTheDock() =
        runComposeUiTest {
            showTheList()

            onNode(row("A backup failed")).performClick()

            waitFor(hasText("A backup failed") and isHeading())
        }

    @Test
    fun swipingANewNotificationMarksItRead() =
        runComposeUiTest {
            showTheList()

            onNode(row("A backup failed")).performTouchInput { swipeRight() }
            waitUntil { posts().isNotEmpty() }

            assertEquals("/api/v1/notifications/n2/read", posts().single().first)
            assertEquals(emptyList(), navigator.links)
        }

    @Test
    fun markAllReadSendsTheNewestShownAndLeavesTheSettingsInTheDock() =
        runComposeUiTest {
            showTheList()

            onNode(button("Mark all as read")).performClick()
            waitUntil { posts().isNotEmpty() }

            assertEquals("/api/v1/notifications/read" to """{"until":"2026-12-16T09:12:00Z"}""", posts().single())
            waitFor(hasText("Nothing new"))
            onNode(hasText("New") and isHeading()).assertDoesNotExist()
            onNode(button("Notification settings")).performClick()
            assertEquals(listOf<Any>(NotificationSettingsRoute()), navigator.pushed)
        }

    @Test
    fun aMarkTheServerRefusesShowsNewAgainWithASnackbar() =
        runComposeUiTest {
            server.marksFail = true
            showTheList()

            onNode(row("A backup failed")).performTouchInput { swipeRight() }

            waitFor(hasText("The notification couldn't be marked read. Try again."))
            onNode(hasText("2 new")).assertIsDisplayed()
        }

    @Test
    fun noNotificationsShowsTheEmptyState() =
        runComposeUiTest {
            server.pages = mapOf(null to pageJson(emptyList()))
            showTheScreen()

            waitFor(hasText("No notifications yet"))
        }
}

private class RecordingNavigator : ShellNavigator {
    val links = mutableListOf<String>()
    val pushed = mutableListOf<Any>()

    override fun push(route: Any) {
        pushed += route
    }

    override fun back() = Unit

    override fun openModule(moduleKey: String) = Unit

    override fun openNotifications() = Unit

    override fun openLink(path: String) {
        links += path
    }
}
