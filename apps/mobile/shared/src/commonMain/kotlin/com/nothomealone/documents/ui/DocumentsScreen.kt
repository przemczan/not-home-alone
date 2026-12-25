package com.nothomealone.documents.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.documents.DocumentRoute
import com.nothomealone.documents.data.DocumentCategory
import com.nothomealone.documents.data.DocumentSummary
import com.nothomealone.documents.data.ExpiryState
import com.nothomealone.documents.data.expiryStateOf
import com.nothomealone.documents.ui.form.DocumentFormRequest
import com.nothomealone.documents.ui.form.OpenForm
import com.nothomealone.documents.ui.form.OpenFormState
import com.nothomealone.documents.ui.form.documentFormPanel
import com.nothomealone.documents.ui.form.rememberOpenFormState
import com.nothomealone.resources.Res
import com.nothomealone.resources.documents_list_title
import com.nothomealone.resources.documents_mobile_status_documents
import com.nothomealone.resources.documents_mobile_status_expire_soon
import com.nothomealone.resources.documents_mobile_status_expired
import com.nothomealone.resources.documents_mobile_status_getting
import com.nothomealone.resources.documents_mobile_status_none
import com.nothomealone.resources.documents_mobile_status_none_of
import com.nothomealone.resources.documents_mobile_status_none_shared
import com.nothomealone.resources.documents_mobile_status_shown_of
import com.nothomealone.resources.documents_toast_deleted
import com.nothomealone.shell.MainScreenDock
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.ActiveFilterChip
import com.nothomealone.ui.components.ChipRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.FindText
import com.nothomealone.ui.components.RefreshableLists
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.gettingStatus
import com.nothomealone.ui.components.loadedStatus
import com.nothomealone.ui.components.offlineStatus
import com.nothomealone.ui.components.rememberFindText
import com.nothomealone.ui.components.rememberSnackbarHostState
import kotlinx.coroutines.launch
import kotlinx.datetime.LocalDate
import org.jetbrains.compose.resources.PluralStringResource
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/** The family's documents: [DocumentsContent] wired to [viewModel], with the form of a new one, which opens once added. */
@Composable
fun DocumentsScreen(
    navigator: ShellNavigator,
    viewModel: DocumentsViewModel = koinViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    val find = rememberFindText()
    val form = rememberOpenFormState()
    DiscardForgottenForms(viewModel, form)
    LaunchedEffect(viewModel, snackbar) {
        viewModel.deleted.collect { title -> launch { snackbar.show(getString(Res.string.documents_toast_deleted, title)) } }
    }
    LaunchedEffect(viewModel, find) { snapshotFlow { find.text }.collect(viewModel::onFind) }
    DocumentsContent(
        uiState = uiState,
        actions =
            DocumentsScreenActions(
                onCategoryChange = viewModel::onCategoryChange,
                onRefresh = viewModel::refresh,
                onOpen = { navigator.push(DocumentRoute(it.id)) },
                onNewDocument = { form.open = OpenForm.New(it) },
            ),
        snackbar = snackbar,
        find = find,
        formPanel =
            newDocumentPanel(form, snackbar) { addedId ->
                form.close()
                navigator.push(DocumentRoute(addedId, added = true))
            },
    )
}

/** Only as the screen first opens: coming back to it, a document's form may still be open on another tab. */
@Composable
private fun DiscardForgottenForms(
    viewModel: DocumentsViewModel,
    form: OpenFormState,
) {
    var opened by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(viewModel) {
        if (!opened) viewModel.discardForms(openForm = form.open?.tray)
        opened = true
    }
}

@Composable
private fun newDocumentPanel(
    form: OpenFormState,
    snackbar: SnackbarHostState,
    onAdded: (documentId: String) -> Unit,
): DockPanel? {
    val open = form.open as? OpenForm.New ?: return null
    return documentFormPanel(
        request = remember(open) { DocumentFormRequest.New(open.title) },
        tray = open.tray,
        snackbar = snackbar,
        onClose = form::close,
        onSaved = { onAdded(it.summary.id) },
    )
}

/** What the Documents screen's controls do: the screen wires them to the view model; tests pass those they follow. */
internal class DocumentsScreenActions(
    /** Null shows every category. */
    val onCategoryChange: (DocumentCategory?) -> Unit = {},
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    val onOpen: (DocumentSummary) -> Unit = {},
    /** Opens the form, with the title typed so far. */
    val onNewDocument: (title: String) -> Unit = {},
)

/**
 * The documents as drawn from [uiState], or those of the category picked in the options, which a chip under the header
 * names and takes off. The dock's field finds a document or names a new one; its plus opens the empty form. Offline it
 * shows none of them, but [formPanel], the form of a new one, stays with what was typed.
 */
@Composable
internal fun DocumentsContent(
    uiState: DocumentsUiState,
    actions: DocumentsScreenActions,
    snackbar: SnackbarHostState = rememberSnackbarHostState(),
    find: FindText = rememberFindText(),
    formPanel: DockPanel? = null,
) {
    val offline = uiState.viewer.offline
    var optionsOpen by remember { mutableStateOf(false) }
    LaunchedEffect(offline) { if (offline) optionsOpen = false }
    val closeOptions = { optionsOpen = false }
    ScreenLayout(
        title = stringResource(Res.string.documents_list_title),
        status = documentsStatus(uiState),
        filters = uiState.category?.takeIf { !offline }?.let { { CategoryFilter(it, actions) } },
        dock = { dock ->
            MainScreenDock(
                state = dock,
                snackbar = snackbar,
                panel =
                    when {
                        formPanel != null -> formPanel
                        offline -> null
                        optionsOpen -> documentsOptionsPanel(uiState.category, actions, onClose = closeOptions)
                        else -> foundDocumentsPanel(find, uiState, actions)
                    },
            ) { DocumentsDockRow(uiState, find, actions, onOptions = { optionsOpen = true }) }
        },
    ) { padding ->
        RefreshableLists(onRefresh = actions.onRefresh) { DocumentsBody(uiState, actions, padding) }
    }
}

@Composable
private fun CategoryFilter(
    category: DocumentCategory,
    actions: DocumentsScreenActions,
) = ChipRow {
    ActiveFilterChip(
        text = stringResource(category.label),
        onRemove = { actions.onCategoryChange(null) },
        modifier = Modifier.testTag("documents-filter"),
    )
}

/** Offline it doesn't say from when the documents are, as none of them show. */
@Composable
private fun documentsStatus(uiState: DocumentsUiState): ScreenStatus {
    val viewer = uiState.viewer
    if (viewer.offline) return offlineStatus()
    return loadedStatus(uiState.loaded, offline = false, viewer.zone, Res.string.documents_mobile_status_getting) { all ->
        val total = all.size.toString()
        val shown = uiState.shown.size
        if (viewer.today == null) {
            gettingStatus(Res.string.documents_mobile_status_getting)
        } else {
            ScreenStatus(
                when {
                    all.isEmpty() && viewer.mayAdd -> stringResource(Res.string.documents_mobile_status_none)
                    all.isEmpty() -> stringResource(Res.string.documents_mobile_status_none_shared)
                    uiState.category == null -> expiryCounts(all, viewer.today)
                    shown == 0 -> stringResource(Res.string.documents_mobile_status_none_of, total)
                    else -> stringResource(Res.string.documents_mobile_status_shown_of, shown.toString(), total)
                },
            )
        }
    }
}

/** "2 expire soon · 1 expired", counting those expired within the last month, or how many documents there are. */
@Composable
private fun expiryCounts(
    documents: List<DocumentSummary>,
    today: LocalDate,
): String {
    val states = documents.map { expiryStateOf(it.expiresOn, today) }
    return listOfNotNull(
        counted(Res.plurals.documents_mobile_status_expire_soon, states.count { it == ExpiryState.Soon }),
        counted(Res.plurals.documents_mobile_status_expired, states.count { it == ExpiryState.Expired }),
    ).joinToString(" · ")
        .ifEmpty { pluralStringResource(Res.plurals.documents_mobile_status_documents, documents.size, documents.size) }
}

/** [text] with its [count]; null for none. */
@Composable
private fun counted(
    text: PluralStringResource,
    count: Int,
): String? = if (count == 0) null else pluralStringResource(text, count, count)
