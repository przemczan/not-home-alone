package com.nothomealone.documents.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performScrollToIndex
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.calendar.CalendarFixture
import com.nothomealone.calendar.CalendarStates
import com.nothomealone.data.cache.LoadState
import com.nothomealone.documents.FakeDocumentsRepository.Companion.loaded
import com.nothomealone.documents.FakeDocumentsRepository.Companion.problem
import com.nothomealone.documents.data.DocumentCategory
import com.nothomealone.documents.data.DocumentMember
import com.nothomealone.documents.data.DocumentPeople
import com.nothomealone.documents.data.DocumentSharing
import com.nothomealone.documents.data.DocumentSummary
import com.nothomealone.documents.data.DocumentsViewer
import com.nothomealone.documents.data.ExpiringSoon
import com.nothomealone.documents.ui.today.DocumentsTodayUiState
import com.nothomealone.documents.ui.today.documentsTodayContent
import com.nothomealone.shell.itemactions.NoNavigation
import com.nothomealone.tasks.ui.tap
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import java.util.Locale
import kotlin.test.AfterTest
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail

/**
 * The list in its states and Documents on Today, in light and dark, on a 360 × 780 dp phone and at 200% text size, as
 * `screenshots/screens/documents-<name>-<light|dark>.png`.
 */
@OptIn(ExperimentalTestApi::class)
class DocumentsScreenshotTest {
    private class Scene(
        val fontScale: Float = 1f,
        val language: String = "en",
        val act: ComposeUiTest.() -> Unit = {},
        val content: @Composable () -> Unit,
    )

    private val systemLocale = Locale.getDefault()

    @AfterTest
    fun reset() = Locale.setDefault(systemLocale)

    private fun list(
        documents: List<DocumentSummary> = DocumentsStates.family,
        state: LoadState<List<DocumentSummary>> = loaded(documents),
        category: DocumentCategory? = null,
        found: List<DocumentSummary> = emptyList(),
        viewer: DocumentsViewer = documentsViewer,
        fontScale: Float = 1f,
        language: String = "en",
        act: ComposeUiTest.() -> Unit = {},
    ) = Scene(fontScale, language, act) {
        DocumentsContent(DocumentsUiState(state, category, FoundDocuments.Found(found), viewer), DocumentsScreenActions())
    }

    private fun today(
        state: LoadState<ExpiringSoon>,
        fontScale: Float = 1f,
    ) = Scene(fontScale) {
        DocumentsOnToday { documentsTodayContent(DocumentsTodayUiState(state, documentsViewer), NoNavigation) {} }
    }

    private fun typing(text: String): ComposeUiTest.() -> Unit = { onNode(hasSetTextAction()).performTextInput(text) }

    /** Ola, a Child with view, who sees what is shared with her or with the family. */
    private val ola =
        documentsViewer.copy(
            people =
                DocumentPeople(
                    members = CalendarFixture.members.associateBy { it.id },
                    withAccess = CalendarFixture.members.map { DocumentMember(it.id, it.displayName) },
                    ownId = "m4",
                ),
            mayAdd = false,
        )
    private val olas = DocumentsStates.family.filter { it.sharing == DocumentSharing.Family || "m4" in it.chosenMemberIds }

    private val scenes: Map<String, Scene> =
        mapOf(
            "list" to list(),
            "list-text-200" to list(fontScale = 2f),
            "list-polish" to list(DocumentsStates.many, language = "pl"),
            "list-many" to list(DocumentsStates.many),
            "list-many-end" to list(DocumentsStates.many) { onNode(hasTestTag("documents-list")).performScrollToIndex(MANY_LAST_ROW) },
            "list-options" to list { tap(hasContentDescription("More options")) },
            "list-category" to list(category = DocumentCategory.Identity),
            "list-category-none" to list(category = DocumentCategory.Money),
            "list-found" to list(found = listOf(0, 1, 3).map { DocumentsStates.family[it] }, act = typing("in")),
            "list-nothing-found" to list(act = typing("Dishwasher")),
            "list-loading" to list(state = LoadState.Loading, act = { mainClock.advanceTimeBy(400) }),
            "list-empty" to list(emptyList()),
            "list-not-loaded" to list(state = LoadState.Error(problem(500))),
            "list-offline" to list(viewer = documentsViewer.copy(offline = true)),
            "list-view-only" to list(olas, viewer = ola),
            "list-view-only-empty" to list(emptyList(), viewer = ola),
            "today" to today(loaded(ExpiringSoon(DocumentsStates.expiringSoon, total = 3))),
            "today-many" to today(loaded(ExpiringSoon(DocumentsStates.manySoon.take(5), total = 8))),
            "today-not-loaded" to today(LoadState.Error(problem(500))),
            "today-not-loaded-text-200" to today(LoadState.Error(problem(500)), fontScale = 2f),
        )

    @Test
    fun everyStateLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            Locale.setDefault(Locale.forLanguageTag(scene.language))
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/documents-$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = HEIGHT) {
                        setContent {
                            CalendarStates.Host(mode) {
                                WithFontScale(scene.fontScale) {
                                    Box(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background)) { scene.content() }
                                }
                            }
                        }
                        waitForIdle()
                        scene.act(this)
                        waitForIdle()
                        onAllNodes(isRoot()).onLast().captureRoboImage(path)
                    }
                } catch (error: AssertionError) {
                    failures += "$path: ${error.message}"
                } catch (error: Exception) {
                    fail("$path couldn't be rendered", error)
                }
            }
        }
        assertTrue(failures.isEmpty(), "These screenshots differ from the recorded ones:\n${failures.joinToString("\n")}")
    }

    private companion object {
        const val WIDTH = 360
        const val HEIGHT = 780

        /** Four titles, 8 rows that expire soon, then five rows and how many more in each other group. */
        const val MANY_LAST_ROW = 29
    }
}
