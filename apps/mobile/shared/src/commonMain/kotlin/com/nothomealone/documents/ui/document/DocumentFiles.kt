package com.nothomealone.documents.ui.document

import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.intl.Locale
import coil3.compose.LocalPlatformContext
import coil3.request.ImageRequest
import com.nothomealone.documents.data.DocumentFile
import com.nothomealone.files.formatBytes
import com.nothomealone.files.ui.ImageViewer
import com.nothomealone.files.ui.Picture
import com.nothomealone.files.ui.picture
import com.nothomealone.resources.Res
import com.nothomealone.resources.documents_document_open_file
import com.nothomealone.resources.documents_document_pdf
import com.nothomealone.resources.documents_mobile_files_save_photo
import com.nothomealone.resources.documents_viewer_position
import com.nothomealone.resources.ic_download
import com.nothomealone.resources.ic_external_link
import com.nothomealone.resources.ic_file_image
import com.nothomealone.resources.ic_file_text
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.GridPicture
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.LargePictures
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.Spinner
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource

/** A document's or an earlier version's files: its photos as pictures, then a row for each PDF, which spins while [busyFiles] has it. */
internal fun LazyListScope.documentFiles(
    files: List<DocumentFile>,
    busyFiles: Set<String>,
    onOpen: (DocumentFile) -> Unit,
) {
    val (photos, papers) = files.partition { it.isPhoto }
    if (photos.isNotEmpty()) {
        item(key = "photos") { LargePictures(photos.map { photo -> key(photo.id) { photoPicture(photo, onClick = { onOpen(photo) }) } }) }
    }
    items(papers, key = { "file-${it.id}" }) { paper -> PaperRow(paper, busy = paper.id in busyFiles, onOpen = { onOpen(paper) }) }
}

@Composable
private fun photoPicture(
    photo: DocumentFile,
    onClick: () -> Unit,
): GridPicture {
    val context = LocalPlatformContext.current
    val request = remember(photo) { ImageRequest.Builder(context).picture(photo.thumbnailUrl, keptOnDisk = false).build() }
    return GridPicture(
        label = stringResource(Res.string.documents_document_open_file, photo.name),
        model = request,
        fallback = Res.drawable.ic_file_image,
        onClick = onClick,
    )
}

@Composable
private fun PaperRow(
    file: DocumentFile,
    busy: Boolean,
    onOpen: () -> Unit,
) = ScreenRow(
    title = file.name,
    supporting = stringResource(Res.string.documents_document_pdf, formatBytes(file.size, Locale.current.language)),
    lead = { LeadTile(Res.drawable.ic_file_text) },
    trailing = {
        if (busy) {
            Spinner()
        } else {
            Icon(
                icon = Res.drawable.ic_external_link,
                contentDescription = null,
                size = NhaSpacing.space5,
                tint = NhaTheme.colors.subtleForeground,
            )
        }
    },
    onClick = onOpen.takeUnless { busy },
    modifier = Modifier.testTag("document-file-${file.id}"),
)

/** The photos among [files] over the screen, from the one of [fileId], each saved on the phone from the dock. */
@Composable
internal fun DocumentPhotos(
    files: List<DocumentFile>,
    fileId: String,
    title: String,
    busyFiles: Set<String>,
    snackbar: SnackbarHostState,
    onView: (fileId: String) -> Unit,
    onSave: (DocumentFile) -> Unit,
    onClose: () -> Unit,
) {
    val photos = remember(files) { files.filter { it.isPhoto } }
    val index = photos.indexOfFirst { it.id == fileId }
    // Taken out of the document meanwhile.
    LaunchedEffect(index < 0) { if (index < 0) onClose() }
    if (index < 0) return
    val viewed = photos[index]
    ImageViewer(
        images = remember(photos) { photos.map { Picture(it.id, it.name, it.thumbnailUrl, it.displayUrl, keptOnDisk = false) } },
        initialIndex = index,
        title = title,
        status = ScreenStatus(photoStatus(viewed, index, photos.size)),
        snackbar = snackbar,
        onPageChange = { page -> photos.getOrNull(page)?.let { onView(it.id) } },
        onClose = onClose,
        dock = { dock ->
            Dock(state = dock, snackbar = snackbar) {
                DockButtonRow(
                    text = stringResource(Res.string.documents_mobile_files_save_photo),
                    icon = Res.drawable.ic_download,
                    onClick = { onSave(viewed) },
                    busy = viewed.id in busyFiles,
                    modifier = Modifier.testTag("document-photo-save"),
                )
            }
        },
    )
}

/** "passport.jpg · 1 of 3". */
@Composable
private fun photoStatus(
    photo: DocumentFile,
    index: Int,
    count: Int,
): String {
    if (count == 1) return photo.name
    return "${photo.name} · ${stringResource(Res.string.documents_viewer_position, (index + 1).toString(), count.toString())}"
}
