package com.nothomealone.shell

import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.input.InputModeManager
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.isNotEnabled
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.App
import com.nothomealone.auth.BearerTokenStore
import com.nothomealone.clickOnUiThread
import com.nothomealone.data.api.appApiVersions
import com.nothomealone.language.AppLanguage
import com.nothomealone.members.SamplePerson
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.notifications.notificationJson
import com.nothomealone.notifications.pageJson
import com.nothomealone.platform.DevicePreferences
import com.nothomealone.platform.DeviceSettings
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.platform.NetworkMonitor
import com.nothomealone.shoppinglist.listJson
import com.nothomealone.startAppModules
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.version.ApiDeprecation
import com.nothomealone.waitFor
import io.github.takahirom.roborazzi.captureRoboImage
import io.ktor.client.engine.HttpClientEngine
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.runBlocking
import org.koin.core.Koin
import org.koin.core.context.stopKoin
import org.koin.dsl.module
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail
import kotlin.time.Clock
import kotlin.time.Instant

/**
 * The signed-in shell with its offline banner, in light and dark, on a
 * 360 × 780 dp phone, as `screenshots/screens/<design number>-<name>-<light|dark>.png`. The whole app runs
 * as in ShellTest, against a MockEngine server, at a fixed time in UTC.
 */
@OptIn(ExperimentalTestApi::class)
class ShellScreenshotTest {
    private class Scene(
        val modulesOn: Set<String> = ALL_MODULES,
        val fontScale: Float = 1f,
        /** What the server answers instead of [ANSWERS], by path, after "POST " for one that writes; null for a failure. */
        val answers: Map<String, String?> = emptyMap(),
        /** The one of [answers] the server gives only once [act] calls `answerHeldBack`. */
        val heldBack: String? = null,
        /** What Today shows once it has loaded. */
        val shown: SemanticsMatcher = hasText("Parents' evening"),
        val act: ComposeUiTest.(Koin) -> Unit = {},
    )

    /** One value lets one request for a scene's `heldBack` through: each scene runs twice, in light and in dark. */
    private val heldBackAnswers = Channel<Unit>(Channel.UNLIMITED)

    private val scenes: Map<String, Scene> =
        mapOf(
            "3.1-today-five-tabs" to Scene(),
            "2.4-four-tabs" to
                Scene(
                    modulesOn = setOf(ModuleKeys.SHOPPING_LIST, ModuleKeys.CHAT, ModuleKeys.TASKS),
                    shown = hasText("Take the bins out"),
                ),
            "3.1-today-text-200" to Scene(fontScale = 2f),
            "3.1-today-empty" to Scene(answers = NOTHING_TODAY, shown = hasText("Nothing for today")),
            "3.1-today-a-lot" to Scene(answers = A_LOT_TODAY, shown = hasText("Event 2")) { _ -> waitFor(hasText("Task 2")) },
            "3.1-today-could-not-load" to
                Scene(answers = ANSWERS_OF_TODAY.associateWith { null }, shown = hasText("Today didn't load")),
            "3.1-today-part-could-not-load" to Scene(answers = mapOf(TASKS to null)) { _ -> waitFor(hasText("Try again")) },
            "3.1-today-add" to
                Scene { _ ->
                    clickOnUiThread(hasContentDescription("Add") and hasRole(Role.Button))
                    waitFor(hasText("Event"))
                },
            "3.1-today-typed" to
                Scene { _ ->
                    onNode(hasSetTextAction()).performTextInput("Candles")
                    waitFor(hasText("Item in Weekly shop"))
                },
            "3.1-just-say-it-typed" to Scene(answers = CLAUDE) { _ -> typeSentence() },
            "3.1-just-say-it-typed-200" to Scene(answers = CLAUDE, fontScale = 2f) { _ -> typeSentence() },
            "3.1-just-say-it-failed" to
                Scene(answers = CLAUDE + (SAY to null), heldBack = SAY) { _ ->
                    say()
                    // The field lets go of the focus as this panel opens, which a failure at once may skip.
                    waitFor(hasText("Claude is reading it"))
                    waitForIdle()
                    answerHeldBack()
                    waitFor(hasText("Try again"))
                },
            "3.1-just-say-it-reading" to
                Scene(answers = CLAUDE + (SAY to NEVER)) { _ ->
                    say()
                    waitFor(hasText("Claude is reading it"))
                },
            "3.1-just-say-it-suggestions" to Scene(answers = CLAUDE) { _ -> saySuggestions() },
            "3.1-just-say-it-suggestions-200" to Scene(answers = CLAUDE, fontScale = 2f) { _ -> saySuggestions() },
            "3.1-just-say-it-left-out" to
                Scene(answers = CLAUDE) { _ ->
                    saySuggestions()
                    listOf("Dentist", "Milk", "Take out the bins").forEach { clickOnUiThread(hasContentDescription("Leave out $it")) }
                    waitFor(hasText("Nothing left to add"))
                },
            "3.1-just-say-it-change" to
                Scene(answers = CLAUDE) { _ ->
                    saySuggestions()
                    clickOnUiThread(hasText("Milk", substring = true) and hasRole(Role.Button))
                    waitFor(hasText("Keep the changes"))
                },
            "3.1-just-say-it-choose-who" to
                Scene(answers = CLAUDE + (SAY to suggestionsJson(MILK, PLUMBER))) { _ ->
                    say()
                    waitFor(hasText("Choose who it's for"))
                },
            "3.1-just-say-it-could-not-add" to
                Scene(answers = CLAUDE + (SAY to suggestionsJson(MILK, BINS)) + ADDING_THE_BINS_ONLY) { _ ->
                    say()
                    waitFor(hasText("Weekly shop", substring = true) and hasText("Milk", substring = true))
                    waitFor(hasText("For Tomek", substring = true))
                    clickOnUiThread(hasText("Add 2"))
                    waitFor(hasText("1 added, 1 left"))
                },
            "3.1-today-update-by" to
                Scene { koin ->
                    val dates = headersOf("Deprecation" to listOf("true"), "Sunset" to listOf("Sun, 10 Jan 2027 12:00:00 GMT"))
                    runOnUiThread { koin.get<ApiDeprecation>().onResponse("/api/${appApiVersions.last()}/tasks", dates) }
                    waitFor(hasText("Update by 10 January"))
                },
            "11.9-offline-banner" to
                Scene { koin ->
                    goOffline(koin)
                    waitFor(hasText("Offline · as of", substring = true))
                },
        )

    /** More, and the bar edited from it. */
    private val moreScenes: Map<String, Scene> =
        mapOf(
            "2.1-more" to Scene(modulesOn = EVERY_MODULE) { _ -> openMore() },
            "2.1-more-offline" to
                Scene(modulesOn = EVERY_MODULE) { koin ->
                    goOffline(koin)
                    openMore()
                    waitFor(hasText("Needs a connection"))
                },
            "2.1-edit-bar" to Scene(modulesOn = EVERY_MODULE) { _ -> editTheBar() },
            "2.1-edit-bar-dragging" to
                Scene(modulesOn = EVERY_MODULE) { _ ->
                    editTheBar()
                    val tile = centreOf(hasContentDescription("Notes, in More"))
                    val place = centreOf(hasContentDescription("Calendar, place 2 of 3 in the bar"))
                    onAllNodes(isRoot()).onLast().performTouchInput {
                        down(tile)
                        moveTo((tile + place) / 2f)
                        moveTo(place)
                    }
                },
            "2.1-edit-bar-kept-place-picked" to
                Scene(modulesOn = EVERY_MODULE - ModuleKeys.LOCATION, answers = PICKED_LOCATION) { _ ->
                    editTheBar()
                    clickOnUiThread(hasContentDescription("Notes, in More"))
                    waitFor(hasContentDescription("Notes is picked. Tap what it should swap with."))
                },
            "2.1-edit-bar-few-modules" to
                Scene(
                    modulesOn = setOf(ModuleKeys.SHOPPING_LIST, ModuleKeys.CHAT, ModuleKeys.TASKS),
                    shown = hasText("Take the bins out"),
                ) { _ ->
                    openMore()
                    clickOnUiThread(hasText("Edit bar") and hasRole(Role.Button))
                    waitFor(hasContentDescription("All your modules are in the bar, so you can only change their order."))
                },
            "2.1-edit-bar-offline" to
                Scene(modulesOn = EVERY_MODULE) { koin ->
                    editTheBar()
                    swapNotesWithCalendar()
                    goOffline(koin)
                    waitFor(hasText("Done") and hasRole(Role.Button) and isNotEnabled())
                },
            "2.1-edit-bar-could-not-save" to
                Scene(modulesOn = EVERY_MODULE, answers = mapOf("PUT $OWN_BAR" to null)) { _ ->
                    editTheBar()
                    swapNotesWithCalendar()
                    clickOnUiThread(hasText("Done") and hasRole(Role.Button))
                    waitFor(hasText("Couldn't save your bar. Try again"))
                },
            "2.1-edit-bar-discard" to
                Scene(modulesOn = EVERY_MODULE) { _ ->
                    editTheBar()
                    swapNotesWithCalendar()
                    clickOnUiThread(hasContentDescription("Close") and hasRole(Role.Button))
                    waitFor(hasText("Discard your changes?"))
                },
            "2.1-edit-bar-polish" to
                Scene(modulesOn = EVERY_MODULE - ModuleKeys.LOCATION, answers = PICKED_LOCATION) { koin ->
                    runBlocking { koin.get<AppLanguage>().use("pl") }
                    waitFor(hasText("Więcej") and hasRole(Role.Tab))
                    clickOnUiThread(hasText("Więcej") and hasRole(Role.Tab))
                    waitFor(hasText("Edytuj pasek") and hasRole(Role.Button))
                    clickOnUiThread(hasText("Edytuj pasek") and hasRole(Role.Button))
                    waitFor(hasContentDescription("Notatki, w panelu Więcej"))
                },
            "2.1-edit-bar-text-200" to Scene(modulesOn = EVERY_MODULE, fontScale = 2f) { _ -> editTheBar() },
        )

    private fun ComposeUiTest.goOffline(koin: Koin) =
        runOnUiThread { (koin.get<NetworkMonitor>() as JvmNetworkMonitor).network.value = null }

    private fun ComposeUiTest.openMore() {
        clickOnUiThread((hasText("More") or hasContentDescription("More")) and hasRole(Role.Tab))
        waitFor(hasText("Settings") and hasRole(Role.Button))
    }

    private fun ComposeUiTest.editTheBar() {
        openMore()
        clickOnUiThread(hasText("Edit bar") and hasRole(Role.Button))
        waitFor(hasContentDescription("Notes, in More"))
    }

    private fun ComposeUiTest.swapNotesWithCalendar() {
        clickOnUiThread(hasContentDescription("Notes, in More"))
        waitFor(hasContentDescription("Swap with Calendar, place 2 of 3 in the bar"))
        clickOnUiThread(hasContentDescription("Swap with Calendar, place 2 of 3 in the bar"))
        waitFor(hasContentDescription("Calendar, in More"))
    }

    private fun ComposeUiTest.centreOf(matcher: SemanticsMatcher): Offset = onNode(matcher).fetchSemanticsNode().boundsInRoot.center

    private fun ComposeUiTest.typeSentence() {
        onNode(hasSetTextAction()).performTextInput("dentist on Monday at 5, buy milk, remind Tomek about the bins")
        waitFor(hasText("Sends this text to Claude", substring = true))
        waitFor(hasText("Item in Weekly shop"))
    }

    private fun ComposeUiTest.say() {
        typeSentence()
        clickOnUiThread(hasContentDescription("Just say it"))
    }

    private fun answerHeldBack() {
        heldBackAnswers.trySend(Unit)
    }

    private fun ComposeUiTest.saySuggestions() {
        say()
        waitFor(hasText("3 things to add"))
        listOf("Monday 28 December", "Weekly shop", "For Tomek").forEach { waitFor(hasText(it, substring = true)) }
    }

    @Test
    fun everyScreenLooksAsRecorded() = looksAsRecorded(scenes)

    @Test
    fun moreAndTheEditedBarLookAsRecorded() = looksAsRecorded(moreScenes)

    private fun looksAsRecorded(scenes: Map<String, Scene>) {
        val failures = mutableListOf<String>()
        val systemTimeZone = java.util.TimeZone.getDefault()
        java.util.TimeZone.setDefault(java.util.TimeZone.getTimeZone("UTC"))
        try {
            scenes.forEach { (key, scene) ->
                listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                    val path = "screenshots/screens/$key-${mode.name.lowercase()}.png"
                    val koin = startTheApp(scene, mode)
                    try {
                        runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                            show(scene, koin)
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

    /** Hands [onPhone] what shows the app on Today, for the store's screenshot of it. */
    internal fun showToday(
        mode: ThemeMode,
        onPhone: (show: ComposeUiTest.() -> Unit) -> Unit,
    ) {
        val today = Scene()
        val koin = startTheApp(today, mode)
        try {
            onPhone { show(today, koin) }
        } finally {
            stopKoin()
        }
    }

    /** Shows the app started as [scene] says, until all of it has loaded. */
    private fun ComposeUiTest.show(
        scene: Scene,
        koin: Koin,
    ) {
        setContent {
            // As under a finger: a computer's keyboard mode would draw the focus ring on a swapped tile.
            CompositionLocalProvider(LocalInputModeManager provides TouchMode) {
                WithFontScale(scene.fontScale) { App() }
            }
        }
        waitFor(hasText(if (scene.fontScale > 1f) "Good morning" else "Good morning, Anna") and isHeading())
        waitFor(scene.shown)
        if (UNREAD_COUNT !in scene.answers) {
            // The dot on More and the row on Today, once the notifications have loaded.
            waitFor(hasContentDescription("unread", substring = true))
            waitFor(hasText("Jan mentioned you"))
        }
        // Each section loads on its own.
        if (TASKS !in scene.answers) waitFor(hasText("Take the bins out"))
        if (LOCATIONS !in scene.answers && ModuleKeys.LOCATION in scene.modulesOn) waitFor(hasText("Family"))
        scene.act(this, koin)
        waitForIdle()
    }

    private fun startTheApp(
        scene: Scene,
        mode: ThemeMode,
    ): Koin {
        val modules =
            EVERY_MODULE.joinToString(",") {
                """{"key":"$it","on":${it in scene.modulesOn},"requires":[],"permission":"edit"}"""
            }
        val server =
            module {
                single<HttpClientEngine> {
                    MockEngine { request ->
                        val json = headersOf(HttpHeaders.ContentType, ContentType.Application.Json.toString())
                        val path = request.url.encodedPath
                        val answers = ANSWERS + scene.answers
                        val asked = "${request.method.value} $path".takeIf { it in answers } ?: path
                        val answer = if (path == "/api/v1/modules") """{"modules":[$modules]}""" else answers[asked]
                        if (asked == scene.heldBack) heldBackAnswers.receive()
                        when {
                            answer == NEVER -> awaitCancellation()
                            answer != null -> respond(answer, HttpStatusCode.OK, json)
                            asked in scene.answers -> respond("", HttpStatusCode.InternalServerError)
                            else -> respond("", HttpStatusCode.NoContent)
                        }
                    }
                }
                single<Clock> { FixedClock }
            }
        val koin = startAppModules(server)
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

    private object TouchMode : InputModeManager {
        override val inputMode = InputMode.Touch

        override fun requestInputMode(inputMode: InputMode) = inputMode == InputMode.Touch
    }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780
        const val UNREAD_COUNT = "/api/v1/notifications/unread-count"
        const val OCCURRENCES = "/api/v1/calendar/occurrences"
        const val BIRTHDAYS = "/api/v1/calendar/birthdays"
        const val TASKS = "/api/v1/tasks"
        const val LOCATIONS = "/api/v1/location/members"

        /** What Today's sections and its row of what is new load. */
        val ANSWERS_OF_TODAY = listOf(UNREAD_COUNT, OCCURRENCES, BIRTHDAYS, TASKS, LOCATIONS)

        val ALL_MODULES =
            setOf(ModuleKeys.SHOPPING_LIST, ModuleKeys.CALENDAR, ModuleKeys.CHAT, ModuleKeys.TASKS, ModuleKeys.NOTES, ModuleKeys.LOCATION)

        const val OWN_BAR = "/api/v1/account/bar"

        /** The bar of a member who picked Location for its middle place. */
        val PICKED_LOCATION: Map<String, String?> =
            mapOf(OWN_BAR to """{"modules":["${ModuleKeys.SHOPPING_LIST}","${ModuleKeys.LOCATION}","${ModuleKeys.CHAT}"]}""")

        /** The answer of a server that takes longer than the scene. */
        const val NEVER = "never"

        const val SAY = "POST /api/v1/just-say-it"

        const val DENTIST =
            """{"kind":"event","title":"Dentist","place":"","allDay":false,"start":"2026-12-28T17:00","end":"2026-12-28T18:00",""" +
                """"timeZone":"UTC","people":[{"name":"me","memberId":"m1"}]}"""
        const val MILK = """{"kind":"shopping-item","name":"Milk","quantity":null,"unit":null}"""
        const val BINS =
            """{"kind":"task","title":"Take out the bins","dueDate":null,"dueTime":null,"person":{"name":"Tomek","memberId":"m2"}}"""
        const val PLUMBER =
            """{"kind":"task","title":"Call the plumber","dueDate":null,"dueTime":null,"person":{"name":"Kasia","memberId":null}}"""

        fun suggestionsJson(vararg suggestions: String): String = suggestions.joinToString(",", """{"suggestions":[""", "]}")

        /** A family whose AI provider is Claude, and what it finds in the design's sentence. */
        val CLAUDE: Map<String, String?> =
            mapOf(
                "/api/v1/just-say-it" to
                    """{"available":true,"kinds":["event","shopping-item","task"],""" +
                    """"sentTo":{"receiver":"claude","host":null},"needsAdmin":false}""",
                SAY to suggestionsJson(DENTIST, MILK, BINS),
                "/api/v1/tasks/assignees" to """{"assignees":[$PEOPLE_JSON]}""",
                "/api/v1/calendar/participants" to """{"participants":[$PEOPLE_JSON]}""",
            )

        const val PEOPLE_JSON =
            """{"memberId":"m1","displayName":"Anna"},{"memberId":"m2","displayName":"Tomek"},{"memberId":"m4","displayName":"Ola"}"""

        val ADDING_THE_BINS_ONLY: Map<String, String?> =
            mapOf(
                "POST /api/v1/tasks" to todaysTask("t3", "Take out the bins", "\"m2\"", "null"),
                "POST /api/v1/shopping-list/lists/l1/items" to null,
            )

        /** On in More's own scene, which shows six tiles. */
        val MORE_MODULES = setOf(ModuleKeys.DOCUMENTS, ModuleKeys.REWARDS)

        val EVERY_MODULE = ALL_MODULES + MORE_MODULES

        val MEMBERS_JSON: String =
            listOf("m1" to SamplePerson.Anna, "m2" to SamplePerson.Tomek, "m4" to SamplePerson.Ola).joinToString(
                separator = ",",
                prefix = """{"members":[""",
                postfix = "]}",
            ) { (id, person) ->
                """{"id":"$id","username":"${person.name.lowercase()}","displayName":"${person.name}","role":"parent","isAdmin":false,""" +
                    """"state":"active","colour":"${person.colour}","customColour":null,"avatarUrl":null,"birthday":null}"""
            }

        /** Today's events on Today's Calendar card, as the design has them. */
        val TODAYS_OCCURRENCES_JSON: String =
            listOf(
                todaysEvent("e1", "Swimming", "Aquapark", listOf("m4"), "16:30", "17:30"),
                todaysEvent("e2", "Parents' evening", "School", listOf("m1", "m2"), "19:00", "20:00"),
            ).joinToString(separator = ",", prefix = """{"occurrences":[""", postfix = "]}")

        /** The week's birthdays on Today's Calendar card, as the design has them: Jan turns 12 on Saturday. */
        const val WEEKS_BIRTHDAYS_JSON: String =
            """{"birthdays":[{"source":"event","eventId":"e3","occurrence":"2026-12-19","title":"Jan's birthday",""" +
                """"date":"2026-12-19","turns":12}]}"""

        /** Anna's two tasks due today, on Today's Tasks card and counted on More's Tasks row. */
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

        /** Where the family is, on Today's faces: Tomek at work, Ola at school. */
        val LOCATIONS_JSON: String = locationsOf("m2" to "Work", "m4" to "School")

        val ANSWERS: Map<String, String?> =
            mapOf(
                "/api/meta" to """{"apiVersions":[{"version":"v1"}],"release":"1.4.2"}""",
                "/api/v1/members" to MEMBERS_JSON,
                "/api/v1/shopping-list/lists" to """{"lists":[${listJson(pinned = true)}]}""",
                "/api/v1/notifications" to
                    pageJson(
                        listOf(
                            notificationJson(
                                "n1",
                                "2026-12-15T09:15:00Z",
                                titleKey = "notifications.mention.title",
                                bodyKey = "notifications.mention.body",
                                namespace = "chat",
                                params = """{"context":"general","author":"Jan"}""",
                            ),
                        ),
                    ),
                UNREAD_COUNT to """{"count":3}""",
                OCCURRENCES to TODAYS_OCCURRENCES_JSON,
                BIRTHDAYS to WEEKS_BIRTHDAYS_JSON,
                TASKS to TODAYS_TASKS_JSON,
                LOCATIONS to LOCATIONS_JSON,
                "/api/v1/documents/expiring-soon" to """{"documents":[],"total":0}""",
            )

        val NOTHING_TODAY: Map<String, String?> =
            mapOf(
                UNREAD_COUNT to """{"count":0}""",
                OCCURRENCES to """{"occurrences":[]}""",
                BIRTHDAYS to """{"birthdays":[]}""",
                TASKS to """{"tasks":[],"nextCursor":null}""",
                LOCATIONS to """{"members":[]}""",
            )

        /** Eight events and twelve tasks, with names too long for their row, and more than 99 notifications. */
        val A_LOT_TODAY: Map<String, String?> =
            mapOf(
                UNREAD_COUNT to """{"count":128}""",
                OCCURRENCES to
                    List(8) { index ->
                        val name = if (index == 0) "Swimming lesson with the whole class and their parents" else "Event ${index + 1}"
                        todaysEvent(
                            "e$index",
                            name,
                            "Aquapark by the river",
                            listOf("m1", "m2", "m4"),
                            "${11 + index}:00",
                            "${12 + index}:00",
                        )
                    }.joinToString(separator = ",", prefix = """{"occurrences":[""", postfix = "]}"),
                TASKS to
                    List(12) { index ->
                        val name = if (index == 0) "Take the bins out and bring the empty ones back in" else "Task ${index + 1}"
                        todaysTask("t$index", name, "\"m1\"", "null")
                    }.joinToString(separator = ",", prefix = """{"tasks":[""", postfix = """],"nextCursor":null}"""),
            )

        private fun locationsOf(vararg whereabouts: Pair<String, String>): String =
            whereabouts.joinToString(separator = ",", prefix = """{"members":[""", postfix = "]}") { (memberId, place) ->
                """{"memberId":"$memberId","isYou":false,"state":"sharing","latest":{"latitude":52.2,"longitude":21.0,""" +
                    """"accuracyM":10,"recordedAt":"2026-12-15T09:28:00Z","batteryPercent":80,""" +
                    """"placeName":{"kind":"place","placeId":"p-$place","name":"$place"}}}"""
            }
    }
}
