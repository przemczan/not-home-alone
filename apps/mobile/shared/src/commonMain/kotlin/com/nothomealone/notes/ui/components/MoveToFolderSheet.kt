package com.nothomealone.notes.ui.components

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import com.composeunstyled.Text
import com.nothomealone.notes.data.NoteFolder
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_folder
import com.nothomealone.resources.ic_folder_plus
import com.nothomealone.resources.ic_inbox
import com.nothomealone.resources.notes_filing_move_hint
import com.nothomealone.resources.notes_filing_move_to
import com.nothomealone.resources.notes_filing_no_folder
import com.nothomealone.resources.notes_folders_new
import com.nothomealone.shell.memberColor
import com.nothomealone.states.OfflineGuard
import com.nothomealone.states.offlineDisabled
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/**
 * Move to folder (design 8.7): No folder and the member's [folders], the one the note is in now
 * ([currentFolderId], null for No folder) marked, and "New folder" at the end. Tapping a place calls
 * [onMove] with its folder, null for No folder, and closes the sheet; "New folder" calls [onNewFolder] and
 * leaves the sheet to the caller, who hides it and opens the folder form. Moving is guarded by [guard]
 * while offline. [onDismiss] follows once the sheet is off screen. Rows are tagged `move-folder-none`,
 * `move-folder-<id>` and `move-new-folder`.
 */
@Composable
internal fun MoveToFolderSheet(
    state: BottomSheetState,
    folders: List<NoteFolder>,
    currentFolderId: String?,
    guard: OfflineGuard,
    onMove: (NoteFolder?) -> Unit,
    onNewFolder: () -> Unit,
    onDismiss: () -> Unit = {},
) {
    val scope = rememberCoroutineScope()
    val offline by guard.isOffline.collectAsState()

    fun move(folder: NoteFolder?) =
        guard.guard {
            onMove(folder)
            scope.launch { state.hide() }
        }
    BottomSheet(state = state, onDismiss = onDismiss, title = stringResource(Res.string.notes_filing_move_to)) {
        Text(
            text = stringResource(Res.string.notes_filing_move_hint),
            style = NhaTheme.typography.bodySm,
            color = NhaTheme.colors.mutedForeground,
            modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
        )
        Column(modifier = Modifier.fillMaxWidth().selectableGroup()) {
            PlaceRow(
                title = stringResource(Res.string.notes_filing_no_folder),
                icon = Res.drawable.ic_inbox,
                iconTint = null,
                current = currentFolderId == null,
                offline = offline,
                modifier = Modifier.testTag("move-folder-none"),
                onClick = { move(null) },
            )
            folders.forEach { folder ->
                key(folder.id) {
                    PlaceRow(
                        title = folder.name,
                        icon = Res.drawable.ic_folder,
                        iconTint = memberColor(folder.colour.apiValue).foreground,
                        current = folder.id == currentFolderId,
                        offline = offline,
                        modifier = Modifier.testTag("move-folder-${folder.id}"),
                        onClick = { move(folder) },
                    )
                }
            }
        }
        ListRow(
            title = stringResource(Res.string.notes_folders_new),
            leading = { Icon(icon = Res.drawable.ic_folder_plus, contentDescription = null, tint = NhaTheme.colors.mutedForeground) },
            modifier = Modifier.testTag("move-new-folder").offlineDisabled(offline),
            onClick = { guard.guard(onNewFolder) },
        )
    }
}

@Composable
private fun PlaceRow(
    title: String,
    icon: DrawableResource,
    iconTint: Color?,
    current: Boolean,
    offline: Boolean,
    modifier: Modifier,
    onClick: () -> Unit,
) {
    val check: @Composable () -> Unit = {
        Icon(icon = Res.drawable.ic_check, contentDescription = null, size = NhaSpacing.space5, tint = NhaTheme.colors.foreground)
    }
    ListRow(
        title = title,
        leading = { Icon(icon = icon, contentDescription = null, tint = iconTint ?: NhaTheme.colors.mutedForeground) },
        trailing = if (current) check else null,
        selected = current,
        modifier = modifier.offlineDisabled(offline),
        onClick = onClick,
    )
}
