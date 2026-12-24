package com.nothomealone.documents.ui.form

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import androidx.lifecycle.SavedStateHandle
import com.nothomealone.calendar.CalendarStates
import com.nothomealone.chat.ChatStates
import com.nothomealone.chat.TestImages
import com.nothomealone.documents.FakeDocumentsRepository
import com.nothomealone.documents.FakeDocumentsRepository.Companion.changedSince
import com.nothomealone.documents.FakeDocumentsRepository.Companion.document
import com.nothomealone.documents.FakeDocumentsRepository.Companion.problem
import com.nothomealone.documents.data.DocumentCategory
import com.nothomealone.documents.data.DocumentFile
import com.nothomealone.documents.ui.DocumentPanelHost
import com.nothomealone.documents.ui.documentsViewer
import com.nothomealone.documents.ui.renew.RenewViewModel
import com.nothomealone.documents.ui.renew.renewPanel
import com.nothomealone.files.upload.FakeUploadQueue
import com.nothomealone.files.upload.Upload
import com.nothomealone.files.upload.UploadFailure
import com.nothomealone.files.upload.UploadState
import com.nothomealone.tasks.ui.tap
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import com.nothomealone.waitFor
import io.github.takahirom.roborazzi.captureRoboImage
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.datetime.LocalDate
import java.util.Locale
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail
import kotlin.time.Instant

/**
 * A document's form with its pickers and questions, and Renew, in Documents' dock, in light and dark, on a
 * 360 × 780 dp phone and at 200% text size, as `screenshots/screens/documents-<name>-<light|dark>.png`, as Anna.
 */
@OptIn(ExperimentalTestApi::class, ExperimentalCoroutinesApi::class)
class DocumentPanelsScreenshotTest {
    private class Scene(
        val fontScale: Float = 1f,
        val height: Int = HEIGHT,
        val language: String = "en",
        val act: ComposeUiTest.() -> Unit = {},
        val content: @Composable () -> Unit,
    )

    private val systemLocale = Locale.getDefault()

    private val inspection =
        document(
            files = listOf(storedPhoto("registration"), storedPhoto("stamp")),
            note = "The garage on Polna Street. Bring cash.",
        )

    private val saved =
        inspection.copy(
            version = 2,
            updatedBy = "m2",
            updatedAt = Instant.parse("2026-12-22T08:38:00Z"),
            note = "The garage on Polna Street. Booked for 28 December.",
        )

    @BeforeTest
    fun setUp() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
        TestImages.install()
    }

    @AfterTest
    fun reset() {
        Locale.setDefault(systemLocale)
        Dispatchers.resetMain()
    }

    private fun storedPhoto(name: String): DocumentFile {
        val copy = "${ChatStates.FILES}/$name/copy"
        return DocumentFile(name, "$name.jpg", "image/jpeg", 2_400_000, copy, copy, copy, 400, 300)
    }

    private fun upload(
        id: String,
        name: String,
        state: UploadState,
    ): Upload {
        val isPhoto = name.endsWith("jpg")
        return FakeUploadQueue
            .upload(TRAY, id, name, size = 2_500_000, mediaType = if (isPhoto) "image/jpeg" else "application/pdf", state = state)
            .copy(cachedPath = "${ChatStates.FILES}/$id/copy")
    }

    private fun form(
        request: DocumentFormRequest,
        uploads: List<Upload> = emptyList(),
        failure: Exception? = null,
        fontScale: Float = 1f,
        height: Int = HEIGHT,
        language: String = "en",
        act: ComposeUiTest.() -> Unit = {},
    ) = Scene(fontScale, height, language, act) {
        val viewModel =
            remember {
                val repository = FakeDocumentsRepository(saved).apply { failure?.let { failures += it } }
                val queue = FakeUploadQueue().apply { trays.value = uploads }
                DocumentFormViewModel(request, TRAY, SavedStateHandle(), repository, queue, flowOf(documentsViewer)).apply {
                    if (request is DocumentFormRequest.New && request.title.isNotEmpty()) {
                        onDraftChange { copy(category = DocumentCategory.Identity, expiresOn = LocalDate(2027, 1, 19)) }
                    }
                }
            }
        DocumentPanelHost { documentFormPanel(request, TRAY, it, onClose = {}, onSaved = {}, viewModel = viewModel) }
    }

    private fun renew(
        uploads: List<Upload> = emptyList(),
        date: LocalDate? = null,
        failure: Exception? = null,
        act: ComposeUiTest.() -> Unit = {},
    ) = Scene(act = act) {
        val viewModel =
            remember {
                val repository = FakeDocumentsRepository(saved).apply { failure?.let { failures += it } }
                val queue = FakeUploadQueue().apply { trays.value = uploads }
                RenewViewModel(inspection, TRAY, SavedStateHandle(), repository, queue, flowOf(documentsViewer))
                    .apply { date?.let(::onDateChange) }
            }
        DocumentPanelHost { renewPanel(inspection, TRAY, it, onClose = {}, onRenewed = {}, viewModel = viewModel) }
    }

    private val new = DocumentFormRequest.New()
    private val passport = DocumentFormRequest.New("My passport")
    private val edit = DocumentFormRequest.Edit(inspection)

    private val sending =
        listOf(
            upload("u1", "passport-1.jpg", UploadState.Uploaded("s1")),
            upload("u2", "passport-2.jpg", UploadState.Uploading(1_600_000)),
            upload("u3", "Application.pdf", UploadState.Waiting),
        )
    private val stamp = upload("u4", "stamp-2028.jpg", UploadState.Uploaded("s4"))
    private val registration = upload("u5", "registration.jpg", UploadState.Uploaded("s5"))

    private val openDate: ComposeUiTest.() -> Unit = { tap(hasTestTag("document-form-date"), below = true) }
    private val saveForm: ComposeUiTest.() -> Unit = { tap(hasTestTag("document-form-save")) }
    private val changeNote: ComposeUiTest.() -> Unit = {
        waitFor(hasTestTag("document-form-note"))
        onNode(hasTestTag("document-form-note")).performTextReplacement("The garage on Polna Street. Bring cash and the old papers.")
    }

    private val scenes: Map<String, Scene> =
        mapOf(
            "form-new" to form(new),
            "form-missing" to form(new, act = saveForm),
            "form-sending" to form(passport, sending),
            "form-sending-polish" to form(passport, sending, language = "pl"),
            "form-refused" to
                form(
                    passport,
                    listOf(sending.first(), upload("u6", "Application.docx", UploadState.Uploaded("s6"))),
                    failure = problem(400, reasons = listOf("file-type-not-supported", "s6")),
                    act = saveForm,
                ),
            "form-not-sent" to
                form(
                    passport,
                    listOf(
                        upload("u7", "film-of-the-flat.pdf", UploadState.Failed(UploadFailure.TooLarge(100L * 1024 * 1024))),
                        upload("u8", "passport-1.jpg", UploadState.Failed(UploadFailure.StorageNearlyFull)),
                        upload("u9", "passport-2.jpg", UploadState.Paused(900_000)),
                    ),
                ),
            "form-edit" to form(edit),
            "form-edit-text-200" to form(edit, fontScale = 2f, height = TALL_HEIGHT),
            "form-removed" to form(edit) { tap(hasContentDescription("Remove stamp.jpg")) },
            "form-category" to form(passport) { tap(hasTestTag("document-form-category"), below = true) },
            "form-date" to form(passport, act = openDate),
            "form-date-text-200" to form(passport, fontScale = 2f, act = openDate),
            "form-move-file" to form(edit) { tap(hasText("stamp.jpg")) },
            "form-unsaved" to
                form(edit) {
                    changeNote()
                    tap(hasContentDescription("Close"))
                },
            "form-conflict" to
                form(edit, failure = changedSince) {
                    changeNote()
                    saveForm()
                    waitFor(hasText("Save mine over it"))
                },
            "form-conflict-other-fields" to
                form(edit, failure = changedSince) {
                    waitFor(hasTestTag("document-form-title"))
                    onNode(hasTestTag("document-form-title")).performTextReplacement("Inspection of the Skoda")
                    tap(hasContentDescription("Remove stamp.jpg"))
                    saveForm()
                    waitFor(hasText("Save mine over it"))
                },
            "renew" to renew(),
            "renew-filled" to renew(listOf(registration, stamp), LocalDate(2028, 1, 2)),
            "renew-wrong" to renew(listOf(stamp), LocalDate(2026, 1, 3)),
            "renew-changed" to
                renew(listOf(stamp), LocalDate(2028, 1, 2), failure = changedSince) { tap(hasTestTag("document-renew")) },
        )

    @Test
    fun everyPanelLooksAsRecorded() {
        val failures = mutableListOf<String>()
        scenes.forEach { (key, scene) ->
            Locale.setDefault(Locale.forLanguageTag(scene.language))
            listOf(ThemeMode.Light, ThemeMode.Dark).forEach { mode ->
                val path = "screenshots/screens/documents-$key-${mode.name.lowercase()}.png"
                try {
                    runDesktopComposeUiTest(width = WIDTH, height = scene.height) {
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
        const val TRAY = "document-form/1"
        const val WIDTH = 360
        const val HEIGHT = 780
        const val TALL_HEIGHT = 1500
    }
}
