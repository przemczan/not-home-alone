package com.nothomealone.documents.ui

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.data.cache.LoadState
import com.nothomealone.documents.data.DocumentCategory
import com.nothomealone.documents.ui.form.DOCUMENT_TITLE_MAX_LENGTH
import com.nothomealone.resources.Res
import com.nothomealone.resources.documents_list_add_online
import com.nothomealone.resources.documents_list_new_document
import com.nothomealone.resources.documents_list_nothing_found
import com.nothomealone.resources.documents_mobile_all
import com.nothomealone.resources.documents_mobile_list_add_typed
import com.nothomealone.resources.documents_mobile_list_find
import com.nothomealone.resources.documents_mobile_list_find_or_add
import com.nothomealone.resources.documents_mobile_list_name_first
import com.nothomealone.resources.documents_mobile_list_search_failed
import com.nothomealone.resources.documents_mobile_list_searching
import com.nothomealone.resources.documents_mobile_list_send
import com.nothomealone.resources.documents_mobile_list_show
import com.nothomealone.resources.ic_plus
import com.nothomealone.ui.components.ChipGroup
import com.nothomealone.ui.components.ChoiceChip
import com.nothomealone.ui.components.DockAction
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.FOUND_SHOWN
import com.nothomealone.ui.components.FindText
import com.nothomealone.ui.components.LocalDockState
import com.nothomealone.ui.components.NoMatchText
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.components.closeThen
import org.jetbrains.compose.resources.stringResource

/** The list's options: which category it shows. */
@Composable
internal fun documentsOptionsPanel(
    picked: DocumentCategory?,
    actions: DocumentsScreenActions,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.documents_mobile_list_show)
    return DockPanel(key = "documents-options", title = title, onClose = onClose) {
        PanelTitle(title)
        ChipGroup {
            (listOf(null) + DocumentCategory.entries).forEach { category ->
                val pick = closeThen { actions.onCategoryChange(category) }
                ChoiceChip(
                    text = stringResource(category?.label ?: Res.string.documents_mobile_all),
                    selected = category == picked,
                    onSelectedChange = { pick() },
                    onlyOne = true,
                    icon = category?.icon,
                )
            }
        }
    }
}

/** What the server found for the text typed, whatever the category, then a new document of that name when the member may add it. */
@Composable
internal fun foundDocumentsPanel(
    find: FindText,
    uiState: DocumentsUiState,
    actions: DocumentsScreenActions,
): DockPanel? {
    if (!find.open || uiState.loaded !is LoadState.Content) return null
    val text = find.text
    val mayAdd = uiState.viewer.mayAdd
    return DockPanel(
        key = "documents-found",
        title = stringResource(if (mayAdd) Res.string.documents_mobile_list_find_or_add else Res.string.documents_mobile_list_find),
        onClose = find::close,
        keepsTyping = true,
    ) {
        FoundRows(uiState, text, find, actions)
        if (mayAdd) {
            val dock = LocalDockState.current
            OptionRow(
                text = stringResource(Res.string.documents_mobile_list_add_typed, text),
                icon = Res.drawable.ic_plus,
                onClick = {
                    find.clear()
                    dock.closeThen { actions.onNewDocument(text) }
                },
                modifier = Modifier.testTag("documents-add-typed"),
            )
        }
    }
}

@Composable
private fun FoundRows(
    uiState: DocumentsUiState,
    text: String,
    find: FindText,
    actions: DocumentsScreenActions,
) {
    val today = uiState.viewer.today ?: return
    val dock = LocalDockState.current
    when (val found = uiState.found) {
        FoundDocuments.Searching -> {
            NoMatchText(stringResource(Res.string.documents_mobile_list_searching))
        }

        FoundDocuments.Failed -> {
            NoMatchText(stringResource(Res.string.documents_mobile_list_search_failed))
        }

        is FoundDocuments.Found -> {
            if (found.documents.isEmpty()) NoMatchText(stringResource(Res.string.documents_list_nothing_found, text))
            found.documents.take(FOUND_SHOWN).forEach { document ->
                DocumentRow(
                    document = document,
                    people = uiState.viewer.people,
                    today = today,
                    onOpen = {
                        find.clear()
                        dock.closeThen { actions.onOpen(document) }
                    },
                    tag = "document-found-${document.id}",
                )
            }
        }
    }
}

/** The field that finds a document or names a new one, with the plus for the empty form; without edit it only finds. */
@Composable
internal fun DocumentsDockRow(
    uiState: DocumentsUiState,
    find: FindText,
    actions: DocumentsScreenActions,
    onOptions: () -> Unit,
) {
    val viewer = uiState.viewer
    if (viewer.offline) {
        val hint = if (viewer.mayAdd) Res.string.documents_list_add_online else Res.string.documents_mobile_list_find
        DockFieldRow(state = find.input, placeholder = stringResource(hint), enabled = false)
        return
    }
    if (uiState.loaded is LoadState.Error) {
        TryAgainRow(actions.onRefresh, onOptions)
        return
    }
    if (!viewer.mayAdd) {
        DockFieldRow(
            state = find.input,
            onFocus = find::reopen,
            placeholder = stringResource(Res.string.documents_mobile_list_find),
            onOptions = onOptions,
            maxLength = DOCUMENT_TITLE_MAX_LENGTH,
        )
        return
    }
    val none = uiState.loaded is LoadState.Content && uiState.all.isEmpty()
    DockFieldRow(
        state = find.input,
        onFocus = find::reopen,
        placeholder =
            stringResource(
                if (none) Res.string.documents_mobile_list_name_first else Res.string.documents_mobile_list_find_or_add,
            ),
        sendLabel = stringResource(Res.string.documents_mobile_list_send),
        onSend = actions.onNewDocument,
        onOptions = onOptions,
        fullForm = DockAction(stringResource(Res.string.documents_list_new_document)) { actions.onNewDocument("") },
        maxLength = DOCUMENT_TITLE_MAX_LENGTH,
    )
}
