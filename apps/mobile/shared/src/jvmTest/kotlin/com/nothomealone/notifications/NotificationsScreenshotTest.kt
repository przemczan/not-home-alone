package com.nothomealone.notifications

import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.calendar.FakeMembersRepository
import com.nothomealone.members.Member
import com.nothomealone.members.MemberState
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.OfflineState
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.waitFor
import io.github.takahirom.roborazzi.captureRoboImage
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail
import kotlin.time.Clock
import kotlin.time.Instant

/**
 * The Notifications list in each of its states, in light and dark, on a 360 × 780 dp phone, as
 * `screenshots/screens/3.2-notifications[-<state>]-<light|dark>.png`, at a fixed time in UTC.
 */
@OptIn(ExperimentalTestApi::class)
class NotificationsScreenshotTest {
    /** The screen over [server], drawn once [shown] is there, after [act]. */
    private class Scene(
        val shown: SemanticsMatcher,
        val server: () -> NotificationsServer = { serverOf(notifications) },
        val fontScale: Float = 1f,
        val act: ComposeUiTest.(NotificationsServer, JvmNetworkMonitor) -> Unit = { _, _ -> },
    )

    private val mention = hasText("Jan mentioned you")

    private val scenes: Map<String, Scene> =
        mapOf(
            "" to Scene(shown = mention),
            "-text-200" to Scene(shown = mention, fontScale = 2f),
            "-long" to Scene(shown = hasText("128 new"), server = { serverOf(manyNotifications, nextCursor = "c1", unreadCount = 128) }),
            "-nothing-new" to Scene(shown = hasText("Nothing new"), server = { serverOf(listOf(birthday, backup)) }),
            "-connections" to Scene(shown = hasText("Home Assistant gave you a task"), server = { serverOf(fromConnections) }),
            "-empty" to Scene(shown = hasText("No notifications yet"), server = { serverOf(emptyList()) }),
            "-loading" to
                Scene(
                    shown = hasText("Getting the notifications"),
                    server = { serverOf(emptyList()).apply { silent = true } },
                ),
            "-offline" to
                Scene(shown = mention) { _, network ->
                    runOnUiThread { network.network.value = null }
                    waitFor(hasText("Offline · as of 10:00"))
                },
            "-could-not-refresh" to
                Scene(shown = mention) { server, _ ->
                    server.failingCursors += null
                    runOnUiThread { server.queryCache.invalidate(NotificationQueries.LIST) }
                    waitFor(hasText("Couldn't refresh · as of 10:00"))
                },
            "-could-not-load" to
                Scene(shown = hasText("Couldn't load"), server = { serverOf(emptyList()).apply { failingCursors += null } }),
        )

    @Test
    fun everyStateLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (state, scene) ->
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/3.2-notifications$state-${mode.name.lowercase()}.png"
                try {
                    capture(scene, mode, path)
                } catch (error: AssertionError) {
                    failures += "$path: ${error.message}"
                } catch (error: Exception) {
                    fail("$path couldn't be rendered", error)
                }
            }
        }
        assertTrue(failures.isEmpty(), "These screenshots differ from the recorded ones:\n${failures.joinToString("\n")}")
    }

    private fun capture(
        scene: Scene,
        mode: ThemeMode,
        path: String,
    ) {
        val server = scene.server()
        val network = JvmNetworkMonitor()
        val offlineState = OfflineState(network, FixedClock)
        runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
            setContent {
                NhaTheme(mode) {
                    WithFontScale(scene.fontScale) {
                        NotificationsScreen(
                            navigator = NoNavigation,
                            repository = server.repository,
                            membersRepository = FakeMembersRepository(members),
                            offlineState = offlineState,
                            now = FixedClock::now,
                            timeZone = TimeZone.UTC,
                        )
                    }
                }
            }
            waitFor(scene.shown)
            scene.act(this, server, network)
            // A row is empty until its text is read.
            waitUntil { onAllNodes(hasText("")).fetchSemanticsNodes().isEmpty() }
            waitForIdle()
            onRoot().captureRoboImage(path)
        }
    }

    private object FixedClock : Clock {
        override fun now(): Instant = Instant.parse("2026-12-16T10:00:00Z")
    }

    private object NoNavigation : ShellNavigator {
        override fun push(route: Any) = Unit

        override fun back() = Unit

        override fun openModule(moduleKey: String) = Unit

        override fun openNotifications() = Unit

        override fun openLink(path: String) = Unit
    }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780

        val members =
            listOf(
                Member(id = "m3", displayName = "Jan", colour = "green", avatarUrl = null, state = MemberState.Active),
                Member(id = "m4", displayName = "Ola", colour = "blue", avatarUrl = null, state = MemberState.Active),
            )

        val birthday =
            notificationJson(
                "n2",
                "2026-12-14T08:00:00Z",
                namespace = "calendar",
                titleKey = "notifications.birthdayReminder.title",
                bodyKey = "notifications.birthdayReminder.body",
                params = """{"context":"birthday","name":"Ola","date":"2026-12-20"}""",
                readAt = "2026-12-14T09:00:00Z",
            )

        val backup =
            notificationJson(
                "n1",
                "2025-11-02T08:00:00Z",
                titleKey = "backup-failed.title",
                bodyKey = "backup-failed.body",
                params = """{"context":"out-of-space","day":"1 November"}""",
                readAt = "2025-11-02T09:00:00Z",
            )

        val notifications =
            listOf(
                mentionBy("Jan", id = "n5", createdAt = "2026-12-16T09:15:00Z"),
                notificationJson(
                    "n4",
                    "2026-12-16T08:30:00Z",
                    namespace = "calendar",
                    titleKey = "notifications.eventReminder.title",
                    bodyKey = "notifications.eventReminder.body",
                    params = """{"context":"timed","event":"Dentist","date":"2026-12-16","time":"10:30"}""",
                ),
                notificationJson(
                    "n3",
                    "2026-12-15T07:52:00Z",
                    namespace = "location",
                    titleKey = "notifications.arrived.title",
                    bodyKey = "notifications.arrived.body",
                    params = """{"memberName":"Ola","placeName":"School"}""",
                ),
                birthday,
                backup,
            )

        /** What connections said and did, and what is about them. */
        val fromConnections =
            listOf(
                notificationJson(
                    "c1",
                    "2026-12-16T09:38:00Z",
                    titleKey = "connection-message.title",
                    bodyKey = null,
                    params = """{"connectionName":"Home Assistant","title":"The washing machine finished","text":""}""",
                ),
                notificationJson(
                    "c2",
                    "2026-12-16T08:52:00Z",
                    namespace = "tasks",
                    titleKey = "notifications.taskGiven.title",
                    bodyKey = "notifications.taskGiven.body",
                    params = """{"giverName":"Home Assistant","taskTitle":"Top up the dishwasher salt"}""",
                ),
                notificationJson(
                    "c3",
                    "2026-12-15T10:00:00Z",
                    titleKey = "assistant-connected.title",
                    bodyKey = "assistant-connected.body",
                    params = """{"name":"Claude"}""",
                ),
                notificationJson(
                    "c4",
                    "2026-12-15T09:00:00Z",
                    namespace = "location",
                    titleKey = "notifications.homeOrAway.title",
                    bodyKey = "notifications.homeOrAway.connectionMayKnowBody",
                    params = """{"connectionName":"Hall lights"}""",
                ),
                notificationJson(
                    "c5",
                    "2026-12-14T08:15:00Z",
                    titleKey = "ai-provider-needs-admin.title",
                    bodyKey = "ai-provider-needs-admin.body",
                    params = """{"context":"key-refused"}""",
                ),
                notificationJson(
                    "c6",
                    "2026-12-13T08:15:00Z",
                    titleKey = "webhook-switched-off.title",
                    bodyKey = "webhook-switched-off.body",
                    params = """{"context":"failing","name":"Old automation"}""",
                ),
            )

        /** The first page of many: 24 new ones. */
        val manyNotifications =
            List(24) { index ->
                val minute = (59 - index).toString().padStart(2, '0')
                mentionBy(if (index % 2 == 0) "Jan" else "Ola", id = "m$index", createdAt = "2026-12-16T09:$minute:00Z")
            }

        fun mentionBy(
            author: String,
            id: String,
            createdAt: String,
        ): String =
            notificationJson(
                id,
                createdAt,
                namespace = "chat",
                titleKey = "notifications.mention.title",
                bodyKey = "notifications.mention.body",
                params = """{"context":"general","author":"$author"}""",
            )

        fun serverOf(
            notifications: List<String>,
            nextCursor: String? = null,
            unreadCount: Int = 0,
        ): NotificationsServer =
            NotificationsServer(pages = mapOf(null to pageJson(notifications, nextCursor)), unreadCount = unreadCount, clock = FixedClock)
    }
}
