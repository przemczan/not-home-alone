package com.nothomealone.today

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import androidx.navigation.NavGraphBuilder
import com.composeunstyled.Text
import com.nothomealone.SystemBack
import com.nothomealone.calendar.CalendarStates
import com.nothomealone.clickOnUiThread
import com.nothomealone.justsayit.FakeJustSayItRepository
import com.nothomealone.justsayit.FakeThing
import com.nothomealone.justsayit.JustSayItOffer
import com.nothomealone.justsayit.SayingFailedException
import com.nothomealone.justsayit.SayingFailure
import com.nothomealone.justsayit.SentenceReceiver
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.ModuleTab
import com.nothomealone.modules.SuggestedChoice
import com.nothomealone.modules.SuggestedThing
import com.nothomealone.modules.Suggestion
import com.nothomealone.modules.SuggestionSlot
import com.nothomealone.modules.TestModules
import com.nothomealone.modules.TodayAdding
import com.nothomealone.modules.TodaySection
import com.nothomealone.modules.TodaySectionContent
import com.nothomealone.modules.TodaySectionState
import com.nothomealone.modules.TodayTypedAdding
import com.nothomealone.notifications.Notification
import com.nothomealone.resources.Res
import com.nothomealone.resources.common_nav_today
import com.nothomealone.resources.ic_sun
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.Offline
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.hasRole
import com.nothomealone.version.NewerAppBanner
import com.nothomealone.version.NewerAppNoticeState
import com.nothomealone.waitFor
import kotlinx.coroutines.CompletableDeferred
import kotlinx.datetime.LocalDateTime
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Instant

private const val SENTENCE = "buy milk, take out the bins"

/** Today draws its modules' sections, says so when there is nothing or it couldn't load, and adds what is typed. */
@OptIn(ExperimentalTestApi::class)
class TodayScreenTest {
    private val back = SystemBack()
    private val nothingForToday = hasText("Nothing for today")
    private val notificationsButton = hasText("Notifications") and hasRole(Role.Button)
    private val tryAgain = hasText("Try again") and hasRole(Role.Button)

    @Test
    fun theEmptyMessageWaitsForEverySection() =
        runDesktopComposeUiTest {
            val calendar = TestSection("Calendar rows", TodaySectionState.Loading)
            val tasks = TestSection("Tasks rows", TodaySectionState.Shown)
            showToday(listOf(TestModule("calendar", calendar), TestModule("tasks", tasks)))

            waitFor(hasText("Tasks rows"))
            onNode(hasText("Tuesday 15 December")).assertExists()

            tasks.state = TodaySectionState.Empty
            waitForIdle()
            onNode(nothingForToday).assertDoesNotExist()

            calendar.state = TodaySectionState.Empty
            waitFor(nothingForToday)
        }

    @Test
    fun aSectionThatCouldntLoadIsTriedAgainAloneOverTheOthers() =
        runDesktopComposeUiTest {
            val calendar = TestSection("Calendar rows", TodaySectionState.Failed)
            val tasks = TestSection("Tasks rows", TodaySectionState.Shown)
            showToday(listOf(TestModule("calendar", calendar), TestModule("tasks", tasks)))

            waitFor(hasText("Couldn't load"))
            onNode(hasText("Tasks rows")).assertExists()
            clickOnUiThread(tryAgain)
            waitForIdle()

            assertEquals(1 to 0, calendar.retries to tasks.retries)
        }

    @Test
    fun whatIsTypedIsAddedAndComesBackWhenItCouldntBe() =
        runDesktopComposeUiTest {
            val adding = TestAdding()
            showToday(listOf(TestModule("tasks", todayAdding = adding)))
            val field = hasSetTextAction()
            waitFor(field)

            onNode(field).performTextInput("Candles")
            waitFor(hasText("Add “Candles” as"))
            clickOnUiThread(hasText("Task for you"))
            waitFor(hasText("Candles added"))
            assertEquals(listOf("Candles"), adding.added)
            onNode(field and hasText("Candles")).assertDoesNotExist()

            adding.fails = true
            onNode(field).performTextInput("Milk")
            clickOnUiThread(hasContentDescription("Add a task"))
            waitFor(field and hasText("Milk"))
            assertEquals(listOf("Candles"), adding.added)
        }

    @Test
    fun aLineThatCanBecomeNothingStaysInTheField() =
        runDesktopComposeUiTest {
            showToday(listOf(TestModule("tasks", todayAdding = TestAdding(takesText = false))))
            val field = hasSetTextAction()
            waitFor(field)

            onNode(field).performTextInput("Milk")
            onNode(field).performImeAction()
            waitForIdle()

            onNode(field and hasText("Milk")).assertExists()
        }

    @Test
    fun whatIsTypedBeforeThePermissionsAreKnownWaitsForThem() =
        runDesktopComposeUiTest {
            val adding = TestAdding()
            var loaded by mutableStateOf(TodaySectionState.Loading)
            showToday(listOf(TestModule("tasks", todayAdding = adding)), modulesLoaded = { loaded })
            val field = hasSetTextAction()
            waitFor(field)
            onNode(notificationsButton).assertDoesNotExist()
            onNode(hasContentDescription("Add")).assertExists()
            onNode(field).performTextInput("Milk")
            onNode(field).performImeAction()

            loaded = TodaySectionState.Shown
            waitForIdle()
            onNode(field and hasText("Milk")).assertExists()
            onNode(field).performImeAction()
            waitForIdle()
            assertEquals(listOf("Milk"), adding.added)
        }

    @Test
    fun whoIsKnownToAddNothingGetsTheNotifications() =
        runDesktopComposeUiTest {
            showToday(listOf(TestModule("tasks")))

            waitFor(notificationsButton)
            onNode(hasSetTextAction()).assertDoesNotExist()
        }

    @Test
    fun aModulesFormOpensInTodaysDockAndClosesWithIt() =
        runDesktopComposeUiTest {
            showToday(listOf(TestModule("tasks", todayAdding = TestAdding())))
            waitFor(hasContentDescription("Add"))
            clickOnUiThread(hasContentDescription("Add"))
            waitFor(hasText("Today") and hasRole(Role.Button))
            clickOnUiThread(hasText("Today") and hasRole(Role.Button))
            waitFor(hasText("The new task's form"))

            clickOnUiThread(hasContentDescription("Close"))
            waitUntil(timeoutMillis = 5_000) { onAllNodes(hasText("The new task's form")).fetchSemanticsNodes().isEmpty() }
        }

    @Test
    fun theTypedPanelTheMemberClosedOpensAgainForTheNextLine() =
        runDesktopComposeUiTest {
            showToday(listOf(TestModule("tasks", todayAdding = TestAdding())))
            val field = hasSetTextAction()
            val typedPanel = hasText("Add “Milk” as")
            waitFor(field)
            onNode(field).performTextInput("Milk")
            waitFor(typedPanel)
            // The first Back puts the keyboard away, the second closes the panel.
            repeat(2) {
                runOnUiThread { back.press() }
                waitForIdle()
            }
            waitUntil(timeoutMillis = 5_000) { onAllNodes(typedPanel).fetchSemanticsNodes().isEmpty() }
            clickOnUiThread(hasContentDescription("Add a task"))
            waitFor(hasText("Milk added"))

            onNode(field).performTextInput("Milk")

            waitFor(typedPanel)
        }

    @Test
    fun offlineTheFieldSaysWhyNothingCanBeAddedAndNothingIsTriedAgain() =
        runDesktopComposeUiTest {
            val calendar = TestSection("Calendar rows", TodaySectionState.Failed)
            val tasks = TestSection("Tasks rows", TodaySectionState.Shown)
            showToday(
                listOf(TestModule("calendar", calendar), TestModule("tasks", tasks, TestAdding())),
                offline = Offline(since = null),
            )

            waitFor(hasContentDescription("Add when you're online"))
            onNode(tryAgain).assertDoesNotExist()
        }

    @Test
    fun theNewestNotificationIsNamedWithHowManyMoreThereAre() =
        runDesktopComposeUiTest {
            showToday(emptyList(), unreadNotifications = 3, newestNotification = mention)

            waitFor(hasText("Jan mentioned you") and hasText("And 2 more notifications") and hasRole(Role.Button))
        }

    @Test
    fun theDayToUpdateTheAppByIsTheNextStep() =
        runDesktopComposeUiTest {
            var updates = 0
            val banner = NewerAppBanner.UpdateBy(Instant.parse("2027-01-15T12:00:00Z"))
            showToday(emptyList(), newerApp = NewerAppNoticeState(banner, onUpdate = { updates++ }, onDismiss = {}))

            waitFor(hasText("Update by 15 January"))
            clickOnUiThread(hasText("Update by 15 January") and hasRole(Role.Button))
            waitForIdle()

            assertEquals(1, updates)
        }

    @Test
    fun justSayItShowsOnlyWhereItCanBeUsed() =
        runDesktopComposeUiTest {
            showToday(listOf(TestModule("tasks", todayAdding = TestAdding())), justSayIt = justSayIt(offer = null))
            val field = hasSetTextAction()
            waitFor(field)

            onNode(field).performTextInput(SENTENCE)

            waitFor(hasText("Add “$SENTENCE” as"))
            onNode(hasText("Just say it")).assertDoesNotExist()
        }

    @Test
    fun aSentenceIsSaidByTheArrowCheckedAndAdded() =
        runDesktopComposeUiTest {
            val adding = TestAdding()
            val milk = FakeThing("Milk")
            val bins = FakeThing("Bins")
            showToday(listOf(TestModule("tasks", todayAdding = adding)), justSayIt = justSayIt(milk, bins))
            val field = hasSetTextAction()
            waitFor(field)

            onNode(field).performTextInput(SENTENCE)
            waitFor(hasText("Suggests what to add. Sends this text to Claude"))
            clickOnUiThread(hasContentDescription("Just say it"))
            waitFor(hasText("Claude is reading it"))
            sentences.answer.complete(listOf(anything, anything))
            waitFor(hasText("2 things to add"))
            clickOnUiThread(hasContentDescription("Leave out Bins"))
            waitFor(hasText("1 thing to add"))
            clickOnUiThread(hasText("Add 1"))

            waitFor(hasText("1 added: Milk"))
            assertEquals(1 to 0, milk.tries to bins.tries)
            assertEquals(emptyList(), adding.added)
            onNode(field and hasText(SENTENCE)).assertDoesNotExist()
        }

    @Test
    fun nothingIsAddedBeforeTheChoiceASuggestionWaitsFor() =
        runDesktopComposeUiTest {
            val call = FakeThing("Call", SuggestedChoice(question = "Who is it for?", action = "Choose who", icon = Res.drawable.ic_sun))
            showToday(listOf(TestModule("tasks", todayAdding = TestAdding())), justSayIt = justSayIt(FakeThing("Milk"), call))
            waitFor(hasSetTextAction())
            onNode(hasSetTextAction()).performTextInput(SENTENCE)
            clickOnUiThread(hasContentDescription("Just say it"))
            sentences.answer.complete(listOf(anything, anything))

            waitFor(hasText("Who is it for?", substring = true))
            onNode(hasText("Add 2")).assertDoesNotExist()
            clickOnUiThread(hasText("Choose who"))
            waitFor(hasText("Choosing for Call"))
            clickOnUiThread(hasContentDescription("Close"))
            waitFor(hasText("2 things to add"))
        }

    @Test
    fun aSentenceThatFailedStaysAndIsTriedAgainOnlyWhenAsked() =
        runDesktopComposeUiTest {
            showToday(listOf(TestModule("tasks", todayAdding = TestAdding())), justSayIt = justSayIt(FakeThing("Milk")))
            val field = hasSetTextAction()
            waitFor(field)
            onNode(field).performTextInput(SENTENCE)
            clickOnUiThread(hasContentDescription("Just say it"))
            sentences.answer.completeExceptionally(SayingFailedException(SayingFailure.NotAnswering))

            waitFor(hasText("The AI provider isn't answering", substring = true))
            onNode(field and hasText(SENTENCE)).assertExists()
            onNode(hasContentDescription("Just say it")).assertIsNotEnabled()
            onNode(hasText("Task for you")).assertExists()

            sentences.answer = CompletableDeferred(listOf(anything))
            clickOnUiThread(tryAgain)
            waitFor(hasText("1 thing to add"))
        }

    @Test
    fun offlineTheArrowAddsASentenceByHand() =
        runDesktopComposeUiTest {
            val adding = TestAdding(worksOffline = true)
            showToday(
                listOf(TestModule("tasks", todayAdding = adding)),
                offline = Offline(since = null),
                justSayIt = justSayIt(FakeThing("Milk")),
            )
            waitFor(hasSetTextAction())
            onNode(hasSetTextAction()).performTextInput(SENTENCE)

            clickOnUiThread(hasContentDescription("Add a task"))

            waitFor(hasText("$SENTENCE added"))
            assertEquals(listOf(SENTENCE), adding.added)
        }

    @Test
    fun aSentenceBeingSaidIsBackInTheFieldAfterLeavingToday() =
        runDesktopComposeUiTest {
            var onToday by mutableStateOf(true)
            val holder = justSayIt(FakeThing("Milk"))
            showToday(listOf(TestModule("tasks", todayAdding = TestAdding())), justSayIt = holder, shown = { onToday })
            waitFor(hasSetTextAction())
            onNode(hasSetTextAction()).performTextInput(SENTENCE)
            clickOnUiThread(hasContentDescription("Just say it"))
            waitFor(hasText("Claude is reading it"))

            onToday = false
            waitForIdle()
            onToday = true

            waitFor(hasSetTextAction() and hasText(SENTENCE))
        }

    private val sentences = FakeJustSayItRepository()
    private val anything = Suggestion.Task(title = "", dueDate = null, dueTime = null, person = null)

    /** "Just say it", which answers a sentence with [things], one for each suggestion in turn. */
    private fun justSayIt(
        vararg things: SuggestedThing,
        offer: JustSayItOffer? = JustSayItOffer(sentTo = SentenceReceiver.Claude, needsAdmin = false),
    ): TodayJustSayIt {
        val left = things.iterator()
        return TodayJustSayIt(offer, sentences, listOf(SuggestionSlot { left.next() }))
    }

    private val mention =
        Notification(
            id = "n1",
            namespace = "chat",
            titleKey = "notifications.mention.title",
            bodyKey = "notifications.mention.body",
            params = mapOf("author" to "Jan", "context" to "general"),
            link = "/chat/general",
            createdAt = Instant.parse("2026-12-15T09:15:00Z"),
            readAt = null,
        )

    private fun ComposeUiTest.showToday(
        modules: List<ModuleEntry>,
        offline: Offline? = null,
        unreadNotifications: Int = 0,
        newestNotification: Notification? = null,
        newerApp: NewerAppNoticeState? = null,
        modulesLoaded: () -> TodaySectionState = { TodaySectionState.Shown },
        justSayIt: TodayJustSayIt? = null,
        shown: () -> Boolean = { true },
    ) {
        setContent {
            val screens = rememberSaveableStateHolder()
            if (!shown()) return@setContent
            screens.SaveableStateProvider("today") {
                back.Provide {
                    CalendarStates.Host {
                        val known = modulesLoaded() != TodaySectionState.Loading
                        TodayContent(
                            uiState =
                                TodayUiState(
                                    memberName = "Anna",
                                    now = LocalDateTime(2026, 12, 15, 9, 30),
                                    enabled = if (known) modules else emptyList(),
                                    modules = modulesLoaded(),
                                    mayAddTo = modules.filter { it.todayAdding != null }.map(ModuleEntry::key).toSet(),
                                    unreadNotifications = unreadNotifications,
                                    newestNotification = newestNotification,
                                    offline = offline,
                                    newerApp = newerApp,
                                ),
                            navigator = NoNavigation,
                            justSayIt = justSayIt,
                        )
                    }
                }
            }
        }
    }

    private class TestSection(
        val text: String,
        state: TodaySectionState,
    ) : TodaySection {
        var state by mutableStateOf(state)
        var retries = 0

        override val order: Int = 1

        @Composable
        override fun content(
            navigator: ShellNavigator,
            snackbar: SnackbarHostState,
        ): TodaySectionContent =
            TodaySectionContent(
                state = state,
                onRetry = { retries++ },
                rows = if (state == TodaySectionState.Shown) ({ Text(text) }) else null,
            )
    }

    private class TestAdding(
        private val takesText: Boolean = true,
        override val worksOffline: Boolean = false,
    ) : TodayAdding {
        val added = mutableListOf<String>()
        var fails = false

        override val order: Int = 1
        override val label: StringResource = Res.string.common_nav_today
        override val icon: DrawableResource = Res.drawable.ic_sun

        @Composable
        override fun form(
            navigator: ShellNavigator,
            snackbar: SnackbarHostState,
            onClosed: () -> Unit,
        ): DockPanel = DockPanel(key = "form", title = "New task", onClose = onClosed) { Text("The new task's form") }

        @Composable
        override fun typed(navigator: ShellNavigator): TodayTypedAdding? {
            if (!takesText) return null
            return TodayTypedAdding(label = "Task for you", sendLabel = "Add a task") { text ->
                check(!fails)
                added += text
                "$text added"
            }
        }
    }

    private class TestModule(
        override val key: String,
        override val todaySection: TodaySection? = null,
        override val todayAdding: TodayAdding? = null,
    ) : ModuleEntry {
        override val tab: ModuleTab = TestModules.tasks.tab
        override val rootRoute: Any = key

        override fun NavGraphBuilder.graph(navigator: ShellNavigator) = Unit
    }

    private object NoNavigation : ShellNavigator {
        override fun push(route: Any) = Unit

        override fun back() = Unit

        override fun openModule(moduleKey: String) = Unit

        override fun openNotifications() = Unit

        override fun openLink(path: String) = Unit
    }
}
