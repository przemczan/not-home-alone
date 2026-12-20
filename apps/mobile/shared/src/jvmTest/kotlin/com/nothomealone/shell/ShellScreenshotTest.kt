package com.nothomealone.shell

import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.App
import com.nothomealone.auth.BearerTokenStore
import com.nothomealone.clickOnUiThread
import com.nothomealone.data.api.testAppInfo
import com.nothomealone.di.appModule
import com.nothomealone.di.platformModule
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.platform.DevicePreferences
import com.nothomealone.platform.DeviceSettings
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.platform.NetworkMonitor
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.waitFor
import io.github.takahirom.roborazzi.captureRoboImage
import io.ktor.client.engine.HttpClientEngine
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.runBlocking
import org.koin.core.Koin
import org.koin.core.context.startKoin
import org.koin.core.context.stopKoin
import org.koin.dsl.module
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail
import kotlin.time.Clock
import kotlin.time.Instant

/**
 * The signed-in shell (designs 2.1, 2.2, 2.4, 3.1 and the offline banner of 11.9) in light and dark, on a
 * 360 × 780 dp phone, as `screenshots/screens/<design number>-<name>-<light|dark>.png`. The whole app runs
 * as in ShellTest, against a MockEngine server, at a fixed time in UTC.
 */
@OptIn(ExperimentalTestApi::class)
class ShellScreenshotTest {
    private class Scene(
        val modulesOn: Set<String> = ALL_MODULES,
        val act: ComposeUiTest.(Koin) -> Unit = {},
    )

    private val scenes: Map<String, Scene> =
        mapOf(
            "3.1-today-five-tabs" to Scene(),
            "2.4-four-tabs" to Scene(modulesOn = setOf(ModuleKeys.SHOPPING_LIST, ModuleKeys.CHAT, ModuleKeys.TASKS)),
            "2.1-more-sheet" to
                Scene { _ ->
                    clickOnUiThread(hasText("More") and hasRole(Role.Tab))
                    waitFor(hasText("Settings") and hasRole(Role.Button))
                },
            "2.2-account-sheet" to
                Scene { _ ->
                    clickOnUiThread(hasContentDescription("Account: Anna Nowak") and hasRole(Role.Button))
                    waitFor(hasText("Sign out") and hasRole(Role.Button))
                },
            "11.9-offline-banner" to
                Scene { koin ->
                    runOnUiThread { (koin.get<NetworkMonitor>() as JvmNetworkMonitor).network.value = null }
                    waitFor(hasText("Offline. Showing what was loaded at", substring = true))
                },
        )

    @Test
    fun everyScreenLooksAsRecorded() {
        val failures = mutableListOf<String>()
        val systemTimeZone = java.util.TimeZone.getDefault()
        java.util.TimeZone.setDefault(java.util.TimeZone.getTimeZone("UTC"))
        try {
            scenes.forEach { (key, scene) ->
                listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                    val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                    val koin = startTheApp(scene.modulesOn, mode)
                    try {
                        runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                            setContent { App() }
                            waitFor(hasText("Nowakowie") and isHeading())
                            waitFor(hasContentDescription("Notifications, 3 unread") and hasRole(Role.Button))
                            waitFor(hasText(if (ModuleKeys.CALENDAR in scene.modulesOn) "More" else "Tasks") and hasRole(Role.Tab))
                            // The Calendar card on Today loads its events after the shell shows.
                            if (ModuleKeys.CALENDAR in scene.modulesOn) waitFor(hasText("Parents' evening"))
                            scene.act(this, koin)
                            waitForIdle()
                            // A sheet is a popup, a root of its own over the shell's: the last root shows both.
                            onAllNodes(isRoot()).onLast().captureRoboImage(path)
                        }
                    } catch (error: AssertionError) {
                        failures += "$path: ${error.message}"
                    } catch (error: Exception) {
                        fail("$path couldn't be rendered", error)
                    } finally {
                        stopKoin()
                    }
                }
            }
        } finally {
            java.util.TimeZone.setDefault(systemTimeZone)
        }
        assertTrue(failures.isEmpty(), "These screenshots differ from the recorded ones:\n${failures.joinToString("\n")}")
    }

    private fun startTheApp(
        modulesOn: Set<String>,
        mode: ThemeMode,
    ): Koin {
        val modules = ALL_MODULES.joinToString(",") { """{"key":"$it","on":${it in modulesOn},"requires":[],"permission":"edit"}""" }
        val server =
            module {
                single<HttpClientEngine> {
                    MockEngine { request ->
                        val json = headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString())
                        when (request.url.encodedPath) {
                            "/api/meta" -> respond("""{"apiVersions":[{"version":"v1"}],"release":"1.4.2"}""", HttpStatusCode.OK, json)
                            "/api/v1/modules" -> respond("""{"modules":[$modules]}""", HttpStatusCode.OK, json)
                            "/api/v1/notifications/unread-count" -> respond("""{"count":3}""", HttpStatusCode.OK, json)
                            "/api/v1/members" -> respond(MEMBERS_JSON, HttpStatusCode.OK, json)
                            "/api/v1/calendar/occurrences" -> respond(TODAYS_OCCURRENCES_JSON, HttpStatusCode.OK, json)
                            "/api/v1/calendar/birthdays" -> respond(WEEKS_BIRTHDAYS_JSON, HttpStatusCode.OK, json)
                            "/api/v1/tasks" -> respond(TODAYS_TASKS_JSON, HttpStatusCode.OK, json)
                            else -> respond("", HttpStatusCode.NoContent)
                        }
                    }
                }
                single<Clock> { FixedClock }
            }
        val koin = startKoin { modules(module { single { testAppInfo } }, platformModule, appModule, server) }.koin
        runBlocking {
            koin.get<DevicePreferences>().setThemeMode(mode)
            koin.get<DeviceSettings>().setServerHost("home.nowak.family")
            koin.get<BearerTokenStore>().save("token-1")
            koin.get<DeviceSettings>().setSignedInProfile(
                """{"member":{"id":"m1","displayName":"Anna Nowak","isAdmin":true,"role":"parent","colour":"teal"},""" +
                    """"family":{"name":"Nowakowie"}}""",
            )
        }
        return koin
    }

    /** Tuesday 15 December 2026, 09:30 UTC: "Good morning". */
    private object FixedClock : Clock {
        override fun now(): Instant = Instant.parse("2026-12-15T09:30:00Z")
    }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
        val ALL_MODULES = setOf(ModuleKeys.SHOPPING_LIST, ModuleKeys.CALENDAR, ModuleKeys.CHAT, ModuleKeys.TASKS, ModuleKeys.NOTES)

        val MEMBERS_JSON: String =
            listOf("m1" to "Anna" to "teal", "m2" to "Tomek" to "orange", "m4" to "Ola" to "blue").joinToString(
                separator = ",",
                prefix = """{"members":[""",
                postfix = "]}",
            ) { (member, colour) ->
                val (id, name) = member
                """{"id":"$id","username":"${name.lowercase()}","displayName":"$name","role":"parent","isAdmin":false,""" +
                    """"state":"active","colour":"$colour","customColour":null,"avatarUrl":null,"birthday":null}"""
            }

        /** Today's events on the Calendar card of 3.1, as the design has them. */
        val TODAYS_OCCURRENCES_JSON: String =
            listOf(
                todaysEvent("e1", "Swimming", "Aquapark", listOf("m4"), "16:30", "17:30"),
                todaysEvent("e2", "Parents' evening", "School", listOf("m1", "m2"), "19:00", "20:00"),
            ).joinToString(separator = ",", prefix = """{"occurrences":[""", postfix = "]}")

        /** The week's birthdays on the Calendar card of 3.1, as the design has them: Jan turns 12 on Saturday. */
        const val WEEKS_BIRTHDAYS_JSON: String =
            """{"birthdays":[{"source":"event","eventId":"e3","occurrence":"2026-12-19","title":"Jan's birthday",""" +
                """"date":"2026-12-19","turns":12}]}"""

        /** Anna's two tasks due today, on the Tasks card of 3.1 and counted on More's Tasks row (2.1). */
        val TODAYS_TASKS_JSON: String =
            listOf(
                todaysTask("t1", "Take the bins out", "\"m1\"", "\"18:00\""),
                todaysTask("t2", "Water the plants", "null", "null"),
            ).joinToString(separator = ",", prefix = """{"tasks":[""", postfix = """],"nextCursor":null}""")

        private fun todaysTask(
            id: String,
            title: String,
            assigneeId: String,
            dueTime: String,
        ): String =
            """{"id":"$id","title":"$title","description":"","category":"cleaning","priority":"medium",""" +
                """"assigneeId":$assigneeId,"private":false,"ownerId":"m2","dueDate":"2026-12-15","dueTime":$dueTime,""" +
                """"points":0,"status":"open","doneBy":null,"doneAt":null,"pointsMemberId":null,"pointsAdded":0,""" +
                """"approvedBy":null,"approvedAt":null,"sentBack":null,"createdAt":"2026-12-01T10:00:00Z",""" +
                """"checklist":[],"repeat":null,"seriesId":null}"""

        private fun todaysEvent(
            id: String,
            title: String,
            place: String,
            participantIds: List<String>,
            start: String,
            end: String,
        ): String =
            """{"kind":"event","eventId":"$id","occurrence":null,"title":"$title","place":"$place","placeLink":null,""" +
                """"category":"event","private":false,"ownerId":"m1",""" +
                """"participantIds":[${participantIds.joinToString(",") { "\"$it\"" }}],"repeats":false,""" +
                """"allDay":false,"start":"2026-12-15T$start","end":"2026-12-15T$end","timeZone":"UTC",""" +
                """"startsAt":"2026-12-15T$start:00Z","endsAt":"2026-12-15T$end:00Z","turns":null}"""
    }
}
