package com.nothomealone.documents.ui.form

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.intl.Locale
import coil3.compose.LocalPlatformContext
import coil3.request.ImageRequest
import com.nothomealone.documents.data.MAX_FILES_PER_DOCUMENT
import com.nothomealone.files.formatBytes
import com.nothomealone.files.ui.picture
import com.nothomealone.files.upload.FileKinds
import com.nothomealone.files.upload.Upload
import com.nothomealone.files.upload.UploadFailure
import com.nothomealone.files.upload.UploadState
import com.nothomealone.files.upload.rememberFilePicker
import com.nothomealone.resources.Res
import com.nothomealone.resources.documents_files_add_more
import com.nothomealone.resources.documents_files_failed
import com.nothomealone.resources.documents_files_keep
import com.nothomealone.resources.documents_files_keep_named
import com.nothomealone.resources.documents_files_not_usable
import com.nothomealone.resources.documents_files_remove
import com.nothomealone.resources.documents_files_retry_named
import com.nothomealone.resources.documents_files_sent
import com.nothomealone.resources.documents_files_storage_full
import com.nothomealone.resources.documents_files_too_large
import com.nothomealone.resources.documents_files_too_large_no_limit
import com.nothomealone.resources.documents_files_too_many
import com.nothomealone.resources.documents_files_waiting
import com.nothomealone.resources.documents_mobile_files_camera
import com.nothomealone.resources.documents_mobile_files_count
import com.nothomealone.resources.documents_mobile_files_deleted_on_save
import com.nothomealone.resources.documents_mobile_files_files
import com.nothomealone.resources.documents_mobile_files_let_go
import com.nothomealone.resources.documents_mobile_files_no_camera_app
import com.nothomealone.resources.documents_mobile_files_not_added
import com.nothomealone.resources.documents_mobile_files_not_supported
import com.nothomealone.resources.documents_mobile_files_paused
import com.nothomealone.resources.documents_mobile_files_photos
import com.nothomealone.resources.documents_mobile_files_sending_of
import com.nothomealone.resources.documents_mobile_files_stop_sending
import com.nothomealone.resources.documents_mobile_files_unreadable
import com.nothomealone.resources.ic_camera
import com.nothomealone.resources.ic_file_image
import com.nothomealone.resources.ic_file_text
import com.nothomealone.resources.ic_file_x
import com.nothomealone.resources.ic_image
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.ic_rotate_ccw
import com.nothomealone.resources.ic_x
import com.nothomealone.ui.components.AddMoreChip
import com.nothomealone.ui.components.DesignLook
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.LeadPicture
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.OptionTile
import com.nothomealone.ui.components.OptionTiles
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.ProgressBar
import com.nothomealone.ui.components.ReorderableRows
import com.nothomealone.ui.components.RowEmphasis
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TryAgainChip
import com.nothomealone.ui.components.underRowWords
import com.nothomealone.ui.theme.NhaSpacing
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource

/** What a form's files and its ways to add more do. */
internal class FormFilesActions(
    val onCamera: () -> Unit = {},
    val onPhotos: () -> Unit = {},
    val onFiles: () -> Unit = {},
    val onRemove: (fileId: String) -> Unit = {},
    val onKeep: (fileId: String) -> Unit = {},
    val onMove: (fileId: String, to: Int) -> Unit = { _, _ -> },
    val onRetry: (fileId: String) -> Unit = {},
)

/**
 * The [FormFilesActions] on [files]; what couldn't be picked is said on [snackbar]. It belongs to the panel, not to its
 * content: what the camera took comes back here after Android ended the app behind it.
 */
@Composable
internal fun rememberFormFilesActions(
    files: PickedFiles,
    snackbar: SnackbarHostState,
): FormFilesActions {
    val picker = rememberFilePicker(FileKinds.PhotosAndPdfs, onPicked = files::onPicked)
    val scope = rememberCoroutineScope()
    LaunchedEffect(files, snackbar) {
        files.problems.collect { problem ->
            snackbar.show(
                when (problem) {
                    PickProblem.TooMany -> getString(Res.string.documents_files_too_many, MAX_FILES_PER_DOCUMENT)
                    PickProblem.Unreadable -> getString(Res.string.documents_mobile_files_unreadable)
                },
            )
        }
    }
    return remember(files, picker, snackbar) {
        FormFilesActions(
            onCamera = {
                if (!picker.camera()) scope.launch { snackbar.show(getString(Res.string.documents_mobile_files_no_camera_app)) }
            },
            onPhotos = {
                picker.gallery(
                    files.files.value.room
                        .coerceAtLeast(1),
                )
            },
            onFiles = picker::files,
            onRemove = files::onRemove,
            onKeep = files::onKeep,
            onMove = files::onMove,
            onRetry = files::onRetry,
        )
    }
}

/**
 * A form's [files] under their [label], in the order the document will show them, each with how far it is or what is
 * wrong with it, then the ways to add more. [none] stands beside the label until there is one.
 */
@Composable
internal fun FormFilesSection(
    files: FormFiles,
    label: String,
    none: String,
    maxFileSize: Long?,
    failure: DocumentSaveFailure?,
    panel: FormPanelState,
    actions: FormFilesActions,
    afterFiles: @Composable () -> Unit = {},
) {
    PanelLabel(
        text = label,
        value =
            if (files.count == 0) none else stringResource(Res.string.documents_mobile_files_count, files.count, MAX_FILES_PER_DOCUMENT),
    )
    val byId = files.files.associateBy { it.id }
    // By their ids alone, so a file's progress doesn't take the one being dragged from the finger.
    ReorderableRows(
        items = files.files.map { it.id },
        key = { it },
        onMove = actions.onMove,
    ) { id, handle ->
        byId[id]?.let { file ->
            FormFileRow(
                file = file,
                maxFileSize = maxFileSize,
                actions = actions,
                onMoveOptions = { panel.picker = FormPicker.MoveFile(id) },
                handle = handle.takeIf { files.files.size > 1 },
            )
        }
    }
    if (files.tooMany) PanelError(stringResource(Res.string.documents_files_too_many, MAX_FILES_PER_DOCUMENT))
    if (failure == DocumentSaveFailure.FilesNotUsable) PanelError(stringResource(Res.string.documents_files_not_usable))
    afterFiles()
    if (files.files.isEmpty() || (panel.addsFiles && files.room > 0)) {
        AddFilesTiles(actions, onTapped = { panel.addsFiles = false })
    } else if (files.room > 0) {
        OptionRow(
            text = stringResource(Res.string.documents_files_add_more),
            icon = Res.drawable.ic_plus,
            onClick = { panel.addsFiles = true },
        )
    }
}

@Composable
private fun AddFilesTiles(
    actions: FormFilesActions,
    onTapped: () -> Unit,
) {
    fun then(open: () -> Unit): () -> Unit =
        {
            onTapped()
            open()
        }
    OptionTiles(
        listOf(
            OptionTile(stringResource(Res.string.documents_mobile_files_camera), Res.drawable.ic_camera, onClick = then(actions.onCamera)),
            OptionTile(stringResource(Res.string.documents_mobile_files_photos), Res.drawable.ic_image, onClick = then(actions.onPhotos)),
            OptionTile(stringResource(Res.string.documents_mobile_files_files), Res.drawable.ic_file_text, onClick = then(actions.onFiles)),
        ),
    )
}

internal val FormFile.name: String
    get() =
        when (this) {
            is FormFile.Stored -> file.name
            is FormFile.Picked -> upload.name
            is FormFile.Refused -> name
        }

@Composable
private fun FormFileRow(
    file: FormFile,
    maxFileSize: Long?,
    actions: FormFilesActions,
    onMoveOptions: () -> Unit,
    handle: (@Composable () -> Unit)?,
) {
    Column {
        when (file) {
            is FormFile.Stored -> StoredRow(file, actions, onMoveOptions, handle)
            is FormFile.Picked -> UploadRow(file.upload, maxFileSize, actions, onMoveOptions, handle)
            is FormFile.Refused -> RefusedRow(file, actions)
        }
    }
}

@Composable
private fun StoredRow(
    stored: FormFile.Stored,
    actions: FormFilesActions,
    onMoveOptions: () -> Unit,
    handle: (@Composable () -> Unit)?,
) {
    val file = stored.file
    val context = LocalPlatformContext.current
    val thumbnail =
        remember(file.thumbnailUrl) {
            file.thumbnailUrl?.let { ImageRequest.Builder(context).picture(it, keptOnDisk = false).build() }
        }
    val lead: @Composable () -> Unit = {
        LeadPicture(thumbnail, fallback = if (file.isPhoto) Res.drawable.ic_file_image else Res.drawable.ic_file_text)
    }
    if (stored.removed) {
        val keep = stringResource(Res.string.documents_files_keep_named, file.name)
        ScreenRow(
            title = file.name,
            supporting = stringResource(Res.string.documents_mobile_files_deleted_on_save),
            emphasis = RowEmphasis.Leaving,
            lead = lead,
            trailing = {
                AddMoreChip(
                    text = stringResource(Res.string.documents_files_keep),
                    icon = Res.drawable.ic_rotate_ccw,
                    onClick = { actions.onKeep(file.id) },
                    modifier = Modifier.semantics { contentDescription = keep },
                )
            },
        )
    } else {
        PlacedRow(file.id, file.name, file.size, lead, actions, onMoveOptions, handle)
    }
}

/** A file the document will have, to remove or to move among the others. */
@Composable
private fun PlacedRow(
    id: String,
    name: String,
    size: Long,
    lead: @Composable () -> Unit,
    actions: FormFilesActions,
    onMoveOptions: () -> Unit,
    handle: (@Composable () -> Unit)?,
) = ScreenRow(
    title = name,
    supporting = formatBytes(size, Locale.current.language),
    lead = lead,
    trailing = {
        Row {
            Cross(stringResource(Res.string.documents_files_remove, name)) { actions.onRemove(id) }
            handle?.invoke()
        }
    },
    onClick = onMoveOptions.takeIf { handle != null },
)

@Composable
private fun UploadRow(
    upload: Upload,
    maxFileSize: Long?,
    actions: FormFilesActions,
    onMoveOptions: () -> Unit,
    handle: (@Composable () -> Unit)?,
) {
    val lead: @Composable () -> Unit = {
        val isPhoto = upload.mediaType.lowercase().startsWith("image/")
        LeadPicture(upload.cachedPath.takeIf { isPhoto }, fallback = if (isPhoto) Res.drawable.ic_file_image else Res.drawable.ic_file_text)
    }
    when (val state = upload.state) {
        is UploadState.Uploaded -> {
            PlacedRow(upload.id, upload.name, upload.size, lead, actions, onMoveOptions, handle)
        }

        is UploadState.Failed -> {
            FailedUploadRow(upload, state.failure, maxFileSize, lead, actions)
        }

        UploadState.Waiting -> {
            SendingRow(upload, stringResource(Res.string.documents_files_waiting), lead, actions)
        }

        is UploadState.Paused -> {
            SendingRow(upload, stringResource(Res.string.documents_mobile_files_paused), lead, actions)
        }

        is UploadState.Uploading -> {
            val percent = percentOf(state.sentBytes, upload.size)
            SendingRow(upload, stringResource(Res.string.documents_files_sent, percent), lead, actions)
            ProgressBar(
                progress = percent.toFloat() / ALL_PERCENT,
                contentDescription = upload.name,
                modifier = Modifier.underRowWords().padding(end = DesignLook.sidePadding, bottom = NhaSpacing.space2),
            )
        }
    }
}

private const val ALL_PERCENT = 100

private fun percentOf(
    sent: Long,
    size: Long,
): Int = if (size > 0) (sent * ALL_PERCENT / size).toInt().coerceIn(0, ALL_PERCENT) else 0

@Composable
private fun SendingRow(
    upload: Upload,
    state: String,
    lead: @Composable () -> Unit,
    actions: FormFilesActions,
) = ScreenRow(
    title = upload.name,
    supporting = state,
    lead = lead,
    trailing = {
        Cross(stringResource(Res.string.documents_mobile_files_stop_sending, upload.name)) { actions.onRemove(upload.id) }
    },
)

/** One that wasn't sent: what to do about it under it, and "Try again" where that can help. */
@Composable
private fun FailedUploadRow(
    upload: Upload,
    failure: UploadFailure,
    maxFileSize: Long?,
    lead: @Composable () -> Unit,
    actions: FormFilesActions,
) {
    val tooLarge = failure is UploadFailure.TooLarge
    ScreenRow(
        title = upload.name,
        supporting = stringResource(if (tooLarge) Res.string.documents_mobile_files_not_added else Res.string.documents_files_failed),
        emphasis = RowEmphasis.Wrong,
        lead = lead,
        trailing = {
            Cross(stringResource(Res.string.documents_mobile_files_let_go, upload.name)) { actions.onRemove(upload.id) }
        },
    )
    when (failure) {
        is UploadFailure.TooLarge -> PanelError(tooLargeText(failure.maxSize ?: maxFileSize))
        UploadFailure.StorageNearlyFull -> PanelError(stringResource(Res.string.documents_files_storage_full))
        UploadFailure.Failed -> Unit
    }
    if (failure.retryable) {
        TryAgainChip(
            description = stringResource(Res.string.documents_files_retry_named, upload.name),
            onClick = { actions.onRetry(upload.id) },
            modifier = Modifier.underRowWords(),
        )
    }
}

@Composable
private fun tooLargeText(limit: Long?): String =
    if (limit == null) {
        stringResource(Res.string.documents_files_too_large_no_limit)
    } else {
        stringResource(Res.string.documents_files_too_large, formatBytes(limit, Locale.current.language))
    }

@Composable
private fun RefusedRow(
    file: FormFile.Refused,
    actions: FormFilesActions,
) {
    ScreenRow(
        title = file.name,
        supporting = stringResource(Res.string.documents_mobile_files_not_added),
        emphasis = RowEmphasis.Wrong,
        lead = { LeadTile(Res.drawable.ic_file_x) },
        trailing = {
            Cross(stringResource(Res.string.documents_mobile_files_let_go, file.name)) { actions.onRemove(file.id) }
        },
    )
    PanelError(stringResource(Res.string.documents_mobile_files_not_supported, file.name))
}

@Composable
private fun Cross(
    label: String,
    onClick: () -> Unit,
) = IconButton(icon = Res.drawable.ic_x, contentDescription = label, onClick = onClick)

/** "Sending 2 of 3" while a picked file is still on its way; null once none is, though one may have failed. */
@Composable
internal fun sendingText(files: FormFiles): String? {
    val sending = files.coming > 0 || files.files.any { it is FormFile.Picked && it.upload.state.isOnItsWay }
    return if (sending) {
        stringResource(Res.string.documents_mobile_files_sending_of, files.sentCount + 1, files.pickedCount)
    } else {
        null
    }
}

private val UploadState.isOnItsWay: Boolean
    get() = this is UploadState.Waiting || this is UploadState.Uploading || this is UploadState.Paused
