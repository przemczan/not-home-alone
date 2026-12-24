package com.nothomealone.documents.ui.today

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.calendar.CalendarStates
import com.nothomealone.data.cache.LoadState
import com.nothomealone.documents.FakeDocumentsRepository.Companion.loaded
import com.nothomealone.documents.FakeDocumentsRepository.Companion.problem
import com.nothomealone.documents.data.ExpiringSoon
import com.nothomealone.documents.ui.DocumentsOnToday
import com.nothomealone.documents.ui.DocumentsStates
import com.nothomealone.documents.ui.documentRowTag
import com.nothomealone.documents.ui.documentsViewer
import com.nothomealone.modules.TodaySectionContent
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.itemactions.NoNavigation
import com.nothomealone.tasks.ui.tap
import com.nothomealone.waitFor
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull

/** Documents on Today: what it opens, and what it says when it didn't load. */
@OptIn(ExperimentalTestApi::class)
class DocumentsTodayTest {
    private val opened = mutableListOf<String>()
    private var retries = 0
    private val tryAgain = hasTestTag("documents-today-try-again")
    private val failed = DocumentsTodayUiState(LoadState.Error(problem(500)), documentsViewer)

    private val navigator =
        object : ShellNavigator by NoNavigation {
            override fun openModule(moduleKey: String) {
                opened += moduleKey
            }

            override fun openLink(path: String) {
                opened += path
            }
        }

    @Test
    fun aRowOpensItsDocumentAndTheLastOneTheRest() =
        runDesktopComposeUiTest(width = 360, height = 1000) {
            val soon = ExpiringSoon(DocumentsStates.manySoon.take(5), total = 8)
            setContent {
                CalendarStates.Host {
                    DocumentsOnToday { documentsTodayContent(DocumentsTodayUiState(loaded(soon), documentsViewer), navigator) {} }
                }
            }

            tap(hasTestTag(documentRowTag("Car inspection")))
            tap(hasText("3 more"))

            assertEquals(listOf("/documents/Car inspection", "documents"), opened)
        }

    @Test
    fun offlineNoneOfThemShow() =
        runDesktopComposeUiTest {
            val soon = ExpiringSoon(DocumentsStates.expiringSoon, total = 3)
            var section: TodaySectionContent? = null
            setContent {
                section = documentsTodayContent(DocumentsTodayUiState(loaded(soon), documentsViewer.copy(offline = true)), navigator) {}
            }
            waitForIdle()

            assertNull(section?.rows)
        }

    @Test
    fun itSaysItDidntLoadBesideWhatDid() =
        runDesktopComposeUiTest {
            setContent {
                CalendarStates.Host { DocumentsOnToday { documentsTodayContent(failed, navigator) { retries++ } } }
            }

            tap(tryAgain)

            assertEquals(1, retries)
        }

    @Test
    fun withNothingLoadedTodayItselfSaysSo() =
        runDesktopComposeUiTest {
            setContent {
                CalendarStates.Host { DocumentsOnToday(alone = true) { documentsTodayContent(failed, navigator) {} } }
            }

            waitFor(hasText("Today didn't load"))
            onNode(tryAgain).assertDoesNotExist()
        }
}
