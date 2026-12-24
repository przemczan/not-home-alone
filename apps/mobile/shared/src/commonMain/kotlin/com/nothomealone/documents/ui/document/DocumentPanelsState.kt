package com.nothomealone.documents.ui.document

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue

/** The document's own panels; its form and Renew are an OpenForm. */
internal enum class DocumentPanelKind {
    Options,
    WhoSees,

    /** [WhoSees] with the family picked, as the offer to share a new document opens it. */
    ShareWithFamily,
    Reminders,
    Delete,
    ;

    val picksMembers: Boolean get() = this == WhoSees || this == ShareWithFamily || this == Reminders
}

/** Which of the document's panels is open, and which of its photos fills the screen. */
@Stable
internal class DocumentPanelsState(
    open: DocumentPanelKind? = null,
    photoId: String? = null,
) {
    var open: DocumentPanelKind? by mutableStateOf(open)
    var photoId: String? by mutableStateOf(photoId)

    fun close() {
        open = null
    }

    fun closeAll() {
        open = null
        photoId = null
    }
}

@Composable
internal fun rememberDocumentPanelsState(): DocumentPanelsState = rememberSaveable(saver = panelsSaver) { DocumentPanelsState() }

private val panelsSaver: Saver<DocumentPanelsState, Any> =
    listSaver(
        save = { listOf(it.open?.name, it.photoId) },
        restore = { (open, photoId) -> DocumentPanelsState(open?.let(DocumentPanelKind::valueOf), photoId) },
    )
