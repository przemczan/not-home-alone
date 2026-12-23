package com.nothomealone.states

import androidx.compose.foundation.layout.size
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.v2.runComposeUiTest
import androidx.compose.ui.unit.dp
import com.composeunstyled.Text
import com.nothomealone.admin.FamilyRow
import com.nothomealone.admin.NotOpenContent
import com.nothomealone.admin.members.MembersStates
import com.nothomealone.data.api.ApiProblem
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.data.cache.LoadState
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.hasRole
import com.nothomealone.ui.theme.NhaTheme
import io.ktor.http.headersOf
import kotlinx.coroutines.CompletableDeferred
import kotlinx.datetime.TimeZone
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.time.Instant

@OptIn(ExperimentalTestApi::class)
class ScreenStateTest {
    private val loadedAt = Instant.parse("2026-12-15T08:30:00Z")
    private val unreachable = java.io.IOException("No route to host")

    private fun button(text: String) = hasText(text) and hasRole(Role.Button)

    private fun androidx.compose.ui.test.ComposeUiTest.show(
        state: LoadState<List<String>>,
        onRetry: suspend () -> Unit = {},
    ) {
        setContent {
            NhaTheme {
                ScreenState(
                    state = state,
                    errorTitle = "Couldn't load the notes",
                    onRetry = onRetry,
                    skeleton = { Skeleton(Modifier.size(48.dp).testTag("skeleton")) },
                    isEmpty = { it.isEmpty() },
                    empty = { Text("No notes yet") },
                    timeZone = TimeZone.UTC,
                ) { notes -> notes.forEach { Text(it) } }
            }
        }
    }

    @Test
    fun loadingShowsTheSkeleton() =
        runComposeUiTest {
            show(LoadState.Loading)
            onNode(hasTestTag("skeleton")).assertExists()
        }

    @Test
    fun contentShows() =
        runComposeUiTest {
            show(LoadState.Content(listOf("Christmas menu"), loadedAt))
            onNode(hasText("Christmas menu")).assertIsDisplayed()
            onNode(hasText("Couldn't refresh", substring = true)).assertDoesNotExist()
        }

    @Test
    fun emptyContentShowsTheEmptyState() =
        runComposeUiTest {
            show(LoadState.Content(emptyList(), loadedAt))
            onNode(hasText("No notes yet")).assertIsDisplayed()
        }

    @Test
    fun anErrorWithNothingLoadedSaysWhatFailedAndWhy() =
        runComposeUiTest {
            var retries = 0
            show(LoadState.Error(unreachable), onRetry = { retries++ })

            onNode(hasText("Couldn't load the notes") and isHeading()).assertIsDisplayed()
            onNode(hasText("Can't reach the server. Check your connection and try again.")).assertIsDisplayed()
            onNode(button("Try again")).performClick()
            waitForIdle()
            assertEquals(1, retries)
        }

    @Test
    fun aServerErrorSaysTheServerCouldntAnswer() =
        runComposeUiTest {
            val problem = ApiProblem(type = "about:blank", title = "Internal Server Error", status = 500)
            show(LoadState.Error(ApiProblemException(problem, headersOf())))
            onNode(hasText("The server couldn't answer. Try again in a moment.")).assertIsDisplayed()
        }

    @Test
    fun tryAgainCantBeTappedTwiceWhileRetrying() =
        runComposeUiTest {
            val done = CompletableDeferred<Unit>()
            var retries = 0
            show(LoadState.Error(unreachable), onRetry = {
                retries++
                done.await()
            })

            onNode(button("Try again")).performClick()
            onNode(button("Try again")).performClick()
            waitForIdle()
            assertEquals(1, retries)
            done.complete(Unit)
        }

    @Test
    fun aFailedRefreshKeepsTheContentUnderWhenItWasLoaded() =
        runComposeUiTest {
            var retries = 0
            show(LoadState.Content(listOf("Christmas menu"), loadedAt, staleError = unreachable), onRetry = { retries++ })

            onNode(hasText("Christmas menu")).assertIsDisplayed()
            onNode(hasText("Couldn't refresh. Showing what was loaded at 08:30.")).assertIsDisplayed()
            onNode(button("Try again")).performClick()
            waitForIdle()
            assertEquals(1, retries)
        }

    @Test
    fun theBannerLeavesOnceARefreshSucceeds() =
        runComposeUiTest {
            var state: LoadState<List<String>> by mutableStateOf(LoadState.Content(listOf("A"), loadedAt, staleError = unreachable))
            setContent {
                NhaTheme {
                    ScreenState(state = state, errorTitle = "", onRetry = {}, skeleton = {}) { notes -> notes.forEach { Text(it) } }
                }
            }
            onNode(hasText("Couldn't refresh", substring = true)).assertExists()
            state = LoadState.Content(listOf("A"), loadedAt)
            waitForIdle()
            onNode(hasText("Couldn't refresh", substring = true)).assertDoesNotExist()
        }

    @Test
    fun aSwitchedOffModuleOffersToday() =
        runComposeUiTest {
            var today = 0
            setContent { NhaTheme { SwitchedOffScreen(module = "Tasks", onGoToToday = { today++ }, onBack = {}) } }

            onNode(hasText("Tasks is switched off") and isHeading()).assertIsDisplayed()
            onNode(hasText("An admin can switch it on again in Settings › Family.")).assertIsDisplayed()
            onNode(button("Go to Today")).performClick()
            assertEquals(1, today)
        }

    @Test
    fun aScreenNotOpenToTheViewerSaysWhomToAsk() =
        runComposeUiTest {
            var today = 0
            var viewer by mutableStateOf(MembersStates.tomekViewer)
            var row by mutableStateOf(FamilyRow.Backups)
            setContent {
                NhaTheme { NotOpenContent("Backups", row, viewer, listOf(MembersStates.anna), onGoToToday = { today++ }, onBack = {}) }
            }

            onNode(hasText("Backups")).assertIsDisplayed()
            onNode(hasText("Not open to you")).assertIsDisplayed()
            onNode(hasText("Only admins see this") and isHeading()).assertIsDisplayed()
            onNode(hasText("Ask Anna if you need it.")).assertIsDisplayed()
            onNode(button("Go to Today")).performClick()
            assertEquals(1, today)

            // An admin who doesn't act as one yet needs nobody else.
            viewer = MembersStates.annaViewer.copy(secondFactorEnrolmentRequired = true)
            waitForIdle()
            onNode(hasText("You act as a Parent, not an admin, until you add a passkey or an authenticator app.")).assertIsDisplayed()

            row = FamilyRow.Members
            waitForIdle()
            onNode(hasText("Ask a Parent if you need it.")).assertIsDisplayed()
        }
}
