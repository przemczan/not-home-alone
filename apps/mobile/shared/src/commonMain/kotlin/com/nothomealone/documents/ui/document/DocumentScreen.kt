package com.nothomealone.documents.ui.document

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.documents.DocumentVersionRoute
import com.nothomealone.documents.data.FamilyDocument
import com.nothomealone.documents.ui.form.DocumentFormRequest
import com.nothomealone.documents.ui.form.OpenForm
import com.nothomealone.documents.ui.form.OpenFormState
import com.nothomealone.documents.ui.form.documentFormPanel
import com.nothomealone.documents.ui.form.rememberOpenFormState
import com.nothomealone.documents.ui.renew.renewPanel
import com.nothomealone.resources.Res
import com.nothomealone.resources.documents_mobile_renewal_done
import com.nothomealone.resources.documents_toast_saved
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.text.dateText
import com.nothomealone.text.resolve
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.rememberSnackbarHostState
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.getSystemResourceEnvironment
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/**
 * One document, open: [DocumentContent] wired to [viewModel], with its form and Renew. Once the member no longer sees it,
 * everything open over it closes and the files picked for it go; deleted here, the screen goes back.
 */
@Composable
fun DocumentScreen(
    documentId: String,
    added: Boolean,
    navigator: ShellNavigator,
    viewModel: DocumentViewModel = koinViewModel { parametersOf(documentId) },
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    val panels = rememberDocumentPanelsState()
    val form = rememberOpenFormState()
    var offersSharing by rememberSaveable { mutableStateOf(added) }
    DocumentNotices(viewModel.notices, snackbar) { done ->
        if (done == DocumentAction.Delete) navigator.back() else panels.close()
    }
    LaunchedEffect(panels.open) {
        if (panels.open?.picksMembers == true) viewModel.onMembersNeeded()
    }
    LaunchedEffect(uiState.gone, uiState.viewer.offline) {
        if (uiState.gone || uiState.viewer.offline) panels.closeAll()
        if (uiState.gone) {
            form.open?.let { viewModel.onFormDropped(it.tray) }
            form.close()
        }
    }
    DocumentContent(
        uiState = uiState,
        actions =
            DocumentScreenActions(
                onBack = navigator::back,
                onAllDocuments = navigator::openAllDocuments,
                onRefresh = viewModel::refresh,
                onOpenFile = viewModel::onOpen,
                onSave = viewModel::onSave,
                onEdit = { form.open = OpenForm.Edit() },
                onRenew = { form.open = OpenForm.Renew() },
                onShare = viewModel::onShare,
                onShareOfferTaken = { offersSharing = false },
                onChangeReminders = viewModel::onChangeReminders,
                onDelete = viewModel::onDelete,
                onOpenVersion = { navigator.push(DocumentVersionRoute(documentId, it)) },
            ),
        panels = panels,
        snackbar = snackbar,
        offersSharing = offersSharing,
        formPanel = openFormPanel(form, uiState.document, uiState.gone, snackbar).takeUnless { uiState.gone },
    )
}

/** Keeps the document a form was opened on, as live updates change the screen's and offline takes it away. */
private class FormDocument {
    private var opened: FamilyDocument? = null

    fun openedOn(current: FamilyDocument?): FamilyDocument? = opened ?: current.also { opened = it }
}

/** The document's form or Renew, whichever [form] has open, once the document has loaded; [gone], it lets go of what it holds. */
@Composable
private fun openFormPanel(
    form: OpenFormState,
    document: FamilyDocument?,
    gone: Boolean,
    snackbar: SnackbarHostState,
): DockPanel? {
    val scope = rememberCoroutineScope()
    val open = form.open ?: return null
    val formDocument = remember(open.tray) { FormDocument() }.openedOn(document) ?: return null
    return when (open) {
        is OpenForm.Edit -> {
            documentFormPanel(
                request = remember(formDocument) { DocumentFormRequest.Edit(formDocument) },
                tray = open.tray,
                snackbar = snackbar,
                onClose = form::close,
                onSaved = {
                    form.close()
                    scope.launch { snackbar.show(getString(Res.string.documents_toast_saved)) }
                },
                onRenewInstead = { form.open = OpenForm.Renew() },
                gone = gone,
            )
        }

        is OpenForm.Renew -> {
            renewPanel(
                document = formDocument,
                tray = open.tray,
                snackbar = snackbar,
                onClose = form::close,
                onRenewed = { renewed ->
                    form.close()
                    scope.launch { sayRenewed(renewed, snackbar) }
                },
                gone = gone,
            )
        }

        is OpenForm.New -> {
            null
        }
    }
}

private suspend fun sayRenewed(
    renewed: FamilyDocument,
    snackbar: SnackbarHostState,
) {
    val until = renewed.summary.expiresOn ?: return
    snackbar.show(getString(Res.string.documents_mobile_renewal_done, dateText(until).resolve(getSystemResourceEnvironment())))
}
