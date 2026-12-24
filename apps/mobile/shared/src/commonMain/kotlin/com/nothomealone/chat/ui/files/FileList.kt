package com.nothomealone.chat.ui.files

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import com.nothomealone.chat.data.MessageFile
import com.nothomealone.chat.data.MessageFileKind
import com.nothomealone.chat.ui.components.fileKindIcon
import com.nothomealone.chat.ui.components.opensInViewer
import com.nothomealone.chat.ui.listTime
import com.nothomealone.chat.ui.search.nextPage
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_attach_media
import com.nothomealone.resources.chat_files_open_image
import com.nothomealone.resources.chat_screens_all_of
import com.nothomealone.resources.chat_screens_files_load_failed_title
import com.nothomealone.resources.chat_screens_other_files
import com.nothomealone.resources.chat_viewer_video
import com.nothomealone.ui.components.GridPicture
import com.nothomealone.ui.components.PICTURE_GRID_COLUMNS
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.components.pictureGrid
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/** How many pictures show before the grid is opened whole, so the other files stay in reach. */
private const val PICTURES_SHOWN = PICTURE_GRID_COLUMNS * 2

/** Photos and videos as a grid, folded until "All 45", then the other files as rows; each loads on as it is scrolled. */
@Composable
internal fun FileList(
    found: FoundFiles,
    saving: Set<String>,
    nameOf: (memberId: String) -> String,
    now: Instant,
    timeZone: TimeZone,
    actions: ConversationFilesActions,
    padding: PaddingValues,
    onView: (MessageFile) -> Unit,
) {
    var unfolded by rememberSaveable { mutableStateOf(false) }
    val photos = found.photos
    val others = found.others
    val whole = unfolded || photos.total <= PICTURES_SHOWN
    // Another name's files start at their top.
    key(found.query) {
        LazyColumn(state = rememberLazyListState(), modifier = Modifier.fillMaxSize(), contentPadding = padding) {
            if (photos.items.isNotEmpty()) {
                item(key = "photos") {
                    SectionTitle(
                        title = stringResource(Res.string.chat_attach_media),
                        count = photos.total.takeIf { whole },
                        action = if (whole) null else stringResource(Res.string.chat_screens_all_of, photos.total.toString()),
                        onAction = { unfolded = true },
                    )
                }
                pictureGrid(if (whole) photos.items else photos.items.take(PICTURES_SHOWN), keyOf = { it.file.id }) { sent ->
                    val file = sent.file
                    gridPicture(file, onClick = { if (file.opensInViewer) onView(file) else actions.onDownload(file) })
                }
                if (whole) {
                    nextPage("photos", photos.nextPage, Res.string.chat_screens_files_load_failed_title, actions.onLoadMorePhotos)
                }
            }
            if (others.items.isNotEmpty()) {
                item(key = "others") { SectionTitle(stringResource(Res.string.chat_screens_other_files), count = others.total) }
                items(others.items, key = { it.file.id }) { sent ->
                    ChatFileRow(
                        sent = sent,
                        query = found.query,
                        nameOf = nameOf,
                        time = listTime(sent.sentAt, now, timeZone),
                        saving = sent.file.id in saving,
                        onClick = { actions.onDownload(sent.file) },
                    )
                }
                nextPage("others", others.nextPage, Res.string.chat_screens_files_load_failed_title, actions.onLoadMoreOthers)
            }
        }
    }
}

@Composable
private fun gridPicture(
    file: MessageFile,
    onClick: () -> Unit,
): GridPicture {
    val video = file.kind == MessageFileKind.Video
    return GridPicture(
        label =
            when {
                video -> stringResource(Res.string.chat_viewer_video, file.name)
                file.opensInViewer -> stringResource(Res.string.chat_files_open_image, file.name)
                else -> file.name
            },
        model = file.thumbnailUrl,
        fallback = fileKindIcon(file.mediaType),
        video = video,
        onClick = onClick,
    )
}
