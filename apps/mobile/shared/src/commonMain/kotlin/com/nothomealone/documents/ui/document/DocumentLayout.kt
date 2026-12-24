package com.nothomealone.documents.ui.document

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.data.cache.LoadState
import com.nothomealone.documents.DocumentsRoute
import com.nothomealone.documents.data.DocumentFile
import com.nothomealone.documents.data.DocumentSharing
import com.nothomealone.documents.data.FamilyDocument
import com.nothomealone.documents.data.ReminderChoice
import com.nothomealone.documents.data.isOutOfSight
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.resources.Res
import com.nothomealone.resources.documents_document_all
import com.nothomealone.resources.documents_document_gone
import com.nothomealone.resources.documents_document_gone_title
import com.nothomealone.resources.documents_document_load_failed_title
import com.nothomealone.resources.documents_document_title_unknown
import com.nothomealone.resources.documents_list_offline_title
import com.nothomealone.resources.documents_mobile_list_offline
import com.nothomealone.resources.documents_mobile_status_getting_one
import com.nothomealone.resources.ic_cloud_off
import com.nothomealone.resources.ic_files
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_wifi_off
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.loadErrorReason
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockNextStep
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.LoadingRows
import com.nothomealone.ui.components.RefreshableLists
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.components.loadedStatus
import com.nothomealone.ui.components.offlineStatus
import org.jetbrains.compose.resources.stringResource

/** What a document's screen and an earlier version's do: the screens wire them; tests pass those they follow. */
internal class DocumentScreenActions(
    val onBack: () -> Unit = {},
    val onAllDocuments: () -> Unit = {},
    val onRefresh: suspend () -> Unit = {},
    /** Opens a PDF in the phone's app for it. */
    val onOpenFile: (DocumentFile) -> Unit = {},
    /** Saves files on the phone. */
    val onSave: (List<DocumentFile>) -> Unit = {},
    val onEdit: () -> Unit = {},
    val onRenew: () -> Unit = {},
    val onShare: (DocumentSharing, chosenMemberIds: List<String>) -> Unit = { _, _ -> },
    /** The member tapped the offer to share the document just added. */
    val onShareOfferTaken: () -> Unit = {},
    val onChangeReminders: (List<ReminderChoice>, memberIds: List<String>) -> Unit = { _, _ -> },
    val onDelete: () -> Unit = {},
    val onOpenVersion: (versionId: String) -> Unit = {},
    /** From an earlier version, the document as it is now. */
    val onOpenCurrent: () -> Unit = {},
)

/** The list of documents, beneath this screen or opened from its module. */
internal fun ShellNavigator.openAllDocuments() {
    if (!backTo(DocumentsRoute)) openModule(ModuleKeys.DOCUMENTS)
}

/**
 * The screen of a document or of its earlier version. While there is a document to show, its [title], [status], [content]
 * and the dock's [row] do; while it loads, offline and once it is gone, nothing of it shows, and [waitingRow] is the
 * greyed row of the first two. An open [panel] stays over any of them.
 */
@Composable
internal fun DocumentLayout(
    uiState: DocumentUiState,
    actions: DocumentScreenActions,
    snackbar: SnackbarHostState,
    status: @Composable (FamilyDocument) -> ScreenStatus?,
    row: @Composable (FamilyDocument) -> Unit,
    waitingRow: @Composable () -> Unit,
    panel: DockPanel? = null,
    nextStep: DockNextStep? = null,
    content: @Composable (FamilyDocument, PaddingValues) -> Unit,
) {
    val document = uiState.document
    val offline = uiState.viewer.offline
    val failure = (uiState.loaded as? LoadState.Error)?.cause?.takeUnless { uiState.loaded.isOutOfSight() }
    ScreenLayout(
        title = document?.summary?.title ?: stringResource(Res.string.documents_document_title_unknown),
        status =
            when {
                uiState.gone -> null
                offline -> offlineStatus()
                document != null && !uiState.isStale -> status(document)
                else -> notShownStatus(uiState)
            },
        onBack = actions.onBack,
        dock = { dock ->
            Dock(state = dock, snackbar = snackbar, panel = panel, nextStep = nextStep) {
                when {
                    uiState.gone -> AllDocumentsRow(actions.onAllDocuments)
                    document != null -> row(document)
                    failure != null && !offline -> TryAgainRow(actions.onRefresh)
                    else -> waitingRow()
                }
            }
        },
    ) { padding ->
        when {
            uiState.gone -> {
                ScreenMessage(
                    icon = Res.drawable.ic_lock,
                    title = stringResource(Res.string.documents_document_gone_title),
                    text = stringResource(Res.string.documents_document_gone),
                    padding = padding,
                )
            }

            offline -> {
                ScreenMessage(
                    icon = Res.drawable.ic_wifi_off,
                    title = stringResource(Res.string.documents_list_offline_title),
                    text = stringResource(Res.string.documents_mobile_list_offline),
                    padding = padding,
                )
            }

            document != null -> {
                RefreshableLists(onRefresh = actions.onRefresh) { content(document, padding) }
            }

            failure != null -> {
                ScreenMessage(
                    icon = Res.drawable.ic_cloud_off,
                    title = stringResource(Res.string.documents_document_load_failed_title),
                    text = stringResource(loadErrorReason(failure)),
                    padding = padding,
                )
            }

            else -> {
                Box(Modifier.padding(padding)) { LoadingRows() }
            }
        }
    }
}

/** Shown, but the last refresh failed, which the status line says. */
private val DocumentUiState.isStale: Boolean get() = (loaded as? LoadState.Content)?.staleError != null

@Composable
private fun notShownStatus(uiState: DocumentUiState): ScreenStatus =
    loadedStatus(
        // A document just deleted here still closes its screen.
        state = if (uiState.loaded.isOutOfSight()) LoadState.Loading else uiState.loaded,
        offline = false,
        timeZone = uiState.viewer.zone,
        getting = Res.string.documents_mobile_status_getting_one,
    ) { ScreenStatus("") }

@Composable
private fun AllDocumentsRow(onClick: () -> Unit) =
    DockButtonRow(
        text = stringResource(Res.string.documents_document_all),
        icon = Res.drawable.ic_files,
        onClick = onClick,
        modifier = Modifier.testTag("document-all"),
    )
