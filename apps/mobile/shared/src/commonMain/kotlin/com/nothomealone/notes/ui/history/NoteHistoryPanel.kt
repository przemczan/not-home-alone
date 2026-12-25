package com.nothomealone.notes.ui.history

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.data.cache.LoadState
import com.nothomealone.members.Member
import com.nothomealone.notes.data.NoteVersionKind
import com.nothomealone.notes.data.NoteVersionSummary
import com.nothomealone.resources.Res
import com.nothomealone.resources.notes_history_empty
import com.nothomealone.resources.notes_history_load_failed
import com.nothomealone.resources.notes_history_title
import com.nothomealone.resources.notes_mobile_history_first
import com.nothomealone.resources.notes_mobile_history_kept
import com.nothomealone.resources.notes_mobile_history_now
import com.nothomealone.resources.notes_mobile_history_open
import com.nothomealone.resources.notes_mobile_history_restored
import com.nothomealone.shell.rememberOwnViewModelStoreOwner
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.LocalDockState
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PartLoading
import com.nothomealone.ui.components.PickRow
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.theme.memberColor
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf
import kotlin.time.Clock

/** The history of [noteId] while its panel is open; the next opening starts afresh. */
@Composable
internal fun noteHistoryViewModel(noteId: String): NoteHistoryViewModel =
    koinViewModel(viewModelStoreOwner = rememberOwnViewModelStoreOwner(noteId)) { parametersOf(noteId) }

/**
 * A note's versions, newest first, to pick one and open it with the wide button ([onOpen]). The newest that isn't the
 * note as it is now is picked already, as it is what the member most likely wants back.
 */
@Composable
internal fun noteHistoryPanel(
    viewModel: NoteHistoryViewModel,
    timeZone: TimeZone,
    clock: Clock,
    onOpen: (versionId: String) -> Unit,
    onClose: () -> Unit,
    onLeave: () -> Unit,
): DockPanel {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val state = uiState.versions
    val versions = (state as? LoadState.Content)?.data.orEmpty()
    var pickedId by remember { mutableStateOf<String?>(null) }
    // One picked may be dropped from the history while the panel is open.
    val picked = versions.find { it.id == pickedId } ?: versions.getOrNull(1) ?: versions.firstOrNull()
    val title = stringResource(Res.string.notes_history_title)
    return DockPanel(
        key = "note-history",
        title = title,
        onClose = onClose,
        row = {
            if (state is LoadState.Error) {
                TryAgainRow(viewModel::refresh)
            } else {
                val dock = LocalDockState.current
                DockButtonRow(
                    text = stringResource(Res.string.notes_mobile_history_open),
                    onClick = {
                        picked?.let { version ->
                            dock.closeThen { onOpen(version.id) }
                            // [onClose] goes back to the panel before; opening a version leaves them all.
                            onLeave()
                        }
                    },
                    enabled = picked != null,
                    modifier = Modifier.testTag("note-version-open"),
                )
            }
        },
    ) {
        PanelTitle(title, supporting = stringResource(Res.string.notes_mobile_history_kept))
        when (state) {
            LoadState.Loading -> {
                PartLoading()
            }

            is LoadState.Error -> {
                PanelText(stringResource(Res.string.notes_history_load_failed))
            }

            is LoadState.Content -> {
                if (versions.isEmpty()) PanelText(stringResource(Res.string.notes_history_empty))
                val now = remember(versions) { clock.now() }
                versions.forEachIndexed { index, version ->
                    val saver = uiState.members.find { it.id == version.savedBy }
                    val name = saverName(saver, uiState.viewerId)
                    PickRow(
                        text = versionTime(version.savedAt, now, timeZone),
                        picked = version.id == picked?.id,
                        onPick = { pickedId = version.id },
                        supporting =
                            if (index ==
                                0
                            ) {
                                stringResource(Res.string.notes_mobile_history_now, name)
                            } else {
                                savedLine(version, name)
                            },
                        lead = { SaverAvatar(saver, name) },
                        modifier = Modifier.testTag("note-version-${version.id}"),
                    )
                }
            }
        }
    }
}

/** Who saved an older version, and whether it was a restore or the note as first made. */
@Composable
private fun savedLine(
    version: NoteVersionSummary,
    name: String,
): String {
    val restoredFrom = version.restoredFromNumber
    return when {
        version.kind == NoteVersionKind.Restore && restoredFrom != null -> {
            stringResource(Res.string.notes_mobile_history_restored, name, restoredFrom.toString())
        }

        version.number == FIRST_VERSION -> {
            stringResource(Res.string.notes_mobile_history_first, name)
        }

        else -> {
            name
        }
    }
}

@Composable
private fun SaverAvatar(
    saver: Member?,
    name: String,
) = Avatar(
    name = saver?.displayName ?: name,
    color = memberColor(saver?.colour),
    size = AvatarSize.Md,
    photoUrl = saver?.avatarUrl,
)

private const val FIRST_VERSION = 1
