package com.nothomealone.documents.ui.document

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.documents.DocumentRoute
import com.nothomealone.documents.data.DocumentFile
import com.nothomealone.documents.data.DocumentsViewer
import com.nothomealone.documents.data.EarlierVersion
import com.nothomealone.documents.data.FamilyDocument
import com.nothomealone.documents.ui.name
import com.nothomealone.resources.Res
import com.nothomealone.resources.documents_document_details
import com.nothomealone.resources.documents_expiry_expired_on
import com.nothomealone.resources.documents_mobile_version_detail_renewed_by
import com.nothomealone.resources.documents_mobile_version_detail_renewed_by_you
import com.nothomealone.resources.documents_mobile_version_gone
import com.nothomealone.resources.documents_mobile_version_gone_title
import com.nothomealone.resources.documents_mobile_version_on
import com.nothomealone.resources.documents_mobile_version_open_current
import com.nothomealone.resources.documents_mobile_version_row_no_date
import com.nothomealone.resources.documents_mobile_version_status
import com.nothomealone.resources.documents_mobile_version_status_no_date
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.ic_file_text
import com.nothomealone.resources.ic_history
import com.nothomealone.resources.ic_refresh_cw
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.text.dateText
import com.nothomealone.text.resolve
import com.nothomealone.ui.components.DetailRow
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.rememberSnackbarHostState
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/** What a document was before a Renew, only to read: [DocumentVersionContent] wired to [viewModel]. */
@Composable
fun DocumentVersionScreen(
    documentId: String,
    versionId: String,
    navigator: ShellNavigator,
    viewModel: DocumentViewModel = koinViewModel { parametersOf(documentId) },
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    DocumentNotices(viewModel.notices, snackbar)
    DocumentVersionContent(
        uiState = uiState,
        versionId = versionId,
        actions =
            DocumentScreenActions(
                onBack = navigator::back,
                onAllDocuments = navigator::openAllDocuments,
                onRefresh = viewModel::refresh,
                onOpenFile = viewModel::onOpen,
                onSave = viewModel::onSave,
                onOpenCurrent = { navigator.openCurrent(documentId) },
            ),
        snackbar = snackbar,
    )
}

/** The document beneath, which may be the one just added, or in this screen's place. */
private fun ShellNavigator.openCurrent(documentId: String) {
    val current = DocumentRoute(documentId)
    if (!backTo(current) && !backTo(current.copy(added = true))) replace(current)
}

/** The version of [versionId] in the document's history; one no longer in it says so. */
@Composable
internal fun DocumentVersionContent(
    uiState: DocumentUiState,
    versionId: String,
    actions: DocumentScreenActions,
    snackbar: SnackbarHostState,
) {
    fun FamilyDocument.version() = history.find { it.id == versionId }

    var photoId: String? by rememberSaveable { mutableStateOf(null) }
    val shown = uiState.document
    LaunchedEffect(uiState.gone, uiState.viewer.offline) { if (uiState.gone || uiState.viewer.offline) photoId = null }
    Box {
        DocumentLayout(
            uiState = uiState,
            actions = actions,
            snackbar = snackbar,
            status = { document -> document.version()?.let { versionStatus(it) } },
            row = { OpenCurrentRow(actions.onOpenCurrent) },
            waitingRow = { OpenCurrentRow(actions.onOpenCurrent, enabled = false) },
        ) { document, padding ->
            val version = document.version()
            if (version == null) {
                ScreenMessage(
                    icon = Res.drawable.ic_history,
                    title = stringResource(Res.string.documents_mobile_version_gone_title),
                    text = stringResource(Res.string.documents_mobile_version_gone),
                    padding = padding,
                )
            } else {
                VersionList(version, uiState, padding) { if (it.isPhoto) photoId = it.id else actions.onOpenFile(it) }
            }
        }
        val version = shown?.version()
        val viewed = photoId
        if (version != null && viewed != null) {
            DocumentPhotos(
                files = version.files,
                fileId = viewed,
                title = shown.summary.title,
                busyFiles = uiState.busyFiles,
                snackbar = snackbar,
                onView = { photoId = it },
                onSave = { actions.onSave(listOf(it)) },
                onClose = { photoId = null },
            )
        }
    }
}

@Composable
private fun versionStatus(version: EarlierVersion): ScreenStatus =
    ScreenStatus(
        version.expiresOn?.let { stringResource(Res.string.documents_mobile_version_status, dateText(it).resolve()) }
            ?: stringResource(Res.string.documents_mobile_version_status_no_date),
    )

@Composable
private fun OpenCurrentRow(
    onClick: () -> Unit,
    enabled: Boolean = true,
) = DockButtonRow(
    text = stringResource(Res.string.documents_mobile_version_open_current),
    icon = Res.drawable.ic_file_text,
    onClick = onClick,
    enabled = enabled,
    modifier = Modifier.testTag("document-open-current"),
    main = false,
)

@Composable
private fun VersionList(
    version: EarlierVersion,
    uiState: DocumentUiState,
    padding: PaddingValues,
    onOpenFile: (DocumentFile) -> Unit,
) = LazyColumn(contentPadding = padding, modifier = Modifier.fillMaxSize()) {
    documentFiles(version.files, uiState.busyFiles, onOpenFile)
    item(key = "details") {
        SectionTitle(stringResource(Res.string.documents_document_details))
        DetailRow(
            text =
                version.expiresOn?.let { stringResource(Res.string.documents_expiry_expired_on, dateText(it).resolve()) }
                    ?: stringResource(Res.string.documents_mobile_version_row_no_date),
            icon = Res.drawable.ic_calendar,
        )
        RenewedRow(version, uiState.viewer)
    }
}

/** Who renewed it, and on which day where the member is. */
@Composable
private fun RenewedRow(
    version: EarlierVersion,
    viewer: DocumentsViewer,
) {
    val renewer = viewer.people.person(version.renewedBy)
    val renewedOn = version.renewedAt.toLocalDateTime(viewer.zone).date
    DetailRow(
        text =
            if (renewer.isYou) {
                stringResource(Res.string.documents_mobile_version_detail_renewed_by_you)
            } else {
                stringResource(Res.string.documents_mobile_version_detail_renewed_by, renewer.name)
            },
        icon = Res.drawable.ic_refresh_cw,
        supporting = stringResource(Res.string.documents_mobile_version_on, dateText(renewedOn).resolve()),
    )
}
