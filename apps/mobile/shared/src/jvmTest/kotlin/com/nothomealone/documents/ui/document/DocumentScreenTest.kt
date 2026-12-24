package com.nothomealone.documents.ui.document

import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import androidx.lifecycle.SavedStateHandle
import com.nothomealone.documents.DocumentRoute
import com.nothomealone.documents.DocumentsRoute
import com.nothomealone.documents.FakeDocumentsRepository
import com.nothomealone.documents.FakeDocumentsRepository.Companion.document
import com.nothomealone.documents.FakeDocumentsRepository.Companion.file
import com.nothomealone.documents.FakeDocumentsRepository.Companion.loaded
import com.nothomealone.documents.FakeDocumentsRepository.Companion.problem
import com.nothomealone.documents.data.DocumentActions
import com.nothomealone.documents.data.DocumentSharing
import com.nothomealone.documents.data.FamilyDocument
import com.nothomealone.documents.ui.documentsViewer
import com.nothomealone.documents.ui.form.DocumentFormViewModel
import com.nothomealone.files.FakeFileTransfers
import com.nothomealone.files.upload.FakeUploadQueue
import com.nothomealone.files.upload.JvmFilePickers
import com.nothomealone.files.upload.PickedFile
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.itemactions.NoNavigation
import com.nothomealone.tasks.ui.tap
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.datetime.LocalDate
import org.koin.compose.KoinIsolatedContext
import org.koin.core.module.dsl.viewModel
import org.koin.dsl.koinApplication
import org.koin.dsl.module
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals

/** One document's screen on its view model over the fake repository, as Anna on 22 December 2026. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class DocumentScreenTest {
    private val repository = FakeDocumentsRepository()
    private val queue = FakeUploadQueue()
    private val viewer = MutableStateFlow(documentsViewer)
    private val moves = mutableListOf<String>()

    /** What Android keeps of the form. */
    private val savedState = SavedStateHandle()

    private val navigator =
        object : ShellNavigator by NoNavigation {
            override fun back() {
                moves += "back"
            }

            override fun backTo(route: Any): Boolean =
                (route == DocumentsRoute || route == DocumentRoute("d1", added = true)).also {
                    if (it) {
                        moves +=
                            "$route"
                    }
                }
        }

    private val koin =
        koinApplication {
            modules(
                module {
                    viewModel { params ->
                        DocumentFormViewModel(params.get(), params.get(), savedState, repository, queue, viewer)
                    }
                },
            )
        }

    private val main = hasTestTag("document-main")
    private val photo = hasContentDescription("Open a.jpg")
    private val gone = hasText("This document is no longer shared with you")

    @BeforeTest
    fun setMain() = Dispatchers.setMain(UnconfinedTestDispatcher())

    @AfterTest
    fun reset() {
        JvmFilePickers.next = null
        koin.close()
        Dispatchers.resetMain()
    }

    private fun annas(
        sharing: DocumentSharing = DocumentSharing.Family,
        expiresOn: LocalDate? = LocalDate(2027, 1, 3),
    ): FamilyDocument =
        document(expiresOn = expiresOn, files = listOf(file("a", photo = true), file("b")), note = "Bring cash")
            .run { copy(summary = summary.copy(ownerId = "m1", sharing = sharing)) }

    /** The screen of [document], tall enough that nothing scrolls. */
    private fun screen(
        document: FamilyDocument = annas(),
        added: Boolean = false,
        block: ComposeUiTest.() -> Unit,
    ) = runDesktopComposeUiTest(width = 400, height = 1400) {
        repository.documentState.value = loaded(document)
        val viewModel = DocumentViewModel("d1", repository, FakeFileTransfers(), queue, viewer)
        setContent {
            NhaTheme { KoinIsolatedContext(koin) { DocumentScreen("d1", added, navigator, viewModel) } }
        }
        waitFor(main)
        block()
    }

    private fun ComposeUiTest.loseSight() {
        repository.documentState.value = loaded(annas(), staleError = problem(404))
        waitFor(gone)
        listOf("Car inspection", "Bring cash", "b.pdf").forEach { onNode(hasText(it, substring = true)).assertDoesNotExist() }
    }

    private fun ComposeUiTest.assertNone(vararg texts: String) =
        texts.forEach {
            onNode(hasText(it)).assertDoesNotExist()
            onNode(hasContentDescription(it)).assertDoesNotExist()
        }

    @Test
    fun onceGoneTheOpenPhotoClosesAndNothingOfItShows() =
        screen {
            tap(photo)
            waitFor(hasTestTag("document-photo-save"))

            loseSight()

            onNode(hasTestTag("document-photo-save")).assertDoesNotExist()
            tap(hasTestTag("document-all"))
            assertEquals(listOf("$DocumentsRoute"), moves)
        }

    @Test
    fun onceGoneTheOpenFormClosesAndItsPickedFilesGo() =
        screen {
            JvmFilePickers.next = listOf(PickedFile("/photos/stamp.jpg"))
            tap(hasContentDescription("Edit"))
            tap(hasText("Add more files"))
            tap(hasText("Photos"))
            waitUntil { queue.trays.value.isNotEmpty() }

            loseSight()

            onNode(hasTestTag("document-form-save")).assertDoesNotExist()
            waitUntil { queue.trays.value.isEmpty() }
            assertEquals(emptySet(), savedState.keys())
        }

    @Test
    fun offlineHidesTheDocumentButKeepsTheOpenForm() =
        screen {
            tap(hasContentDescription("Edit"))
            waitFor(hasTestTag("document-form-title"))

            viewer.value = documentsViewer.copy(offline = true)

            waitFor(hasText("Save when you’re online"))
            onNode(hasTestTag("document-form-title")).assert(hasText("Car inspection"))
            onNode(photo).assertDoesNotExist()
        }

    @Test
    fun aMemberWhoOnlyReadsItIsOfferedNoChange() =
        screen(annas().copy(actions = DocumentActions(edit = false, share = false, remind = false, makePrivate = false, delete = false))) {
            waitFor(hasText("Open the file"))
            tap(hasTestTag("document-who-sees"))
            assertNone("Edit", "Renew")
            tap(hasContentDescription("More options"))
            waitFor(hasText("Save every file to this phone"))
            assertNone("Reminders", "Delete the document")
        }

    @Test
    fun renewLeadsOnceItIsDueElseEdit() {
        screen { onNode(hasText("Renew")).assertExists() }
        screen(annas(expiresOn = LocalDate(2027, 6, 3))) { onNode(hasText("Edit")).assertExists() }
    }

    @Test
    fun deletingAsksFirstThenGoesBack() =
        screen {
            tap(hasContentDescription("More options"))
            tap(hasTestTag("document-delete"))
            waitFor(hasText("Delete Car inspection?"))
            assertEquals(emptyList(), repository.calls)

            tap(hasText("Delete the document"))
            waitUntil { moves == listOf("back") }
            assertEquals(listOf("delete d1"), repository.calls)
        }

    @Test
    fun sharingSendsThePicksAndSaysWhoLosesSight() =
        screen {
            tap(hasTestTag("document-who-sees"))
            tap(hasText("Chosen"))
            waitFor(hasText("Pick at least one person"))
            tap(hasTestTag("document-pick-m2"))
            waitFor(hasText("lose sight of it, and any reminders they get stop: Jan and Ola", substring = true))
            tap(hasText("Share with Tomek"))
            waitUntil { repository.calls == listOf("share d1 chosen m2") }
            waitFor(hasText("Who sees it is changed"))
        }

    @Test
    fun aDocumentJustAddedOffersToShareItOnce() =
        screen(annas(sharing = DocumentSharing.Private), added = true) {
            tap(hasText("Share with the family"))
            tap(hasTestTag("document-share"))
            waitUntil { repository.calls == listOf("share d1 family ") }
            waitFor(hasText("Who sees it is changed"))
            waitUntil { onAllNodes(hasText("Share with the family")).fetchSemanticsNodes().isEmpty() }
        }

    @Test
    fun remindersAreSentAsPicked() =
        screen {
            tap(hasTestTag("document-reminders"))
            tap(hasText("1 week"))
            tap(hasTestTag("document-pick-m2"))
            tap(hasTestTag("document-reminders-save"))
            waitUntil { repository.calls == listOf("remind d1 1-month m2") }
        }

    private fun version(
        versionId: String,
        block: ComposeUiTest.() -> Unit,
    ) = runDesktopComposeUiTest(width = 400, height = 1400) {
        repository.documentState.value = loaded(annas())
        val viewModel = DocumentViewModel("d1", repository, FakeFileTransfers(), queue, viewer)
        setContent { NhaTheme { DocumentVersionScreen("d1", versionId, navigator, viewModel) } }
        block()
    }

    @Test
    fun aVersionNoLongerThereSaysSoAndOpensTheDocumentBeneath() =
        version("v9") {
            waitFor(hasText("This version is gone"))
            tap(hasTestTag("document-open-current"))
            assertEquals(listOf("${DocumentRoute("d1", added = true)}"), moves)
        }
}
