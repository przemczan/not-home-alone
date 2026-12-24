package com.nothomealone.documents.ui.today

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.documents.data.DocumentsViewer
import com.nothomealone.documents.data.ExpiringSoon
import com.nothomealone.documents.ui.DocumentRow
import com.nothomealone.modules.ModuleKeys
import com.nothomealone.modules.TodaySection
import com.nothomealone.modules.TodaySectionContent
import com.nothomealone.resources.Res
import com.nothomealone.resources.documents_mobile_all
import com.nothomealone.resources.documents_mobile_today_failed
import com.nothomealone.resources.documents_mobile_today_no_answer
import com.nothomealone.resources.documents_name
import com.nothomealone.resources.documents_today_more
import com.nothomealone.resources.ic_cloud_off
import com.nothomealone.resources.ic_files
import com.nothomealone.resources.mobile_states_try_again
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.RowArrow
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.components.SnackbarHostState
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel

/** Documents' part of Today: the first five that expire soon, each opening its document, then how many more there are. */
object DocumentsTodaySection : TodaySection {
    override val order: Int = 2

    @Composable
    override fun content(
        navigator: ShellNavigator,
        snackbar: SnackbarHostState,
    ): TodaySectionContent = documentsTodayContent(koinViewModel<DocumentsTodayViewModel>(), navigator)
}

/** [DocumentsTodaySection] over [viewModel]. */
@Composable
internal fun documentsTodayContent(
    viewModel: DocumentsTodayViewModel,
    navigator: ShellNavigator,
): TodaySectionContent {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    return documentsTodayContent(uiState, navigator, onRetry = viewModel::refresh)
}

@Composable
internal fun documentsTodayContent(
    uiState: DocumentsTodayUiState,
    navigator: ShellNavigator,
    onRetry: suspend () -> Unit,
): TodaySectionContent {
    val onOpenAll = { navigator.openModule(ModuleKeys.DOCUMENTS) }
    return TodaySectionContent(
        state = uiState.sectionState,
        onRetry = onRetry,
        rows =
            uiState.shown?.let { shown ->
                {
                    ExpiringSoonRows(
                        shown = shown,
                        viewer = uiState.viewer,
                        onOpenAll = onOpenAll,
                        onOpen = { navigator.openLink("/${ModuleKeys.DOCUMENTS}/$it") },
                    )
                }
            },
        failure = { DidNotLoad(onOpenAll, onRetry) },
    )
}

@Composable
private fun DocumentsTitle(onOpenAll: () -> Unit) =
    SectionTitle(
        title = stringResource(Res.string.documents_name),
        action = stringResource(Res.string.documents_mobile_all),
        onAction = onOpenAll,
        opensScreen = true,
    )

@Composable
private fun ExpiringSoonRows(
    shown: ExpiringSoon,
    viewer: DocumentsViewer,
    onOpenAll: () -> Unit,
    onOpen: (documentId: String) -> Unit,
) {
    val today = viewer.today ?: return
    DocumentsTitle(onOpenAll)
    shown.documents.forEach { document ->
        key(document.id) { DocumentRow(document, viewer.people, today, onOpen = { onOpen(document.id) }) }
    }
    val more = shown.total - shown.documents.size
    if (more > 0) {
        ScreenRow(
            title = pluralStringResource(Res.plurals.documents_today_more, more, more),
            lead = { Icon(icon = Res.drawable.ic_files, contentDescription = null) },
            trailing = { RowArrow() },
            onClick = onOpenAll,
            modifier = Modifier.testTag("documents-today-more"),
        )
    }
}

/** A tap anywhere on the row loads the section again, once at a time. */
@Composable
private fun DidNotLoad(
    onOpenAll: () -> Unit,
    onRetry: suspend () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    DocumentsTitle(onOpenAll)
    ScreenRow(
        title = stringResource(Res.string.documents_mobile_today_failed),
        supporting = stringResource(Res.string.documents_mobile_today_no_answer),
        value = stringResource(Res.string.mobile_states_try_again),
        strongValue = true,
        lead = { LeadTile(Res.drawable.ic_cloud_off) },
        onClick = {
            if (!busy) {
                busy = true
                scope.launch {
                    try {
                        onRetry()
                    } finally {
                        busy = false
                    }
                }
            }
        },
        modifier = Modifier.testTag("documents-today-try-again"),
    )
}
