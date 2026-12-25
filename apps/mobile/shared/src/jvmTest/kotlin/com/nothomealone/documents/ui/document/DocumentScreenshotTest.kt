package com.nothomealone.documents.ui.document

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.ComposeUiTest
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.performScrollToIndex
import androidx.compose.ui.test.v2.runDesktopComposeUiTest
import com.nothomealone.calendar.CalendarFixture
import com.nothomealone.calendar.CalendarStates
import com.nothomealone.chat.ChatStates
import com.nothomealone.chat.TestImages
import com.nothomealone.data.cache.LoadState
import com.nothomealone.documents.FakeDocumentsRepository.Companion.document
import com.nothomealone.documents.FakeDocumentsRepository.Companion.file
import com.nothomealone.documents.FakeDocumentsRepository.Companion.loaded
import com.nothomealone.documents.FakeDocumentsRepository.Companion.problem
import com.nothomealone.documents.data.DocumentActions
import com.nothomealone.documents.data.DocumentFile
import com.nothomealone.documents.data.DocumentMember
import com.nothomealone.documents.data.DocumentPeople
import com.nothomealone.documents.data.DocumentSharing
import com.nothomealone.documents.data.EarlierVersion
import com.nothomealone.documents.data.FamilyDocument
import com.nothomealone.documents.ui.documentsViewer
import com.nothomealone.members.MemberState
import com.nothomealone.tasks.ui.tap
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.WithFontScale
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import io.github.takahirom.roborazzi.captureRoboImage
import kotlinx.datetime.LocalDate
import java.util.Locale
import kotlin.test.AfterTest
import kotlin.test.BeforeTest
import kotlin.test.Test
import kotlin.test.assertTrue
import kotlin.test.fail
import kotlin.time.Instant

/**
 * One document, its photo, its earlier version, its panels and its states, in light and dark, on a 360 × 780 dp phone and
 * at 200% text size, as `screenshots/screens/documents-<name>-<light|dark>.png`, as Anna.
 */
@OptIn(ExperimentalTestApi::class)
class DocumentScreenshotTest {
    private class Scene(
        val fontScale: Float = 1f,
        val language: String = "en",
        val act: ComposeUiTest.() -> Unit = {},
        val content: @Composable () -> Unit,
    )

    private val systemLocale = Locale.getDefault()

    @BeforeTest
    fun setUp() = TestImages.install()

    @AfterTest
    fun reset() = Locale.setDefault(systemLocale)

    private fun photo(name: String): DocumentFile {
        val copy = "${ChatStates.FILES}/$name/copy"
        return DocumentFile(name, "$name.jpg", "image/jpeg", 2_400_000, copy, copy, copy, 400, 300)
    }

    private fun version(
        id: String,
        expiresOn: LocalDate?,
        renewedBy: String,
        vararg files: DocumentFile,
    ) = EarlierVersion(id, expiresOn, files.toList(), renewedBy, Instant.parse("2025-12-29T10:00:00Z"))

    private val inspection =
        document(
            files = listOf(photo("registration"), photo("stamp"), file("receipt")),
            note = "The garage on Polna Street. Bring cash.",
        ).run {
            copy(
                summary = summary.copy(ownerId = "m1"),
                remindedMemberIds = listOf("m3"),
                history =
                    listOf(
                        version("v2", LocalDate(2026, 1, 3), "m1", photo("registration"), photo("stamp")),
                        version("v1", null, "m2", file("old")),
                    ),
            )
        }

    private fun FamilyDocument.shared(
        sharing: DocumentSharing,
        vararg chosen: String,
        owner: String = "m1",
    ) = copy(summary = summary.copy(ownerId = owner, sharing = sharing, chosenMemberIds = chosen.toList()))

    private val passport =
        inspection.shared(DocumentSharing.Private).run {
            copy(
                summary = summary.copy(title = "My passport", expiresOn = LocalDate(2027, 6, 19)),
                files = listOf(photo("passport")),
                note = "",
                history = emptyList(),
                remindedMemberIds = emptyList(),
            )
        }

    private val readOnly = DocumentActions(edit = false, share = false, remind = false, makePrivate = false, delete = false)

    /** Marek, who added it, was removed, so Anna stands in for him. */
    private val mareks = inspection.shared(DocumentSharing.Family, owner = "m9").run { copy(actions = actions.copy(makePrivate = false)) }

    private val viewer =
        documentsViewer.copy(
            people =
                DocumentPeople(
                    members =
                        (
                            CalendarFixture.members +
                                CalendarFixture
                                    .member(
                                        "m9",
                                        "Marek",
                                        "green",
                                    ).copy(state = MemberState.Removed)
                        ).associateBy {
                            it.id
                        },
                    withAccess = CalendarFixture.members.map { DocumentMember(it.id, it.displayName) },
                    ownId = "m1",
                ),
        )

    private fun screen(
        document: FamilyDocument = inspection,
        panel: DocumentPanelKind? = null,
        photoId: String? = null,
        state: DocumentUiState = DocumentUiState(loaded(document), viewer),
        offersSharing: Boolean = false,
        snackbar: String? = null,
        fontScale: Float = 1f,
        language: String = "en",
        act: ComposeUiTest.() -> Unit = {},
    ) = Scene(fontScale, language, act) {
        val host = remember { SnackbarHostState() }
        if (snackbar != null) LaunchedEffect(host) { host.show(snackbar) }
        DocumentContent(state, DocumentScreenActions(), remember { DocumentPanelsState(panel, photoId) }, host, offersSharing)
    }

    private fun version(versionId: String) =
        Scene {
            DocumentVersionContent(
                DocumentUiState(loaded(inspection), viewer),
                versionId,
                DocumentScreenActions(),
                remember { SnackbarHostState() },
            )
        }

    private val toEnd: ComposeUiTest.() -> Unit = { onNode(hasTestTag("document")).performScrollToIndex(LAST_ROW) }

    private val scenes: Map<String, Scene> =
        mapOf(
            "document" to screen(),
            "document-end" to screen(act = toEnd),
            "document-text-200" to screen(fontScale = 2f),
            "document-polish" to screen(inspection.shared(DocumentSharing.Chosen, "m2", "m4"), language = "pl"),
            "document-expired" to screen(passport.run { copy(summary = summary.copy(expiresOn = LocalDate(2026, 12, 1))) }),
            "document-added" to screen(passport, offersSharing = true),
            "document-read-only" to screen(inspection.shared(DocumentSharing.Family, owner = "m2").copy(actions = readOnly)),
            "document-owner-removed" to screen(mareks, act = toEnd),
            "document-loading" to screen(state = DocumentUiState(), act = { mainClock.advanceTimeBy(400) }),
            "document-offline" to screen(state = DocumentUiState(loaded(inspection), viewer.copy(offline = true))),
            "document-gone" to screen(state = DocumentUiState(LoadState.Error(problem(404)), viewer)),
            "document-not-loaded" to screen(state = DocumentUiState(LoadState.Error(problem(500)), viewer)),
            "document-photo" to screen(photoId = "stamp"),
            "document-photo-saved" to screen(photoId = "stamp", snackbar = "Saved to Downloads"),
            "document-options" to screen(panel = DocumentPanelKind.Options),
            "document-delete" to screen(panel = DocumentPanelKind.Delete),
            "document-version" to version("v2"),
            "document-version-gone" to version("v9"),
            "sharing-private" to screen(panel = DocumentPanelKind.WhoSees) { tap(hasText("Private")) },
            "sharing-family" to screen(passport, DocumentPanelKind.ShareWithFamily),
            "sharing-chosen" to
                screen(inspection.shared(DocumentSharing.Private), DocumentPanelKind.WhoSees) {
                    tap(hasText("Chosen"))
                    tap(hasTestTag("document-pick-m2"))
                    tap(hasTestTag("document-pick-m4"))
                },
            "sharing-chosen-text-200" to
                screen(inspection.shared(DocumentSharing.Chosen, "m2"), DocumentPanelKind.WhoSees, fontScale = 2f),
            "sharing-owner-removed" to
                screen(mareks, DocumentPanelKind.WhoSees) {
                    tap(hasText("Chosen"))
                    tap(hasTestTag("document-pick-m2"))
                },
            "reminders" to screen(panel = DocumentPanelKind.Reminders),
            "reminders-private" to screen(passport, DocumentPanelKind.Reminders),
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

        /** The photos, the PDF, the note, the details, then the earlier versions. */
        const val LAST_ROW = 6
    }
}
