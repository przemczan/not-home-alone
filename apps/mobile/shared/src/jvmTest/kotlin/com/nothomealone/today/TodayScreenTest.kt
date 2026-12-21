package com.nothomealone.today

import androidx.compose.runtime.Composable
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import androidx.navigation.NavGraphBuilder
import com.composeunstyled.Text
import com.nothomealone.calendar.CalendarStates
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.ModuleTab
import com.nothomealone.modules.TodayCard
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.waitFor
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.datetime.LocalDateTime
import kotlin.test.Test

/** Today draws the cards with something to show, and says so once none has anything. */
@OptIn(ExperimentalTestApi::class)
class TodayScreenTest {
    private val nothingNeedsAttention = hasText("Nothing needs your attention.")

    @Test
    fun cardsWithNothingToShowArentDrawnAndTheEmptyStateWaitsForTheLoadingOnes() =
        runDesktopComposeUiTest {
            val tasks = TestCard("Tasks card", hasContent = false)
            val calendar = TestCard("Calendar card", hasContent = null)
            val notes = TestCard("Notes card", hasContent = true)
            showToday(tasks, calendar, notes)

            waitFor(hasText("Notes card"))
            // Still loading, the calendar's card is drawn with its skeleton.
            onNode(hasText("Calendar card")).assertExists()
            onNode(hasText("Tasks card")).assertDoesNotExist()

            notes.state.value = false
            waitForIdle()
            onNode(nothingNeedsAttention).assertDoesNotExist()

            calendar.state.value = false
            waitFor(nothingNeedsAttention)
            onNode(hasText("Nothing for today")).assertExists()
            onNode(hasText("Calendar card")).assertDoesNotExist()
        }

    private fun ComposeUiTest.showToday(vararg cards: TestCard) {
        setContent {
            CalendarStates.Host {
                TodayContent(
                    familyName = "Nowakowie",
                    memberName = "Anna",
                    now = LocalDateTime(2026, 12, 15, 9, 30),
                    enabled = cards.mapIndexed { index, card -> TestModule("module-$index", card) },
                    navigator = NoNavigation,
                )
            }
        }
    }

    private class TestCard(
        val text: String,
        hasContent: Boolean?,
    ) : TodayCard {
        val state = MutableStateFlow(hasContent)

        @Composable
        override fun hasContent(): StateFlow<Boolean?> = state

        @Composable
        override fun Content(navigator: ShellNavigator) = Text(text)
    }

    private class TestModule(
        override val key: String,
        override val todayCard: TodayCard,
    ) : ModuleEntry {
        override val tab: ModuleTab? = null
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
