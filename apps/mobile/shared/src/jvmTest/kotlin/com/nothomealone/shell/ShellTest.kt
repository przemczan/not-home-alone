package com.nothomealone.shell

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.v2.runComposeUiTest
import androidx.navigation.NavDestination.Companion.hasRoute
import androidx.navigation.NavGraphBuilder
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.createGraph
import androidx.navigation.toRoute
import com.nothomealone.App
import com.nothomealone.SystemBack
import com.nothomealone.admin.MemberRoute
import com.nothomealone.admin.MembersRoute
import com.nothomealone.admin.member.leaveForMembers
import com.nothomealone.auth.BearerTokenStore
import com.nothomealone.clickOnUiThread
import com.nothomealone.data.api.ProblemJson
import com.nothomealone.data.api.ProblemTypes
import com.nothomealone.data.api.SignedInApi
import com.nothomealone.links.AppLink
import com.nothomealone.modules.EnabledModules
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.ModuleTab
import com.nothomealone.modules.ModulesOnBackStack
import com.nothomealone.modules.TestModules
import com.nothomealone.notifications.push.NotificationTap
import com.nothomealone.notifications.push.NotificationTaps
import com.nothomealone.platform.DeviceSettings
import com.nothomealone.platform.JvmNetworkMonitor
import com.nothomealone.platform.NetworkMonitor
import com.nothomealone.shoppinglist.ShoppingListModuleEntry
import com.nothomealone.startAppModules
import com.nothomealone.tasks.TasksModuleEntry
import com.nothomealone.today.TodayRoute
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaDuration
import com.nothomealone.waitFor
import io.ktor.client.engine.HttpClientEngine
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.respond
import io.ktor.client.engine.mock.toByteArray
import io.ktor.client.request.HttpResponseData
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import org.koin.core.Koin
import org.koin.core.context.stopKoin
import org.koin.dsl.bind
import org.koin.dsl.module
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

// The signed-in shell on the desktop JVM, with the app's real modules and the server answered by a
// MockEngine, as in AppTest. Shopping and Tasks are test modules here, in place of the real ones.
@OptIn(ExperimentalTestApi::class)
class ShellTest {
    private lateinit var koin: Koin
    private val back = SystemBack()

    /** The module keys `GET /api/v1/modules` answers as on with edit. */
    private var modulesOn = setOf(ModuleKeys.SHOPPING_LIST, ModuleKeys.CALENDAR, ModuleKeys.CHAT, ModuleKeys.TASKS, ModuleKeys.NOTES)
    private var unreadNotifications = 0

    /** What `GET /api/v1/account/bar` answers; no such route while null, as on a server too old for it. */
    private var barJson: String? = null

    /** Whether `PUT /api/v1/account/bar` fails; else it keeps what it is sent. */
    private var barSaveFails = false

    /** Every path the app asked the server for, in order. */
    private val requested = CopyOnWriteArrayList<String>()

    /** The `Deprecation` header the API's answers carry; none while null. */
    private var deprecation: String? = null

    @BeforeTest
    fun startTheAppsModules() {
        val server =
            module {
                single<HttpClientEngine> {
                    MockEngine { request ->
                        requested += request.url.encodedPath
                        when (request.url.encodedPath) {
                            "/api/meta" -> {
                                respondJson("""{"apiVersions":[{"version":"v1"}],"release":"1.4.2"}""")
                            }

                            "/api/v1/modules" -> {
                                respondJson(modulesJson())
                            }

                            "/api/v1/notifications/unread-count" -> {
                                respondJson("""{"count":$unreadNotifications}""")
                            }

                            "/api/v1/calendar/occurrences" -> {
                                respondJson("""{"occurrences":[]}""")
                            }

                            "/api/v1/calendar/birthdays" -> {
                                respondJson("""{"birthdays":[]}""")
                            }

                            "/api/v1/account/bar" if request.method == HttpMethod.Put -> {
                                respondToSavedBar(
                                    request.body.toByteArray().decodeToString(),
                                )
                            }

                            "/api/v1/account/bar" -> {
                                barJson?.let { respondJson(it) } ?: respondNoSuchRoute()
                            }

                            else -> {
                                respond("", HttpStatusCode.NoContent)
                            }
                        }
                    }
                }
            }
        val testModules =
            module {
                single { TestShopping } bind ModuleEntry::class
                single { TestTasks } bind ModuleEntry::class
                // The real shopping list and tasks register their entries too, under the same keys, and Koin gives
                // the entries in no set order: the shell's modules leave them out, so TestShopping and TestTasks show.
                single {
                    val scope = this
                    EnabledModules(
                        queryCache = get(),
                        registered = { scope.getAll<ModuleEntry>().filterNot { it is ShoppingListModuleEntry || it is TasksModuleEntry } },
                        fetchModules = {
                            scope
                                .get<SignedInApi>()
                                .api()
                                .listModules()
                                .body()
                                .modules
                        },
                    )
                }
            }
        koin = startAppModules(server, testModules)
        runBlocking {
            koin.get<DeviceSettings>().setServerHost("home.nowak.family")
            koin.get<BearerTokenStore>().save("token-1")
            koin.get<DeviceSettings>().setSignedInProfile(
                """{"member":{"id":"m1","displayName":"Anna Nowak","isAdmin":true,"role":"parent","colour":"teal"},""" +
                    """"family":{"name":"Nowakowie"}}""",
            )
        }
    }

    @AfterTest
    fun stopTheAppsModules() {
        stopKoin()
    }

    private fun modulesJson(): String {
        val all = listOf(ModuleKeys.SHOPPING_LIST, ModuleKeys.CALENDAR, ModuleKeys.CHAT, ModuleKeys.TASKS, ModuleKeys.NOTES)
        val modules = all.joinToString(",") { """{"key":"$it","on":${it in modulesOn},"requires":[],"permission":"edit"}""" }
        return """{"modules":[$modules]}"""
    }

    private fun io.ktor.client.engine.mock.MockRequestHandleScope.respondJson(json: String): HttpResponseData {
        val headers = mutableMapOf(HttpHeaders.ContentType to listOf(ContentType.Application.Json.toString()))
        deprecation?.let { headers["Deprecation"] = listOf(it) }
        return respond(json, HttpStatusCode.OK, headersOf(*headers.toList().toTypedArray()))
    }

    private fun io.ktor.client.engine.mock.MockRequestHandleScope.respondToSavedBar(json: String): HttpResponseData {
        if (barSaveFails) return respond("", HttpStatusCode.InternalServerError)
        barJson = json
        return respondJson(json)
    }

    private fun io.ktor.client.engine.mock.MockRequestHandleScope.respondNoSuchRoute(): HttpResponseData =
        respond(
            """{"type":"${ProblemTypes.NOT_FOUND}","title":"Not found","status":404}""",
            HttpStatusCode.NotFound,
            headersOf(HttpHeaders.ContentType, ProblemJson.toString()),
        )

    private fun tab(label: String) = hasText(label) and hasRole(Role.Tab)

    private fun button(text: String) = hasText(text) and hasRole(Role.Button)

    private fun heading(text: String) = hasText(text) and isHeading()

    private val todaysGreeting = hasText(", Anna", substring = true) and isHeading()

    private fun ComposeUiTest.openTheShell() {
        setContent { back.Provide { App() } }
        waitFor(todaysGreeting)
    }

    private fun ComposeUiTest.openNotificationsFromMore() {
        clickOnUiThread(tab("More"))
        waitFor(button("Notifications"))
        clickOnUiThread(button("Notifications"))
        waitFor(heading("Notifications"))
    }

    private fun ComposeUiTest.pressBack() {
        runOnUiThread { back.press() }
        waitForIdle()
    }

    @Test
    fun fiveDestinationsGiveFourTabsAndMore() =
        runComposeUiTest {
            openTheShell()
            waitFor(tab("Chat"))

            listOf("Today", "Shopping", "Calendar", "Chat", "More").forEach { onNode(tab(it)).assertIsDisplayed() }
            onNode(tab("Today")).assertIsSelected()
            onNode(tab("Tasks")).assertDoesNotExist()
            onNode(tab("Notes")).assertDoesNotExist()
            // Tasks has a count, which puts a dot on More.
            onNode(hasContentDescription("2 unread")).assertExists()
        }

    @Test
    fun fourDestinationsAreAllTabsAndMoreHoldsSettings() =
        runComposeUiTest {
            modulesOn = setOf(ModuleKeys.SHOPPING_LIST, ModuleKeys.CHAT, ModuleKeys.TASKS)
            openTheShell()
            waitFor(tab("Tasks"))

            listOf("Today", "Shopping", "Chat", "Tasks", "More").forEach { onNode(tab(it)).assertIsDisplayed() }
            onNode(tab("Calendar")).assertDoesNotExist()
            clickOnUiThread(tab("More"))
            waitFor(button("Settings"))
        }

    @Test
    fun theBarIsTheMembersOwnWithAStandInForAPickedModuleThatIsOff() =
        runComposeUiTest {
            modulesOn -= ModuleKeys.CALENDAR
            barJson = """{"modules":["${ModuleKeys.NOTES}","${ModuleKeys.CALENDAR}","${ModuleKeys.TASKS}"]}"""
            openTheShell()
            waitFor(tab("Notes"))

            val lefts = listOf("Today", "Notes", "Shopping", "Tasks", "More").map { onNode(tab(it)).getUnclippedBoundsInRoot().left }
            assertEquals(lefts.sorted(), lefts)
            onNode(tab("Chat")).assertDoesNotExist()
        }

    @Test
    fun eachTabKeepsItsOwnBackStack() =
        runComposeUiTest {
            openTheShell()
            waitFor(tab("Shopping"))
            clickOnUiThread(tab("Shopping"))
            waitFor(button("Open Weekly shop"))
            clickOnUiThread(button("Open Weekly shop"))
            waitFor(heading("Weekly shop"))
            // A pushed screen covers the bar.
            onNode(tab("Shopping")).assertDoesNotExist()

            clickOnUiThread(button("Open the chat"))
            waitFor(heading("Chat"))
            // Today is always under the tabs, so the modules with a section there count too.
            val onToday = koin.get<EnabledModules>().registered.filter { it.todaySection != null }
            val onBackStack = onToday.map(ModuleEntry::key).toSet() + ModuleKeys.SHOPPING_LIST + ModuleKeys.CHAT
            waitUntil(timeoutMillis = 5_000) { koin.get<ModulesOnBackStack>().keys.value == onBackStack }
            clickOnUiThread(tab("Shopping"))

            waitFor(heading("Weekly shop"))
        }

    @Test
    fun everyScreenFadesInWhereItStaysOverTheOneItLeaves() =
        runComposeUiTest {
            openTheShell()
            waitFor(tab("Shopping"))
            clickOnUiThread(tab("Shopping"))
            waitFor(button("Open Weekly shop"))
            mainClock.autoAdvance = false

            assertFadesInPlace(from = button("Open Weekly shop"), to = heading("Weekly shop")) {
                clickOnUiThread(button("Open Weekly shop"))
            }
            assertFadesInPlace(from = heading("Weekly shop"), to = heading("Chat")) { clickOnUiThread(button("Open the chat")) }
        }

    /** What [open] opens is in place in its first frame, with the screen it leaves still under it until the fade is over. */
    private fun ComposeUiTest.assertFadesInPlace(
        from: SemanticsMatcher,
        to: SemanticsMatcher,
        open: () -> Unit,
    ) {
        open()
        while (!shows(to)) mainClock.advanceTimeByFrame()
        val firstLeft = onNode(to).getUnclippedBoundsInRoot().left
        mainClock.advanceTimeBy(NhaDuration.durationBase / 2L)
        assertTrue(shows(from))
        assertEquals(firstLeft, onNode(to).getUnclippedBoundsInRoot().left)

        mainClock.advanceTimeBy(NhaDuration.durationBase.toLong())
        assertFalse(shows(from))
        assertEquals(firstLeft, onNode(to).getUnclippedBoundsInRoot().left)
    }

    @Test
    fun backClosesMoreBeforeItLeavesTheTab() =
        runComposeUiTest {
            openTheShell()
            waitFor(tab("Calendar"))
            clickOnUiThread(tab("Calendar"))
            waitFor(hasTestTag("calendar-dates-handle"))
            clickOnUiThread(tab("More"))
            waitFor(button("Settings"))

            pressBack()

            waitUntil(timeoutMillis = 5_000) { !shows(button("Settings")) }
            onNode(tab("Calendar")).assertIsSelected()
        }

    private fun ComposeUiTest.shows(matcher: SemanticsMatcher) = onAllNodes(matcher).fetchSemanticsNodes().isNotEmpty()

    private fun ComposeUiTest.openMore() {
        clickOnUiThread(tab("More"))
        waitFor(button("Settings"))
    }

    private fun ComposeUiTest.editTheBar() {
        openMore()
        clickOnUiThread(button("Edit bar"))
        waitFor(hasContentDescription("Notes, in More"))
    }

    private fun ComposeUiTest.swapNotesWithCalendar() {
        clickOnUiThread(hasContentDescription("Notes, in More"))
        waitFor(hasContentDescription("Notes is picked. Tap what it should swap with."))
        clickOnUiThread(hasContentDescription("Swap with Calendar, place 2 of 3 in the bar"))
        waitFor(hasContentDescription("Notes, place 2 of 3 in the bar"))
        waitFor(hasContentDescription("Notes is in place 2 of 3, Calendar is in More"))
    }

    @Test
    fun theBarIsEditedFromMoreWithTapsAndDoneSavesIt() =
        runComposeUiTest {
            openTheShell()
            editTheBar()
            swapNotesWithCalendar()
            onNode(hasContentDescription("Today, stays in its place")).assertIsDisplayed()

            clickOnUiThread(button("Done"))
            waitFor(hasText("Your bar is saved"))
            waitFor(tab("Notes"))
            onAllNodes(tab("Calendar")).assertCountEquals(0)
            assertEquals(Json.parseToJsonElement("""{"modules":["shopping-list","notes","chat"]}"""), Json.parseToJsonElement(barJson!!))
        }

    @Test
    fun aBarThatCouldNotBeSavedStaysInTheEditorWhichAsksBeforeItLeaves() =
        runComposeUiTest {
            barSaveFails = true
            openTheShell()
            editTheBar()
            swapNotesWithCalendar()
            clickOnUiThread(button("Done"))
            waitFor(hasText("Couldn't save your bar. Try again"))

            // Back lets go of a picked tile before it leaves.
            clickOnUiThread(hasContentDescription("Notes, place 2 of 3 in the bar"))
            waitFor(hasContentDescription("Notes is picked. Tap what it should swap with."))
            pressBack()
            onNode(hasContentDescription("Notes, place 2 of 3 in the bar")).assertIsDisplayed()
            pressBack()
            waitFor(hasText("Discard your changes?"))
            clickOnUiThread(button("Discard the changes"))
            waitFor(button("Edit bar"))
            waitFor(tab("Calendar"))
        }

    @Test
    fun goingOfflineWhileEditingKeepsTheChangesAndIsSaidAfterTheLastMove() =
        runComposeUiTest {
            openTheShell()
            editTheBar()
            swapNotesWithCalendar()
            runOnUiThread { (koin.get<NetworkMonitor>() as JvmNetworkMonitor).network.value = null }

            val offline = "You're offline. Your changes stay here until you're back."
            waitFor(hasContentDescription("Notes is in place 2 of 3, Calendar is in More. $offline"))
            clickOnUiThread(hasContentDescription("Notes, place 2 of 3 in the bar"))
            waitFor(hasContentDescription("Notes is picked. Tap what it should swap with. $offline"))
            onNode(button("Done")).assertIsNotEnabled()
        }

    @Test
    fun holdingATileInMoreStartsEditingAndDragsItOnIntoTheBar() =
        runComposeUiTest {
            openTheShell()
            openMore()
            val tile = onNode(button("Notes")).fetchSemanticsNode().boundsInRoot.center
            val place = onNode(tab("Chat")).fetchSemanticsNode().boundsInRoot.center
            onRoot().performTouchInput { down(tile) }
            mainClock.advanceTimeBy(HOLD_MILLIS)
            waitFor(hasContentDescription("Notes, in More"))

            onRoot().performTouchInput { moveTo(place) }
            onRoot().performTouchInput { up() }
            waitFor(hasContentDescription("Notes, place 3 of 3 in the bar"))
            waitFor(hasContentDescription("Chat, in More"))
        }

    @Test
    fun aHeldTabLetGoOfWhereItIsSwapsNothingThoughTheTabsMoveUnderTheFinger() =
        runComposeUiTest {
            openTheShell()
            openMore()
            // While edited, Calendar reaches to where Shopping ends now.
            val end = onNode(tab("Shopping")).fetchSemanticsNode().boundsInRoot.centerRight + Offset(-1f, 0f)
            onRoot().performTouchInput { down(end) }
            mainClock.advanceTimeBy(HOLD_MILLIS)
            waitFor(hasContentDescription("Shopping, place 1 of 3 in the bar"))

            onRoot().performTouchInput { moveBy(Offset(1f, 0f)) }
            onRoot().performTouchInput { up() }
            waitForIdle()
            onNode(hasContentDescription("Shopping, place 1 of 3 in the bar")).assertExists()
        }

    @Test
    fun theDefaultBarClearsThePicksOnTheServer() =
        runComposeUiTest {
            barJson = """{"modules":["notes","calendar","chat"]}"""
            openTheShell()
            waitFor(tab("Notes"))
            openMore()
            clickOnUiThread(button("Edit bar"))
            waitFor(button("Use the default bar"))
            clickOnUiThread(button("Use the default bar"))
            waitFor(hasContentDescription("In your bar: Shopping, Calendar and Chat"))
            clickOnUiThread(button("Done"))

            waitFor(tab("Shopping"))
            assertEquals(Json.parseToJsonElement("""{"modules":null}"""), Json.parseToJsonElement(barJson!!))
        }

    @Test
    fun openingTheShownTabAgainPopsToItsRoot() =
        runComposeUiTest {
            openTheShell()
            waitFor(tab("Shopping"))
            clickOnUiThread(tab("Shopping"))
            waitFor(button("Open Weekly shop"))
            clickOnUiThread(button("Open Weekly shop"))
            waitFor(heading("Weekly shop"))

            clickOnUiThread(button("Open the shopping lists"))

            waitFor(heading("Test lists"))
            onNode(tab("Shopping")).assertIsSelected()
        }

    @Test
    fun backPopsAPushedScreenThenGoesToTodayWhereASecondBackLeavesTheApp() =
        runComposeUiTest {
            openTheShell()
            waitFor(tab("Calendar"))
            clickOnUiThread(tab("Calendar"))
            waitFor(hasTestTag("calendar-dates-handle"))
            openNotificationsFromMore()

            pressBack()
            waitFor(tab("Calendar"))
            onNode(tab("Calendar")).assertIsSelected()

            pressBack()
            waitFor(todaysGreeting)
            onNode(tab("Today")).assertIsSelected()

            pressBack()
            waitFor(hasText("Press Back again to exit"))
            assertEquals(0, back.leaves)

            runOnUiThread { back.press() }
            assertEquals(1, back.leaves)
        }

    @Test
    fun aTappedNotificationOpensItsItemOverItsModulesRootOnceAndMarksItRead() =
        runComposeUiTest {
            openTheShell()
            waitFor(tab("Shopping"))
            // Shopping's tab is left with a list pushed, and the Calendar tab shows Notifications.
            clickOnUiThread(tab("Shopping"))
            waitFor(button("Open Weekly shop"))
            clickOnUiThread(button("Open Weekly shop"))
            waitFor(heading("Weekly shop"))
            clickOnUiThread(button("Open the chat"))
            waitFor(heading("Chat"))
            clickOnUiThread(tab("Calendar"))
            waitFor(hasTestTag("calendar-dates-handle"))
            clickOnUiThread(tab("More"))
            waitFor(button("Settings"))
            val taps = koin.get<NotificationTaps>()

            runOnUiThread { taps.deliver(NotificationTap(id = "n1", link = "/shopping-list/weekly")) }

            waitFor(heading("Weekly shop"))
            waitUntil(timeoutMillis = 5_000) { "/api/v1/notifications/n1/read" in requested }
            assertNull(taps.pending.value)
            // The tab's root is under the item, with nothing left of how the tab was before.
            pressBack()
            waitFor(heading("Test lists"))
            onNode(tab("Shopping")).assertIsSelected()
            waitForIdle()
            onNode(heading("Test lists")).assertIsDisplayed()
            // More, open when the push was tapped, doesn't cover what it opened.
            assertFalse(shows(button("Settings")))
            assertEquals(1, requested.count { it == "/api/v1/notifications/n1/read" })
        }

    @Test
    fun aTappedNotificationTheAppCannotShowOpensTheNotificationsListOverToday() =
        runComposeUiTest {
            val taps = koin.get<NotificationTaps>()
            // Delivered before the shell knows the modules, as when the tap starts the app.
            taps.deliver(NotificationTap(id = "n2", link = "/settings/audit-log"))
            setContent { back.Provide { App() } }

            waitFor(heading("Notifications"))
            pressBack()
            waitFor(todaysGreeting)
            onNode(tab("Today")).assertIsSelected()
        }

    @Test
    fun aTappedNotificationIntoASwitchedOffModuleOpensTheNotificationsList() =
        runComposeUiTest {
            modulesOn = setOf(ModuleKeys.CHAT, ModuleKeys.CALENDAR)
            openTheShell()
            waitFor(tab("Calendar"))
            clickOnUiThread(tab("Calendar"))
            waitFor(hasTestTag("calendar-dates-handle"))

            runOnUiThread { koin.get<NotificationTaps>().deliver(NotificationTap(id = "n3", link = "/shopping-list/weekly")) }

            waitFor(heading("Notifications"))
            pressBack()
            waitFor(todaysGreeting)
            onNode(tab("Today")).assertIsSelected()
        }

    @Test
    fun moreOpensItsModulesAsTabRootsWithMoreActive() =
        runComposeUiTest {
            openTheShell()
            waitFor(tab("More"))
            clickOnUiThread(tab("More"))
            waitFor(button("Settings"))
            onNode(button("Notes")).assertIsDisplayed()
            onNode(button("Members")).assertIsDisplayed()

            clickOnUiThread(button("Tasks"))

            waitFor(heading("Test tasks"))
            onNode(tab("More")).assertIsSelected()
            onNode(tab("Today")).assertIsNotSelected()
        }

    /** As Location opens on its Map from More whatever tab was left (location-fixes design 2). */
    @Test
    fun aModuleThatOpensAfreshStartsAtItsRootEachTimeMoreOpensIt() =
        runComposeUiTest {
            openTheShell()
            waitFor(tab("More"))
            clickOnUiThread(tab("More"))
            waitFor(button("Tasks"))
            clickOnUiThread(button("Tasks"))
            waitFor(button("Show done"))
            clickOnUiThread(button("Show done"))
            waitFor(heading("Test tasks, done shown"))

            clickOnUiThread(tab("Today"))
            waitFor(todaysGreeting)
            clickOnUiThread(tab("More"))
            waitFor(button("Tasks"))
            clickOnUiThread(button("Tasks"))

            waitFor(heading("Test tasks"))
            onNode(heading("Test tasks, done shown")).assertDoesNotExist()
        }

    @Test
    fun settingsOpensCleanFromMoreHoweverItWasLeft() =
        runComposeUiTest {
            openTheShell()
            openSettingsFromMore()
            onNode(hasSetTextAction()).performTextInput("zzz")
            waitForIdle()
            // The tabs are away while typing.
            pressBack()
            clickOnUiThread(tab("Today"))
            waitFor(todaysGreeting)

            openSettingsFromMore()

            waitForIdle()
            onNode(hasSetTextAction() and hasText("zzz")).assertDoesNotExist()
        }

    @Test
    fun membersFromMoreIsAMainScreenOfItsOwnThatNoOtherTabGoesBackTo() =
        runComposeUiTest {
            openTheShell()
            waitFor(tab("Calendar"))
            clickOnUiThread(tab("Calendar"))
            waitFor(hasTestTag("calendar-dates-handle"))
            clickOnUiThread(tab("More"))
            waitFor(button("Members"))
            clickOnUiThread(button("Members"))
            waitFor(heading("Members"))
            onNode(tab("More")).assertIsSelected()
            onNode(tab("Calendar")).assertIsNotSelected()

            clickOnUiThread(tab("Calendar"))
            waitFor(hasTestTag("calendar-dates-handle"))
            pressBack()

            waitFor(todaysGreeting)
            onNode(tab("Today")).assertIsSelected()
        }

    @Test
    fun membersFromSettingsGoesBackToSettings() =
        runComposeUiTest {
            openTheShell()
            openSettingsFromMore()
            clickOnUiThread(button("Members"))
            waitFor(heading("Members"))
            onNode(tab("More")).assertIsSelected()

            pressBack()

            waitFor(heading("Settings"))
        }

    @Test
    fun aLinkToMembersOpensItAsAMainScreenNotOverTheScreenShown() =
        runComposeUiTest {
            val navigation = membersNavigation()
            listOf<(String) -> Unit>({ navigation.openLink(it) }, { navigation.openFromNotification(it) }).forEach { open ->
                runOnUiThread {
                    navigation.push(MemberRoute("m2"))
                    open("/members")
                }
                waitForIdle()
                assertTrue(navigation.shown().single().hasRoute<MembersRoute>())

                runOnUiThread { navigation.back() }
                waitForIdle()
                assertTrue(navigation.shown().first().hasRoute<TodayRoute>())
            }
        }

    @Test
    fun aMemberRemovedOutsideMembersLeavesForTheListNotTheirPageLeftOpenThere() =
        runComposeUiTest {
            val navigation = membersNavigation()
            runOnUiThread {
                navigation.openMembers()
                navigation.push(MemberRoute("m2", fromMembers = true))
                navigation.selectTab(TodayRoute)
                navigation.push(MemberRoute("m2"))

                navigation.leaveForMembers(fromMembers = false)
            }
            waitForIdle()
            assertTrue(navigation.shown().single().hasRoute<MembersRoute>())

            runOnUiThread { navigation.back() }
            waitForIdle()
            assertTrue(navigation.shown().single().hasRoute<TodayRoute>())
        }

    /** As Rewards opens over Tasks, and from a notification read while Rewards is the tab shown. */
    @Test
    fun aModulesRootOpensOverAnotherTabButOnlyOnceInItsOwn() =
        runComposeUiTest {
            val navigation = membersNavigation(listOf(RootOnly))
            runOnUiThread { navigation.push(RootOnlyRoute) }
            waitForIdle()
            assertEquals(2, navigation.shown().size)

            runOnUiThread {
                navigation.selectTab(RootOnlyRoute)
                navigation.push(MemberRoute("m2"))
                navigation.push(RootOnlyRoute)
            }
            waitForIdle()
            assertTrue(navigation.shown().single().hasRoute<RootOnlyRoute>())

            runOnUiThread { navigation.selectTab(TodayRoute) }
            waitForIdle()
            assertTrue(navigation.shown().first().hasRoute<TodayRoute>())
        }

    @Test
    fun aTappedNotificationAboutAModulesRootOpensItAtItsOwnTab() =
        runComposeUiTest {
            val navigation = membersNavigation(listOf(RootOnly))
            runOnUiThread { navigation.openFromNotification("/rewards") }
            waitForIdle()
            assertTrue(navigation.shown().single().hasRoute<RootOnlyRoute>())
        }

    /** The shell's navigation on Today, with Members, a member's page and [modules]' roots left empty. */
    private fun ComposeUiTest.membersNavigation(modules: List<ModuleEntry> = emptyList()): ShellNavigation {
        lateinit var navigation: ShellNavigation
        setContent {
            val navController = rememberNavController()
            navigation = remember { ShellNavigation(navController, modules, openOnWeb = {}) }
            NavHost(
                navController,
                remember {
                    navController.createGraph(startDestination = TodayRoute) {
                        composable<RootOnlyRoute> {}
                        composable<TodayRoute> {}
                        composable<MembersRoute> {}
                        composable<MemberRoute> {}
                    }
                },
            )
        }
        waitForIdle()
        return navigation
    }

    private fun ShellNavigation.shown() = screensOf(navController.currentBackStack.value).map { it.destination }

    private fun ComposeUiTest.openSettingsFromMore() {
        clickOnUiThread(tab("More"))
        waitFor(button("Settings"))
        clickOnUiThread(button("Settings"))
        waitFor(heading("Settings"))
    }

    @Test
    fun aScreenOpensOnceHoweverOftenItIsTappedAndAgainWithOtherArguments() =
        runComposeUiTest {
            lateinit var navigation: ShellNavigation
            setContent {
                val navController = rememberNavController()
                navigation = remember { ShellNavigation(navController, emptyList(), openOnWeb = {}) }
                NavHost(
                    navController,
                    remember {
                        navController.createGraph(startDestination = TestListRoute) {
                            composable<TestListRoute> {}
                            composable<SwitchedOffRoute> {}
                        }
                    },
                )
            }
            waitForIdle()
            runOnUiThread {
                listOf("chat", "chat", "chat", "notes").forEach { navigation.push(SwitchedOffRoute(it)) }
            }
            waitForIdle()

            val stack = screensOf(navigation.navController.currentBackStack.value)
            assertEquals(listOf("chat", "notes"), stack.drop(1).map { it.toRoute<SwitchedOffRoute>().moduleKey })
        }

    @Test
    fun notesInMoreOpensTheNotesModuleNotAPlaceholder() =
        runComposeUiTest {
            openTheShell()
            waitFor(tab("More"))
            clickOnUiThread(tab("More"))
            waitFor(button("Notes"))

            clickOnUiThread(button("Notes"))

            waitFor(heading("Notes"))
            onNode(tab("More")).assertIsSelected()
            waitUntil(timeoutMillis = 5_000) { requested.any { it.startsWith("/api/v1/notes/") } }
        }

    @Test
    fun moreShowsWhoIsSignedInAndOpensProfile() =
        runComposeUiTest {
            openTheShell()
            clickOnUiThread(tab("More"))
            val member = button("Anna Nowak")
            waitFor(member)
            onNode(hasText("Nowakowie · profile and sign-out")).assertIsDisplayed()

            clickOnUiThread(member)

            waitFor(heading("Profile"))
        }

    @Test
    fun moreSaysHowManyNotificationsAreNewAndOpensThem() =
        runComposeUiTest {
            unreadNotifications = 3
            openTheShell()
            // With the two tasks due.
            waitFor(hasContentDescription("5 unread"))
            clickOnUiThread(tab("More"))
            waitFor(hasText("3 new"))
            clickOnUiThread(button("Notifications"))

            waitFor(heading("Notifications"))
        }

    @Test
    fun todayWithNothingOnSaysSo() =
        runComposeUiTest {
            openTheShell()

            waitFor(hasText("Nothing for today"))
            onNode(heading("Today's events")).assertDoesNotExist()
        }

    @Test
    fun offlineIsInTodaysStatusLine() =
        runComposeUiTest {
            openTheShell()
            waitFor(tab("More"))

            runOnUiThread { (koin.get<NetworkMonitor>() as JvmNetworkMonitor).network.value = null }

            waitFor(hasText("Offline · as of", substring = true))
        }

    @Test
    fun aDeprecatedApiShowsTheNewerAppOnTodayUntilHiddenInItsOptions() =
        runComposeUiTest {
            deprecation = "@1700000000"
            openTheShell()
            val banner = hasText("A new version of the app is available")
            waitFor(banner)
            onAllNodes(banner).assertCountEquals(1)

            clickOnUiThread(hasContentDescription("More options") and hasRole(Role.Button))
            val dismiss = button("Dismiss")
            waitFor(dismiss)
            clickOnUiThread(dismiss)

            waitUntil(timeoutMillis = 5_000) { onAllNodes(banner).fetchSemanticsNodes().isEmpty() }
        }
}

@Serializable
internal data object TestListsRoute

@Serializable
internal data object TestListRoute

/**
 * Shopping with a pushed list screen, which can open another module and its own tab root again, and which a
 * link to one list, such as `/shopping-list/weekly`, opens.
 */
internal object TestShopping : ModuleEntry {
    override val key = ModuleKeys.SHOPPING_LIST
    override val tab: ModuleTab = TestModules.shopping.tab
    override val rootRoute: Any = TestListsRoute

    override fun routeForLink(link: AppLink): Any? = link.segmentsAfter(webPath).singleOrNull()?.let { TestListRoute }

    override fun NavGraphBuilder.graph(navigator: ShellNavigator) {
        composable<TestListsRoute> {
            TestMainScreen(title = "Test lists") {
                ScreenRow(title = "Open Weekly shop", onClick = { navigator.push(TestListRoute) })
            }
        }
        composable<TestListRoute> {
            ScreenLayout(title = "Weekly shop", dock = {}) { padding ->
                Column(Modifier.padding(padding)) {
                    ScreenRow(title = "Open the chat", onClick = { navigator.openModule(ModuleKeys.CHAT) })
                    ScreenRow(title = "Open the shopping lists", onClick = { navigator.openModule(ModuleKeys.SHOPPING_LIST) })
                }
            }
        }
    }
}

@Serializable
internal data object RootOnlyRoute

private object RootOnly : ModuleEntry {
    override val key = ModuleKeys.REWARDS
    override val tab: ModuleTab = TestModules.tasks.tab
    override val rootRoute: Any = RootOnlyRoute

    override fun routeForLink(link: AppLink): Any = RootOnlyRoute

    override fun NavGraphBuilder.graph(navigator: ShellNavigator) = Unit
}

/** Longer than any platform's long press. */
private const val HOLD_MILLIS = 1_000L

@Serializable
internal data object TestTasksRoute

/** Tasks with two due today, its count on More, opening afresh from it as Location does. */
internal object TestTasks : ModuleEntry {
    override val key = ModuleKeys.TASKS
    override val tab: ModuleTab = TestModules.tasks.tab
    override val rootRoute: Any = TestTasksRoute
    override val unreadCount: Flow<Int> = flowOf(2)
    override val opensAfresh: Boolean = true

    override fun NavGraphBuilder.graph(navigator: ShellNavigator) {
        composable<TestTasksRoute> { TestTasksRoot() }
    }
}

/** The root with state of its own, as Location's tab: kept while the tab is, gone when it opens afresh. */
@Composable
private fun TestTasksRoot() {
    var doneShown by rememberSaveable { mutableStateOf(false) }
    TestMainScreen(title = if (doneShown) "Test tasks, done shown" else "Test tasks") {
        ScreenRow(title = "Show done", onClick = { doneShown = true })
    }
}

/** A main screen with [content] as its list, over a dock with an empty row and the shell's tabs. */
@Composable
private fun TestMainScreen(
    title: String,
    content: @Composable () -> Unit,
) {
    ScreenLayout(title = title, dock = { MainScreenDock(state = it) {} }) { padding ->
        Column(Modifier.padding(padding)) { content() }
    }
}
