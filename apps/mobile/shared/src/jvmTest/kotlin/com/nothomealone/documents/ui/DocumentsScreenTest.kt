package com.nothomealone.documents.ui

import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import androidx.lifecycle.SavedStateHandle
import com.nothomealone.calendar.CalendarStates
import com.nothomealone.documents.DocumentRoute
import com.nothomealone.documents.FakeDocumentsRepository
import com.nothomealone.documents.FakeDocumentsRepository.Companion.loaded
import com.nothomealone.documents.data.DocumentSummary
import com.nothomealone.documents.ui.form.DocumentFormViewModel
import com.nothomealone.files.upload.FakeUploadQueue
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.itemactions.NoNavigation
import com.nothomealone.tasks.ui.tap
import com.nothomealone.waitFor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import org.koin.compose.KoinIsolatedContext
import org.koin.core.module.dsl.viewModel
import org.koin.dsl.koinApplication
import org.koin.dsl.module
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals

/** The list's screen on its view model over the fake repository, as Anna on 22 December 2026. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class DocumentsScreenTest {
    private val repository = FakeDocumentsRepository()
    private val queue = FakeUploadQueue()
    private val viewer = MutableStateFlow(documentsViewer)
    private val pushed = mutableListOf<Any>()

    private val navigator =
        object : ShellNavigator by NoNavigation {
            override fun push(route: Any) {
                pushed += route
            }
        }

    private val koin =
        koinApplication {
            modules(
                module {
                    viewModel { params ->
                        DocumentFormViewModel(params.get(), params.get(), SavedStateHandle(), repository, queue, viewer)
                    }
                },
            )
        }

    private val field = hasSetTextAction()
    private val addTyped = hasTestTag("documents-add-typed")
    private val newDocument = hasContentDescription("New document")

    @BeforeTest
    fun setMain() = Dispatchers.setMain(UnconfinedTestDispatcher())

    @AfterTest
    fun reset() {
        koin.close()
        Dispatchers.resetMain()
    }

    /** The screen over [documents], tall enough that nothing scrolls. */
    private fun screen(
        documents: List<DocumentSummary> = DocumentsStates.family,
        block: ComposeUiTest.() -> Unit,
    ) = runDesktopComposeUiTest(width = 400, height = 3200) {
        repository.documentsState.value = loaded(documents)
        val viewModel = DocumentsViewModel(repository, queue, viewer)
        setContent {
            CalendarStates.Host { KoinIsolatedContext(koin) { DocumentsScreen(navigator, viewModel) } }
        }
        waitFor(hasText(documents.first().title))
        block()
    }

    @Test
    fun whatIsTypedFindsADocumentOrNamesANewOneWhoseFormOutlivesTheConnection() =
        screen {
            repository.found = DocumentsStates.expiringSoon.take(1)
            onNode(field).performTextInput("ins")
            waitFor(hasTestTag("document-found-Home insurance"))

            tap(addTyped)
            waitFor(hasSetTextAction() and hasText("ins"))

            viewer.value = documentsViewer.copy(offline = true)
            waitFor(hasText("Save when you’re online"))
            onNode(hasSetTextAction() and hasText("ins")).assertExists()
        }

    @Test
    fun aMemberWhoOnlyViewsFindsButCantAdd() {
        viewer.value = documentsViewer.copy(mayAdd = false)
        screen {
            onNode(newDocument).assertDoesNotExist()
            repository.found = DocumentsStates.expiringSoon.take(1)
            onNode(field).performTextInput("ins")
            waitFor(hasTestTag("document-found-Home insurance"))
            onNode(addTyped).assertDoesNotExist()

            tap(hasTestTag("document-found-Home insurance"))
            waitUntil { pushed.isNotEmpty() }
            assertEquals(listOf<Any>(DocumentRoute("Home insurance")), pushed)
        }
    }

    @Test
    fun offlineNoDocumentShowsAndNothingCanBeAdded() =
        screen {
            viewer.value = documentsViewer.copy(offline = true)
            waitFor(hasText("Documents need a connection"))

            DocumentsStates.family.forEach { onNode(hasText(it.title)).assertDoesNotExist() }
            onNode(hasContentDescription("Add when you’re online")).assertIsNotEnabled()
            onNode(newDocument).assertDoesNotExist()
        }

    @Test
    fun longGroupsFoldButWhatExpiresSoonShowsWhole() =
        screen(DocumentsStates.many) {
            DocumentsStates.manySoon.forEach { onNode(hasTestTag(documentRowTag(it.title))).assertExists() }
            onNode(hasTestTag(documentRowTag("Certificate 6"))).assertDoesNotExist()

            tap(hasText("9 more in No date"))

            waitFor(hasTestTag(documentRowTag("Certificate 6")))
            onNode(hasText("26 more in Later")).assertExists()
        }
}
