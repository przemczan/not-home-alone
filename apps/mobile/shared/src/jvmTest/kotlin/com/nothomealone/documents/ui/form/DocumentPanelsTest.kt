package com.nothomealone.documents.ui.form

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import androidx.lifecycle.SavedStateHandle
import com.nothomealone.documents.FakeDocumentsRepository
import com.nothomealone.documents.FakeDocumentsRepository.Companion.changedSince
import com.nothomealone.documents.FakeDocumentsRepository.Companion.document
import com.nothomealone.documents.data.DocumentCategory
import com.nothomealone.documents.data.FamilyDocument
import com.nothomealone.documents.ui.DocumentPanelHost
import com.nothomealone.documents.ui.documentsViewer
import com.nothomealone.documents.ui.renew.RenewViewModel
import com.nothomealone.documents.ui.renew.renewPanel
import com.nothomealone.files.upload.FakeUploadQueue
import com.nothomealone.files.upload.JvmFilePickers
import com.nothomealone.files.upload.PickedFile
import com.nothomealone.files.upload.UploadState
import com.nothomealone.tasks.ui.tap
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.waitFor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.datetime.LocalDate
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

/** A document's form and Renew in the dock, on their view models over the fake repository and upload queue. */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class DocumentPanelsTest {
    private val repository = FakeDocumentsRepository()
    private val queue = FakeUploadQueue()
    private val saved = mutableListOf<FamilyDocument>()
    private var closed = 0
    private var renewedInstead = 0
    private var open by mutableStateOf(true)

    private val title = hasTestTag("document-form-title")
    private val save = hasTestTag("document-form-save")

    @BeforeTest
    fun setMain() {
        // The view models' changes apply at once on the test's thread.
        Dispatchers.setMain(UnconfinedTestDispatcher())
        JvmFilePickers.next = listOf(PickedFile("/photos/passport.jpg"))
    }

    @AfterTest
    fun reset() {
        JvmFilePickers.next = null
        Dispatchers.resetMain()
    }

    /** The form open on [request], tall enough that nothing scrolls. */
    private fun form(
        request: DocumentFormRequest = DocumentFormRequest.New(),
        block: ComposeUiTest.(DocumentFormViewModel) -> Unit,
    ) = runDesktopComposeUiTest(width = 400, height = 1400) {
        val viewModel = DocumentFormViewModel(request, TRAY, SavedStateHandle(), repository, queue, flowOf(documentsViewer))
        setContent {
            NhaTheme {
                DocumentPanelHost { snackbar ->
                    if (!open) return@DocumentPanelHost null
                    documentFormPanel(
                        request = request,
                        tray = TRAY,
                        snackbar = snackbar,
                        onClose = {
                            closed++
                            open = false
                        },
                        onSaved = {
                            saved += it
                            open = false
                        },
                        onRenewInstead = { renewedInstead++ },
                        viewModel = viewModel,
                    )
                }
            }
        }
        waitFor(save)
        block(viewModel)
    }

    @Test
    fun whatIsMissingIsSaidAndTheRestIsSentOnceItsFileIsOnTheServer() =
        form {
            tap(save)
            waitFor(hasText("Give it a title."))
            waitFor(hasText("Add at least one photo or PDF."))
            assertEquals(emptyList(), repository.calls)

            onNode(title).performTextInput("My passport")
            tap(hasText("Camera"))
            waitFor(hasText("Sending 1 of 1"))
            onNode(hasText("Sending 1 of 1")).assertIsNotEnabled()

            queue.setState("u1", UploadState.Uploaded("s1"))
            waitFor(hasText("Add the document"))
            tap(save)
            waitUntil { saved.size == 1 }
            assertEquals(listOf("add My passport s1"), repository.calls)
        }

    @Test
    fun aPickerReturnsToTheFormWithWhatWasTyped() =
        form { viewModel ->
            onNode(title).performTextInput("My passport")
            tap(hasTestTag("document-form-category"))
            tap(hasText("Passports and IDs"))
            tap(hasText("Set Passports and IDs"))
            tap(hasTestTag("document-form-date"))
            tap(hasText("10 years"))
            tap(hasText("Set 22 Dec 2036"))

            onNode(title).assert(hasText("My passport"))
            assertEquals(
                DocumentDraft("My passport", DocumentCategory.Identity, LocalDate(2036, 12, 22)),
                viewModel.uiState.value.draft,
            )
        }

    @Test
    fun aFormGivenUpAsksFirstAndLetsGoOfItsFiles() =
        form {
            tap(hasText("Photos"))
            waitFor(hasText("passport.jpg"))
            tap(hasContentDescription("Close"))
            assertEquals(0, closed)

            tap(hasText("Discard the changes"))
            assertEquals(1, closed)
            assertTrue(queue.trays.value.isEmpty())
        }

    @Test
    fun theMemberDecidesWhoseVersionStays() =
        form(DocumentFormRequest.Edit(document())) {
            repository.stored = document(version = 2, note = "Booked").copy(updatedBy = "m2")
            repository.failures += changedSince
            onNode(title).performTextReplacement("Inspection")
            tap(save)
            waitFor(hasText("Tomek changed this document too"))

            tap(hasText("Save mine over it"))
            waitUntil { saved.size == 1 }
            assertEquals("save d1 v2 Inspection a,b", repository.calls.last())
        }

    @Test
    fun openingTheirVersionLetsGoOfTheChanges() =
        form(DocumentFormRequest.Edit(document())) {
            repository.stored = document(version = 2, note = "Booked").copy(updatedBy = "m2")
            repository.failures += changedSince
            onNode(title).performTextReplacement("Inspection")
            tap(save)
            tap(hasText("Open Tomek’s version"))

            assertEquals(1, closed)
            assertTrue(saved.isEmpty())
        }

    @Test
    fun aRemovedFileCanBeRenewedInsteadAndTypedChangesAskFirst() =
        form(DocumentFormRequest.Edit(document())) {
            tap(hasContentDescription("Remove b.pdf"))
            waitFor(hasText("Save and delete 1 file"))
            onNode(title).performTextReplacement("Inspection")
            tap(hasText("Renew instead"))
            assertEquals(0, renewedInstead)

            tap(hasText("Discard the changes"))
            assertEquals(1, renewedInstead)
        }

    @Test
    fun aFileIsMovedWithoutDragging() =
        form(DocumentFormRequest.Edit(document())) { viewModel ->
            tap(hasText("b.pdf"))
            tap(hasText("Move b.pdf up"))
            waitFor(save)
            assertEquals(listOf("b", "a"), viewModel.uiState.value.files.fileIds)
        }

    @Test
    fun renewTakesOnlyALaterDate() =
        runDesktopComposeUiTest(width = 400, height = 1400) {
            val viewModel = RenewViewModel(document(), TRAY, SavedStateHandle(), repository, queue, flowOf(documentsViewer))
            viewModel.files.onPicked(listOf(PickedFile("/photos/stamp.jpg")))
            queue.setState("u1", UploadState.Uploaded("s1"))
            setContent {
                NhaTheme {
                    DocumentPanelHost { renewPanel(document(), TRAY, it, onClose = {}, onRenewed = { saved += it }, viewModel = viewModel) }
                }
            }
            tap(hasTestTag("document-renew-date"))
            tap(hasTestTag("date-2027-01-02"))
            tap(hasTestTag("document-date-set"))
            waitFor(hasText("Pick a date after 3 Jan 2027, the one it has now."))
            onNode(hasText("Renew")).assertIsNotEnabled()

            tap(hasTestTag("document-renew-date"))
            tap(hasText("2 years"))
            tap(hasTestTag("document-date-set"))
            tap(hasTestTag("document-renew"))
            waitUntil { saved.size == 1 }
            assertEquals(listOf("renew d1 v1 2028-12-22 s1"), repository.calls)
        }

    private companion object {
        const val TRAY = "document-form/1"
    }
}
