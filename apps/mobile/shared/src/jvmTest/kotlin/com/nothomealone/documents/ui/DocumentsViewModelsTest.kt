package com.nothomealone.documents.ui

import androidx.lifecycle.SavedStateHandle
import com.nothomealone.documents.FakeDocumentsRepository
import com.nothomealone.documents.FakeDocumentsRepository.Companion.changedSince
import com.nothomealone.documents.FakeDocumentsRepository.Companion.document
import com.nothomealone.documents.FakeDocumentsRepository.Companion.file
import com.nothomealone.documents.FakeDocumentsRepository.Companion.loaded
import com.nothomealone.documents.FakeDocumentsRepository.Companion.problem
import com.nothomealone.documents.data.DocumentPeople
import com.nothomealone.documents.data.DocumentsViewer
import com.nothomealone.documents.data.ExpiringSoon
import com.nothomealone.documents.ui.document.DocumentAction
import com.nothomealone.documents.ui.document.DocumentNotice
import com.nothomealone.documents.ui.document.DocumentViewModel
import com.nothomealone.documents.ui.form.DocumentFormRequest
import com.nothomealone.documents.ui.form.DocumentFormViewModel
import com.nothomealone.documents.ui.form.FormFile
import com.nothomealone.documents.ui.renew.ChangedMeanwhile
import com.nothomealone.documents.ui.renew.RenewViewModel
import com.nothomealone.documents.ui.today.DocumentsTodayViewModel
import com.nothomealone.files.FakeFileTransfers
import com.nothomealone.files.upload.FakeUploadQueue
import com.nothomealone.files.upload.PickedFile
import com.nothomealone.files.upload.UploadState
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import kotlinx.datetime.LocalDate
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** The view models under the Documents screens: search, access lost, and the form and Renew over a document changed meanwhile. */
@OptIn(ExperimentalCoroutinesApi::class)
class DocumentsViewModelsTest {
    private val dispatcher = UnconfinedTestDispatcher()
    private val repository = FakeDocumentsRepository()
    private val queue = FakeUploadQueue()
    private val transfers = FakeFileTransfers()
    private val viewer = MutableStateFlow(DocumentsViewer(mayAdd = true))

    @BeforeTest
    fun setMain() = Dispatchers.setMain(dispatcher)

    @AfterTest
    fun reset() = Dispatchers.resetMain()

    @Test
    fun onlyTheTextTypedLastIsSearchedAndADocumentHiddenSinceLeavesWhatWasFound() =
        runTest(dispatcher) {
            val inspection = document().summary
            val insurance = document(id = "d2", title = "Home insurance").summary
            repository.documentsState.value = loaded(listOf(inspection, insurance))
            repository.found = listOf(inspection, insurance)
            val viewModel = DocumentsViewModel(repository, queue, viewer)
            backgroundScope.launch { viewModel.uiState.collect {} }

            viewModel.onFind("in")
            viewModel.onFind("ins")
            advanceUntilIdle()
            assertEquals(listOf("search ins"), repository.calls)
            assertEquals(FoundDocuments.Found(listOf(inspection, insurance)), viewModel.uiState.value.found)

            repository.documentsState.value = loaded(listOf(inspection))
            assertEquals(FoundDocuments.Found(listOf(inspection)), viewModel.uiState.value.found)
        }

    @Test
    fun aDocumentNoLongerSeenShowsNothingAndLeavesNoOpenedCopyOnThePhone() =
        runTest(dispatcher) {
            repository.documentState.value = loaded(document())
            val viewModel = documentViewModel()
            assertEquals(document(), viewModel.uiState.value.document)

            repository.documentState.value = loaded(document(), staleError = problem(404))

            assertTrue(viewModel.uiState.value.gone)
            assertNull(viewModel.uiState.value.document)
            assertEquals(1, transfers.openedDeleted)
        }

    @Test
    fun aMemberWhoMayNoLongerOpenDocumentsSeesNoneOfThem() =
        runTest(dispatcher) {
            val refused = problem(403, "/problems/module-permission-too-low")
            repository.documentState.value = loaded(document())
            repository.documentsState.value = loaded(listOf(document().summary))
            val soon = ExpiringSoon(listOf(document().summary), total = 1)
            repository.expiringSoonState.value = loaded(soon)
            val open = documentViewModel()
            val list = DocumentsViewModel(repository, queue, viewer)
            val today = DocumentsTodayViewModel(repository, viewer.map { it.copy(today = LocalDate(2026, 12, 20)) })
            backgroundScope.launch { list.uiState.collect {} }
            backgroundScope.launch { today.uiState.collect {} }
            assertEquals(soon, today.uiState.value.shown)

            repository.documentState.value = loaded(document(), staleError = refused)
            repository.documentsState.value = loaded(listOf(document().summary), staleError = refused)
            repository.expiringSoonState.value = loaded(soon, staleError = refused)

            assertTrue(open.uiState.value.gone)
            assertNull(open.uiState.value.document)
            assertEquals(1, transfers.openedDeleted)
            assertEquals(emptyList(), list.uiState.value.all)
            assertNull(today.uiState.value.shown)
        }

    @Test
    fun theListUnderADeletedDocumentSaysWhichOneWent() =
        runTest(dispatcher) {
            repository.documentState.value = loaded(document())
            val list = DocumentsViewModel(repository, queue, viewer)

            documentViewModel().onDelete()

            assertEquals(document().summary.title, list.deleted.first())
        }

    @Test
    fun anOpenDocumentHidesWhileOffline() =
        runTest(dispatcher) {
            repository.documentState.value = loaded(document())
            val viewModel = documentViewModel()

            viewer.value = DocumentsViewer(offline = true)

            assertNull(viewModel.uiState.value.document)
            assertFalse(viewModel.uiState.value.gone)
        }

    @Test
    fun deletingItHereIsNotSaidToBeNoLongerShared() =
        runTest(dispatcher) {
            repository.documentState.value = loaded(document())
            val viewModel = documentViewModel()

            viewModel.onDelete()
            repository.documentState.value = loaded(document(), staleError = problem(404))

            assertEquals(DocumentNotice.Done(DocumentAction.Delete), viewModel.notices.first())
            assertFalse(viewModel.uiState.value.gone)
        }

    @Test
    fun aNewDocumentWaitsForItsFilesAndKeepsThemOnTheServerOnceAdded() =
        runTest(dispatcher) {
            val form = form(DocumentFormRequest.New("My passport"))
            form.files.onPicked(listOf(PickedFile("/photos/passport.jpg")))

            form.onSave()
            assertEquals(emptyList(), repository.calls)

            queue.setState("u1", UploadState.Uploaded("s1"))
            form.onSave()
            assertEquals(listOf("add My passport s1"), repository.calls)
            assertEquals(repository.stored, form.saved.first())
            assertTrue("sent $TRAY u1" in queue.calls)
        }

    @Test
    fun aFormWaitsForAPickedFileStillBeingCopiedAndLetsGoOfItWhenGivenUp() =
        runTest(dispatcher) {
            val copying = CompletableDeferred<Unit>()
            queue.copying = copying
            val form = form(DocumentFormRequest.Edit(document()))

            form.files.onPicked(listOf(PickedFile("/cloud/policy.pdf")))
            form.onSave()
            assertTrue(form.uiState.value.hasChanges)
            assertEquals(emptyList(), repository.calls)

            form.onDiscard()
            copying.complete(Unit)
            assertEquals(emptyList(), queue.trays.value)
        }

    @Test
    fun aFormGivenUpOrSavedLeavesNothingOfItInTheSavedState() =
        runTest(dispatcher) {
            val givenUp = SavedStateHandle()
            form(DocumentFormRequest.Edit(document()), givenUp).onDiscard()
            val saved = SavedStateHandle()
            form(DocumentFormRequest.Edit(document()), saved).onSave()

            assertEquals(emptySet(), givenUp.keys() + saved.keys())
        }

    @Test
    fun whatExpiresSoonIsListedAgainOnANewDay() =
        runTest(dispatcher) {
            val today = DocumentsTodayViewModel(repository, viewer)
            backgroundScope.launch { today.uiState.collect {} }

            viewer.value = viewer.value.copy(today = LocalDate(2026, 12, 22))
            assertEquals(emptyList(), repository.calls)
            viewer.value = viewer.value.copy(today = LocalDate(2026, 12, 23))
            assertEquals(listOf("refresh expiring soon"), repository.calls)
        }

    @Test
    fun aFormGoesOnWhereItWasAfterAndroidEndedTheApp() =
        runTest(dispatcher) {
            val savedState = SavedStateHandle()
            form(DocumentFormRequest.Edit(document()), savedState).apply {
                onDraftChange { copy(note = "Bring cash") }
                files.onRemove("a")
            }

            val again = form(DocumentFormRequest.Edit(document(version = 2)), savedState)
            assertEquals("Bring cash", again.uiState.value.draft.note)
            again.onSave()
            assertEquals(listOf("save d1 v1 Car inspection b"), repository.calls)
        }

    @Test
    fun aQuestionAndroidEndedTheAppOnIsAskedAgainAtTheNextSave() =
        runTest(dispatcher) {
            val savedState = SavedStateHandle()
            repository.stored = document(version = 3)
            repository.failures += changedSince
            form(DocumentFormRequest.Edit(document()), savedState).apply {
                onDraftChange { copy(title = "Inspection") }
                onSave()
            }

            form(DocumentFormRequest.Edit(document(version = 3)), savedState).onSave()
            assertEquals("save d1 v2 Inspection a,b", repository.calls.last())
        }

    @Test
    fun aDocumentSavedMeanwhileIsAskedAboutEachTimeBeforeItIsSavedOver() =
        runTest(dispatcher) {
            val form = form(DocumentFormRequest.Edit(document()))
            form.onDraftChange { copy(title = "Inspection") }
            repository.stored = document(version = 2, note = "Booked", files = listOf(file("a"), file("b"), file("c")))
            repository.failures += changedSince

            form.onSave()
            assertEquals(repository.stored, form.uiState.value.conflict)
            assertEquals("Booked", form.uiState.value.draft.note)

            repository.stored = document(version = 3)
            repository.failures += changedSince
            form.onSave()
            assertEquals(
                3,
                form.uiState.value.conflict
                    ?.version,
            )

            form.onSave()
            assertEquals("save d1 v3 Inspection a,b", repository.calls.last())
        }

    @Test
    fun aFileTheServerCannotReadIsNamedAndLeavesTheForm() =
        runTest(dispatcher) {
            val form = form(DocumentFormRequest.Edit(document()))
            form.files.onPicked(listOf(PickedFile("/files/application.docx")))
            queue.setState("u1", UploadState.Uploaded("s1"))
            repository.failures += problem(400, reasons = listOf("file-type-not-supported", "s1"))

            form.onSave()

            assertEquals(
                FormFile.Refused("u1", "application.docx"),
                form.uiState.value.files.files
                    .last(),
            )
            assertNull(form.uiState.value.failure)
        }

    @Test
    fun renewingTakesALaterDateAndGoesOnOverADocumentChangedMeanwhile() =
        runTest(dispatcher) {
            val renewal = RenewViewModel(document(), TRAY, SavedStateHandle(), repository, queue, viewer)
            renewal.files.onPicked(listOf(PickedFile("/photos/stamp.jpg")))
            queue.setState("u1", UploadState.Uploaded("s1"))

            renewal.onDateChange(LocalDate(2027, 1, 3))
            assertTrue(renewal.uiState.value.notLater)
            renewal.onRenew()
            assertEquals(emptyList(), repository.calls)

            renewal.onDateChange(LocalDate(2028, 1, 2))
            repository.stored = document(version = 2)
            repository.failures += changedSince
            renewal.onRenew()
            assertEquals(ChangedMeanwhile("anna"), renewal.uiState.value.changedMeanwhile)

            renewal.onRenew()
            assertEquals("renew d1 v2 2028-01-02 s1", repository.calls.last())
        }

    @Test
    fun membersThatDidNotLoadAreAskedForAgainWhenAPanelNeedsThem() =
        runTest(dispatcher) {
            val viewModel = documentViewModel()
            viewModel.onMembersNeeded()
            viewer.value = DocumentsViewer(people = DocumentPeople(emptyMap(), withAccess = emptyList(), ownId = null))
            viewModel.onMembersNeeded()
            advanceUntilIdle()

            assertEquals(listOf("refresh members"), repository.calls)
        }

    private fun TestScope.documentViewModel(): DocumentViewModel {
        val viewModel = DocumentViewModel("d1", repository, transfers, queue, viewer)
        backgroundScope.launch { viewModel.uiState.collect {} }
        return viewModel
    }

    private fun form(
        request: DocumentFormRequest,
        savedState: SavedStateHandle = SavedStateHandle(),
    ) = DocumentFormViewModel(request, TRAY, savedState, repository, queue, viewer)

    private companion object {
        const val TRAY = "document-form/1"
    }
}
