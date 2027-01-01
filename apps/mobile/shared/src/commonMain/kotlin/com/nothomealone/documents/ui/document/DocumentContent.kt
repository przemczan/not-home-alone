package com.nothomealone.documents.ui.document

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.data.cache.LoadState
import com.nothomealone.documents.data.DocumentFile
import com.nothomealone.documents.data.DocumentPeople
import com.nothomealone.documents.data.DocumentSharing
import com.nothomealone.documents.data.EarlierVersion
import com.nothomealone.documents.data.FamilyDocument
import com.nothomealone.documents.ui.icon
import com.nothomealone.documents.ui.label
import com.nothomealone.documents.ui.name
import com.nothomealone.documents.ui.reminders.remindedText
import com.nothomealone.documents.ui.reminders.reminderTimesText
import com.nothomealone.resources.Res
import com.nothomealone.resources.documents_document_details
import com.nothomealone.resources.documents_document_edit
import com.nothomealone.resources.documents_document_note
import com.nothomealone.resources.documents_document_renew
import com.nothomealone.resources.documents_file_count
import com.nothomealone.resources.documents_history_title
import com.nothomealone.resources.documents_mobile_document_edit_online
import com.nothomealone.resources.documents_mobile_document_expired
import com.nothomealone.resources.documents_mobile_document_no_reminders
import com.nothomealone.resources.documents_mobile_document_no_reminders_without_date
import com.nothomealone.resources.documents_mobile_document_open_file
import com.nothomealone.resources.documents_mobile_version_renewed_by
import com.nothomealone.resources.documents_mobile_version_renewed_by_you
import com.nothomealone.resources.documents_mobile_version_row_no_date
import com.nothomealone.resources.documents_sharing_share_with_family
import com.nothomealone.resources.ic_bell
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.ic_external_link
import com.nothomealone.resources.ic_history
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_pencil
import com.nothomealone.resources.ic_refresh_cw
import com.nothomealone.resources.ic_users
import com.nothomealone.text.dateText
import com.nothomealone.text.resolve
import com.nothomealone.ui.components.DetailRow
import com.nothomealone.ui.components.DockAction
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockNextStep
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.RowArrow
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.ScreenText
import com.nothomealone.ui.components.SectionMoreRow
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.sectionRows
import kotlinx.datetime.LocalDate
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/**
 * One document as drawn from [uiState]: its files, its note, what is known about it and its earlier versions, with Renew
 * or Edit in the dock, whichever leads. [formPanel], its form or Renew, goes before the document's own [panels]. Just
 * added, it [offersSharing] above the dock.
 */
@Composable
internal fun DocumentContent(
    uiState: DocumentUiState,
    actions: DocumentScreenActions,
    panels: DocumentPanelsState,
    snackbar: SnackbarHostState,
    offersSharing: Boolean = false,
    formPanel: DockPanel? = null,
) {
    fun open(file: DocumentFile) = if (file.isPhoto) panels.photoId = file.id else actions.onOpenFile(file)

    val shown = uiState.document
    Box {
        DocumentLayout(
            uiState = uiState,
            actions = actions,
            snackbar = snackbar,
            status = { documentStatus(it.summary, uiState.viewer) },
            row = { DocumentRow(it, uiState, actions, onOpenFile = ::open, onOptions = { panels.open = DocumentPanelKind.Options }) },
            waitingRow = { WaitingRow(uiState) },
            panel = formPanel ?: shown?.let { documentPanel(panels, it, uiState, actions) },
            nextStep =
                shown?.takeIf { offersSharing && it.actions.share && it.summary.sharing == DocumentSharing.Private }?.let {
                    DockNextStep(stringResource(Res.string.documents_sharing_share_with_family), Res.drawable.ic_users) {
                        panels.open = DocumentPanelKind.ShareWithFamily
                        actions.onShareOfferTaken()
                    }
                },
        ) { document, padding ->
            DocumentList(document, uiState, actions, panels, padding, onOpenFile = ::open)
        }
        val photoId = panels.photoId
        if (shown != null && photoId != null) {
            DocumentPhotos(
                files = shown.files,
                fileId = photoId,
                title = shown.summary.title,
                busyFiles = uiState.busyFiles,
                snackbar = snackbar,
                onView = { panels.photoId = it },
                onSave = { actions.onSave(listOf(it)) },
                onClose = { panels.photoId = null },
            )
        }
    }
}

/** Renew leads once the date is near or past, else Edit; who may do neither opens the file. */
@Composable
private fun DocumentRow(
    document: FamilyDocument,
    uiState: DocumentUiState,
    actions: DocumentScreenActions,
    onOpenFile: (DocumentFile) -> Unit,
    onOptions: () -> Unit,
) {
    if (!document.actions.edit) {
        val file = document.files.firstOrNull()
        DockButtonRow(
            text = stringResource(Res.string.documents_mobile_document_open_file),
            icon = Res.drawable.ic_external_link,
            onClick = { file?.let(onOpenFile) },
            enabled = file != null,
            busy = file?.id in uiState.busyFiles,
            onOptions = onOptions,
            modifier = Modifier.testTag("document-main"),
            main = false,
        )
        return
    }
    val edit = DockAction(stringResource(Res.string.documents_document_edit), Res.drawable.ic_pencil, onClick = actions.onEdit)
    val renew = DockAction(stringResource(Res.string.documents_document_renew), Res.drawable.ic_refresh_cw, onClick = actions.onRenew)
    val isDue = document.summary.stateOn(uiState.viewer.today).isDue
    val (main, secondary) = if (isDue) renew to edit else edit to renew
    DockButtonRow(
        text = main.label,
        icon = main.icon,
        onClick = main.onClick,
        onOptions = onOptions,
        secondary = secondary,
        modifier = Modifier.testTag("document-main"),
        main = isDue,
    )
}

/** Greyed while the document loads and offline, with what the member could do before, as far as that is known. */
@Composable
private fun WaitingRow(uiState: DocumentUiState) {
    val mayEdit = (uiState.loaded as? LoadState.Content)?.data?.actions?.edit != false
    DockButtonRow(
        text =
            stringResource(
                when {
                    !mayEdit -> Res.string.documents_mobile_document_open_file
                    uiState.viewer.offline -> Res.string.documents_mobile_document_edit_online
                    else -> Res.string.documents_document_edit
                },
            ),
        onClick = {},
        enabled = false,
    )
}

@Composable
private fun DocumentList(
    document: FamilyDocument,
    uiState: DocumentUiState,
    actions: DocumentScreenActions,
    panels: DocumentPanelsState,
    padding: PaddingValues,
    onOpenFile: (DocumentFile) -> Unit,
) {
    var wholeHistory by rememberSaveable { mutableStateOf(false) }
    LazyColumn(contentPadding = padding, modifier = Modifier.fillMaxSize().testTag("document")) {
        documentFiles(document.files, uiState.busyFiles, onOpenFile)
        if (document.note.isNotBlank()) {
            item(key = "note") {
                SectionTitle(stringResource(Res.string.documents_document_note))
                ScreenText(document.note, written = true)
            }
        }
        item(key = "details") {
            SectionTitle(stringResource(Res.string.documents_document_details))
            Details(document, uiState.viewer.people, uiState.viewer.today, panels)
        }
        earlierVersions(document.history, uiState.viewer.people, wholeHistory, onShowAll = { wholeHistory = true }, actions.onOpenVersion)
    }
}

/** Its category, its date, who sees it and what it reminds; the last two open their panel for who may change them. */
@Composable
private fun Details(
    document: FamilyDocument,
    people: DocumentPeople,
    today: LocalDate?,
    panels: DocumentPanelsState,
) {
    val summary = document.summary
    DetailRow(text = stringResource(summary.category.label), icon = summary.category.icon)
    DetailRow(text = expiryDateText(summary, today), icon = Res.drawable.ic_calendar)
    DetailRow(
        text = whoSeesText(summary, people),
        icon = if (summary.sharing == DocumentSharing.Private) Res.drawable.ic_lock else Res.drawable.ic_users,
        supporting = addedByText(summary, people),
        onClick = if (document.actions.share) ({ panels.open = DocumentPanelKind.WhoSees }) else null,
        modifier = Modifier.testTag("document-who-sees"),
    )
    val reminds = summary.expiresOn != null && document.reminders.isNotEmpty()
    DetailRow(
        text =
            when {
                reminds -> reminderTimesText(document.reminders)
                summary.expiresOn == null -> stringResource(Res.string.documents_mobile_document_no_reminders_without_date)
                else -> stringResource(Res.string.documents_mobile_document_no_reminders)
            },
        icon = Res.drawable.ic_bell,
        supporting = if (reminds) remindedText(document, people) else null,
        onClick = if (document.remindersMayChange) ({ panels.open = DocumentPanelKind.Reminders }) else null,
        modifier = Modifier.testTag("document-reminders"),
    )
}

/** What each Renew replaced, the newest first; a long history folds. */
private fun LazyListScope.earlierVersions(
    history: List<EarlierVersion>,
    people: DocumentPeople,
    whole: Boolean,
    onShowAll: () -> Unit,
    onOpen: (versionId: String) -> Unit,
) {
    if (history.isEmpty()) return
    item(key = "history") { SectionTitle(stringResource(Res.string.documents_history_title), count = history.size) }
    val rows = history.sectionRows(expanded = whole)
    items(rows, key = { "version-${it.id}" }) { version -> VersionRow(version, people, onOpen = { onOpen(version.id) }) }
    if (rows.size < history.size) {
        item(key = "history-more") {
            SectionMoreRow(history.size - rows.size, stringResource(Res.string.documents_history_title), onClick = onShowAll)
        }
    }
}

@Composable
private fun VersionRow(
    version: EarlierVersion,
    people: DocumentPeople,
    onOpen: () -> Unit,
) {
    val renewer = people.person(version.renewedBy)
    val files = pluralStringResource(Res.plurals.documents_file_count, version.files.size, version.files.size)
    val renewedBy =
        if (renewer.isYou) {
            stringResource(Res.string.documents_mobile_version_renewed_by_you)
        } else {
            stringResource(Res.string.documents_mobile_version_renewed_by, renewer.name)
        }
    ScreenRow(
        title =
            version.expiresOn?.let { stringResource(Res.string.documents_mobile_document_expired, dateText(it).resolve()) }
                ?: stringResource(Res.string.documents_mobile_version_row_no_date),
        supporting = "$files · $renewedBy",
        lead = { LeadTile(Res.drawable.ic_history) },
        trailing = { RowArrow() },
        onClick = onOpen,
        modifier = Modifier.testTag("document-version-${version.id}"),
    )
}
