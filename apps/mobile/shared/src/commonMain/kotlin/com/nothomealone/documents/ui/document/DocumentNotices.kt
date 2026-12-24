package com.nothomealone.documents.ui.document

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import com.nothomealone.resources.Res
import com.nothomealone.resources.documents_mobile_deletion_failed
import com.nothomealone.resources.documents_mobile_files_all_saved
import com.nothomealone.resources.documents_mobile_files_no_app
import com.nothomealone.resources.documents_mobile_files_open_failed
import com.nothomealone.resources.documents_mobile_files_save_failed
import com.nothomealone.resources.documents_mobile_files_saved
import com.nothomealone.resources.documents_mobile_files_saved_downloads
import com.nothomealone.resources.documents_mobile_reminders_failed
import com.nothomealone.resources.documents_mobile_sharing_failed
import com.nothomealone.resources.documents_toast_reminders_saved
import com.nothomealone.resources.documents_toast_sharing_saved
import com.nothomealone.ui.components.SnackbarHostState
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.getPluralString
import org.jetbrains.compose.resources.getString

/** Says on [snackbar] what came of what was done, and tells [onDone] what the server took. */
@Composable
internal fun DocumentNotices(
    notices: Flow<DocumentNotice>,
    snackbar: SnackbarHostState,
    onDone: (DocumentAction) -> Unit = {},
) {
    val currentOnDone by rememberUpdatedState(onDone)
    LaunchedEffect(notices, snackbar) {
        notices.collect { notice ->
            if (notice is DocumentNotice.Done) currentOnDone(notice.action)
            notice.text()?.let { launch { snackbar.show(it) } }
        }
    }
}

/** Null for a deletion, as its screen closes and the list says it. */
private suspend fun DocumentNotice.text(): String? =
    when (this) {
        is DocumentNotice.Done -> {
            when (action) {
                DocumentAction.Share -> getString(Res.string.documents_toast_sharing_saved)
                DocumentAction.ChangeReminders -> getString(Res.string.documents_toast_reminders_saved)
                DocumentAction.Delete -> null
            }
        }

        is DocumentNotice.Failed -> {
            getString(
                when (action) {
                    DocumentAction.Share -> Res.string.documents_mobile_sharing_failed
                    DocumentAction.ChangeReminders -> Res.string.documents_mobile_reminders_failed
                    DocumentAction.Delete -> Res.string.documents_mobile_deletion_failed
                },
            )
        }

        is DocumentNotice.Saved -> {
            when {
                count > 1 -> getPluralString(Res.plurals.documents_mobile_files_all_saved, count, count)
                inDownloads -> getString(Res.string.documents_mobile_files_saved_downloads)
                else -> getString(Res.string.documents_mobile_files_saved)
            }
        }

        DocumentNotice.SaveFailed -> {
            getString(Res.string.documents_mobile_files_save_failed)
        }

        DocumentNotice.OpenFailed -> {
            getString(Res.string.documents_mobile_files_open_failed)
        }

        DocumentNotice.NoApp -> {
            getString(Res.string.documents_mobile_files_no_app)
        }
    }
