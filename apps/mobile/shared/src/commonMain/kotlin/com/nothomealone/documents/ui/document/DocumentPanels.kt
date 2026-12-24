package com.nothomealone.documents.ui.document

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.documents.data.DocumentSharing
import com.nothomealone.documents.data.FamilyDocument
import com.nothomealone.documents.ui.reminders.remindersPanel
import com.nothomealone.documents.ui.sharing.whoSeesPanel
import com.nothomealone.resources.Res
import com.nothomealone.resources.documents_deletion_body
import com.nothomealone.resources.documents_deletion_body_with_history
import com.nothomealone.resources.documents_deletion_submit
import com.nothomealone.resources.documents_deletion_title
import com.nothomealone.resources.documents_mobile_document_save_all
import com.nothomealone.resources.documents_mobile_document_times
import com.nothomealone.resources.documents_reminders_none
import com.nothomealone.resources.documents_reminders_title
import com.nothomealone.resources.documents_sharing_title
import com.nothomealone.resources.ic_bell
import com.nothomealone.resources.ic_download
import com.nothomealone.resources.ic_trash_2
import com.nothomealone.resources.ic_users
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.closeThen
import com.nothomealone.ui.components.questionPanel
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** The panel of [document] open through [panels], or null; one for what the member may no longer do closes. */
@Composable
internal fun documentPanel(
    panels: DocumentPanelsState,
    document: FamilyDocument,
    uiState: DocumentUiState,
    actions: DocumentScreenActions,
): DockPanel? {
    val people = uiState.viewer.people
    return when (panels.open.takeIf { document.allows(it) }) {
        DocumentPanelKind.Options -> {
            optionsPanel(panels, document, uiState, actions)
        }

        DocumentPanelKind.WhoSees -> {
            whoSeesPanel(document, people, uiState.pending == DocumentAction.Share, actions.onShare, panels::close)
        }

        DocumentPanelKind.ShareWithFamily -> {
            whoSeesPanel(
                document = document,
                people = people,
                busy = uiState.pending == DocumentAction.Share,
                onShare = actions.onShare,
                onClose = panels::close,
                startsOn = DocumentSharing.Family,
            )
        }

        DocumentPanelKind.Reminders -> {
            remindersPanel(document, people, uiState.pending == DocumentAction.ChangeReminders, actions.onChangeReminders, panels::close)
        }

        DocumentPanelKind.Delete -> {
            deletePanel(document, uiState.pending == DocumentAction.Delete, actions.onDelete, panels::close)
        }

        null -> {
            null
        }
    }
}

/** Reminders count back from the date, so without one there are none to change. */
internal val FamilyDocument.remindersMayChange: Boolean get() = actions.remind && summary.expiresOn != null

private fun FamilyDocument.allows(panel: DocumentPanelKind?): Boolean =
    when (panel) {
        DocumentPanelKind.WhoSees, DocumentPanelKind.ShareWithFamily -> actions.share
        DocumentPanelKind.Reminders -> remindersMayChange
        DocumentPanelKind.Delete -> actions.delete
        DocumentPanelKind.Options, null -> true
    }

@Composable
private fun optionsPanel(
    panels: DocumentPanelsState,
    document: FamilyDocument,
    uiState: DocumentUiState,
    actions: DocumentScreenActions,
): DockPanel {
    val summary = document.summary
    val people = uiState.viewer.people
    return DockPanel(key = "document-options", title = summary.title, onClose = panels::close) {
        PanelTitle(summary.title, supporting = addedByText(summary, people))
        if (document.allows(DocumentPanelKind.WhoSees)) {
            OptionRow(
                text = stringResource(Res.string.documents_sharing_title),
                icon = Res.drawable.ic_users,
                onClick = closeThen { panels.open = DocumentPanelKind.WhoSees },
                value = seenByText(summary, people),
            )
        }
        if (document.allows(DocumentPanelKind.Reminders)) {
            OptionRow(
                text = stringResource(Res.string.documents_reminders_title),
                icon = Res.drawable.ic_bell,
                onClick = closeThen { panels.open = DocumentPanelKind.Reminders },
                value = reminderCountText(document.reminders.size),
            )
        }
        OptionRow(
            text = stringResource(Res.string.documents_mobile_document_save_all),
            icon = Res.drawable.ic_download,
            onClick = closeThen { actions.onSave(document.files) },
        )
        if (document.allows(DocumentPanelKind.Delete)) {
            OptionRow(
                text = stringResource(Res.string.documents_deletion_submit),
                icon = Res.drawable.ic_trash_2,
                onClick = closeThen { panels.open = DocumentPanelKind.Delete },
                destructive = true,
                modifier = Modifier.testTag("document-delete"),
            )
        }
    }
}

@Composable
private fun reminderCountText(count: Int): String =
    if (count == 0) {
        stringResource(Res.string.documents_reminders_none)
    } else {
        pluralStringResource(Res.plurals.documents_mobile_document_times, count, count)
    }

/** Deleting can't be undone, so it asks first, and says how many earlier versions go too. */
@Composable
private fun deletePanel(
    document: FamilyDocument,
    busy: Boolean,
    onDelete: () -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val versions = document.history.size
    return questionPanel(
        key = "document-delete",
        title = stringResource(Res.string.documents_deletion_title, document.summary.title),
        text =
            if (versions == 0) {
                stringResource(Res.string.documents_deletion_body)
            } else {
                pluralStringResource(Res.plurals.documents_deletion_body_with_history, versions, versions)
            },
        act = stringResource(Res.string.documents_deletion_submit),
        onAct = onDelete,
        onClose = onClose,
        busy = busy,
    )
}
