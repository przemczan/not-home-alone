package com.nothomealone.notes.ui

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.LifecycleStartEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.compose.NavigationEventHandler
import androidx.navigationevent.compose.rememberNavigationEventState
import com.nothomealone.notes.NewNoteRoute
import com.nothomealone.notes.NoteRoute
import com.nothomealone.notes.data.CHECKLIST_ITEM_TEXT_MAX_LENGTH
import com.nothomealone.notes.data.NOTE_TITLE_MAX_LENGTH
import com.nothomealone.notes.data.NoteFolder
import com.nothomealone.notes.ui.checklist.DraftChecklist
import com.nothomealone.notes.ui.checklist.DraftChecklistItem
import com.nothomealone.notes.ui.checklist.draftChecklistSection
import com.nothomealone.notes.ui.checklist.draftItemPanel
import com.nothomealone.notes.ui.editor.MarkdownView
import com.nothomealone.notes.ui.editor.formatTools
import com.nothomealone.notes.ui.editor.linkPanel
import com.nothomealone.notes.ui.editor.rememberNoteEditorState
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_pencil
import com.nothomealone.resources.notes_checklist_default_title
import com.nothomealone.resources.notes_checklist_new_item
import com.nothomealone.resources.notes_editor_saving
import com.nothomealone.resources.notes_filing_undo
import com.nothomealone.resources.notes_list_offline
import com.nothomealone.resources.notes_mobile_checklist_add_typed
import com.nothomealone.resources.notes_mobile_checklist_deleted
import com.nothomealone.resources.notes_mobile_list_offline_field
import com.nothomealone.resources.notes_mobile_note_done
import com.nothomealone.resources.notes_mobile_note_edit
import com.nothomealone.resources.notes_mobile_note_everyone
import com.nothomealone.resources.notes_mobile_note_only_you
import com.nothomealone.resources.notes_mobile_note_options_not_set
import com.nothomealone.resources.notes_mobile_note_tools
import com.nothomealone.resources.notes_new_note_not_saved
import com.nothomealone.resources.notes_note_note_title
import com.nothomealone.resources.notes_note_save_failed
import com.nothomealone.resources.notes_note_unsaved
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.OfflineGuard
import com.nothomealone.states.rememberOfflineGuard
import com.nothomealone.ui.components.DesignLook
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockAction
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.DockToolRow
import com.nothomealone.ui.components.DockTryAgainRow
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.ScreenTitleField
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.SnackbarResult
import com.nothomealone.ui.components.offlineStatus
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.components.screenPanel
import com.nothomealone.ui.theme.NhaSpacing
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/**
 * A new note or checklist: [NewNoteContent] wired to [viewModel]'s draft. The member leaves it with the note made, and
 * the screen underneath says so. It is made too as the app or another screen takes this one's place, and then the note
 * itself is here when they return.
 */
@Composable
fun NewNoteScreen(
    route: NewNoteRoute,
    navigator: ShellNavigator,
    viewModel: NewNoteViewModel =
        run {
            val checklistTitle = stringResource(Res.string.notes_checklist_default_title)
            koinViewModel { parametersOf(route, checklistTitle) }
        },
    carriedNotices: CarriedNotices = koinInject(),
) {
    val draft = viewModel.draft
    val folders by viewModel.folders.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    val guard = rememberOfflineGuard(snackbar, stringResource(Res.string.notes_list_offline))
    LaunchedEffect(draft) {
        draft.exits.collect { exit ->
            when (exit) {
                is NewNoteExit.Back -> {
                    if (exit.made) carriedNotices.carry(NotesNotice.Made)
                    navigator.back()
                }

                is NewNoteExit.Open -> {
                    navigator.replace(NoteRoute(exit.noteId))
                }
            }
        }
    }
    LifecycleStartEffect(draft) { onStopOrDispose { draft.keep() } }
    NewNoteContent(draft = draft, folders = folders, guard = guard, snackbar = snackbar)
}

/**
 * The [draft] as drawn. A note starts with writing its text, the format tools in the dock; a checklist with adding items,
 * and the checklist tool and the pencil go from one to the other. Nothing can change offline or while the note is made.
 */
@Composable
internal fun NewNoteContent(
    draft: NewNoteDraft,
    folders: List<NoteFolder>,
    guard: OfflineGuard,
    snackbar: SnackbarHostState,
    mode: NoteMode = rememberSaveable(saver = noteModeSaver) { NoteMode(writing = !draft.isChecklist) },
) {
    val state by draft.state.collectAsStateWithLifecycle()
    val offline by guard.isOffline.collectAsState()
    val checklist = draft.checklist
    val fields = rememberDraftFields(draft)
    val listState = rememberLazyListState()
    // Once the note is made only its options are left to set, so the draft no longer changes.
    val locked = state.saving || state.problem == NewNoteProblem.OptionsNotSet
    val enabled = !offline && !locked

    NavigationEventHandler(
        state = rememberNavigationEventState(NavigationEventInfo.None),
        isBackEnabled = true,
        onBackCompleted = draft::leave,
    )
    LaunchedEffect(checklist) { snapshotFlow { checklist.itemsToCreate() }.drop(1).collect { draft.changed() } }
    LaunchedEffect(draft, snackbar) {
        draft.failures.collect { cause -> launch { snackbar.show(getString(notesFailureText(cause))) } }
    }

    val sayDeleted = rememberSayDeleted(snackbar)
    val savedAsChecklist = draft.isChecklist || checklist.items.isNotEmpty()
    // Left blank, a checklist is made as "Checklist".
    val titleHint = stringResource(if (savedAsChecklist) Res.string.notes_checklist_default_title else Res.string.notes_note_note_title)
    ScreenLayout(
        title = titleHint,
        status = newNoteStatus(state, offline),
        onBack = draft::leave,
        titleField = {
            ScreenTitleField(
                state = fields.title,
                placeholder = titleHint,
                enabled = enabled,
                maxLength = NOTE_TITLE_MAX_LENGTH,
                modifier = Modifier.testTag("note-title"),
            )
        },
        dock = { dock ->
            val openItem = mode.openItemId
            val panel =
                screenPanel {
                    when {
                        locked -> null
                        mode.linking && enabled -> linkPanel(fields.editor, onClose = { mode.linking = false })
                        openItem != null -> draftItemPanel(checklist, openItem, sayDeleted) { mode.openItemId = null }
                        else -> newNotePanel(mode.panels, draft, state, folders, offline)
                    }
                }
            Dock(state = dock, snackbar = snackbar, panel = panel) {
                NewNoteDockRow(draft, state, offline, fields, mode, listState)
            }
        },
    ) { padding ->
        DraftParts(draft, state.problem, fields, mode, enabled, listState, padding)
    }
}

/** The title and text the member writes, starting from what [draft] has when they come back to it. */
@Composable
private fun rememberDraftFields(draft: NewNoteDraft): NoteFields {
    val editor = rememberNoteEditorState(draft.text)
    val title = rememberTextFieldState(draft.title)
    LaunchedEffect(title, editor) {
        snapshotFlow { title.text.toString() }.collect { draft.change(it, editor.markdown) }
    }
    return remember(title, editor) { NoteFields(title, editor) { text -> draft.change(title.text.toString(), text) } }
}

@Composable
private fun newNoteStatus(
    state: NewNoteState,
    offline: Boolean,
): ScreenStatus =
    when {
        state.saving -> ScreenStatus(stringResource(Res.string.notes_editor_saving))
        offline -> offlineStatus()
        state.problem == NewNoteProblem.NotMade -> ScreenStatus(stringResource(Res.string.notes_new_note_not_saved))
        state.problem == NewNoteProblem.OptionsNotSet -> ScreenStatus(stringResource(Res.string.notes_note_unsaved))
        state.options.shared -> ScreenStatus(stringResource(Res.string.notes_mobile_note_everyone))
        else -> ScreenStatus(stringResource(Res.string.notes_mobile_note_only_you))
    }

/** Says on [snackbar] that an item was deleted, with Undo. The item's panel is closed by then, so the screen remembers it. */
@Composable
private fun rememberSayDeleted(snackbar: SnackbarHostState): (DraftChecklistItem, undo: () -> Unit) -> Unit {
    val scope = rememberCoroutineScope()
    return { item, undo ->
        scope.launch {
            val message = getString(Res.string.notes_mobile_checklist_deleted, item.text)
            val result = snackbar.show(message, actionLabel = getString(Res.string.notes_filing_undo))
            if (result == SnackbarResult.ActionPerformed) undo()
        }
    }
}

/** The text to write in, or while adding items as it will read, with the items under it. */
@Composable
private fun DraftParts(
    draft: NewNoteDraft,
    problem: NewNoteProblem?,
    fields: NoteFields,
    mode: NoteMode,
    enabled: Boolean,
    listState: LazyListState,
    padding: PaddingValues,
) {
    val textPadding = Modifier.padding(horizontal = DesignLook.sidePadding, vertical = NhaSpacing.space2)
    LazyColumn(state = listState, contentPadding = padding, modifier = Modifier.fillMaxSize()) {
        if (problem != null) {
            item(key = "save-problem") {
                SaveProblem(
                    when (problem) {
                        NewNoteProblem.NotMade -> Res.string.notes_note_save_failed
                        NewNoteProblem.OptionsNotSet -> Res.string.notes_mobile_note_options_not_set
                    },
                )
            }
        }
        item(key = "text") {
            if (mode.writing) {
                NoteTextField(fields, enabled = enabled, modifier = textPadding)
            } else if (draft.text.isNotBlank()) {
                MarkdownView(markdown = draft.text, modifier = textPadding.fillMaxWidth().testTag("note-view"))
            }
        }
        if (!mode.writing) {
            draftChecklistSection(draft.checklist.items, onOpen = if (enabled) ({ mode.openItemId = it }) else null)
        }
    }
}

@Composable
private fun NewNoteDockRow(
    draft: NewNoteDraft,
    state: NewNoteState,
    offline: Boolean,
    fields: NoteFields,
    mode: NoteMode,
    listState: LazyListState,
) {
    val checklist = draft.checklist
    val onOptions = { mode.panels.show(NotePanel.Options) }
    when {
        state.problem == NewNoteProblem.OptionsNotSet -> {
            DockTryAgainRow(onClick = draft::done)
        }

        state.saving || offline -> {
            DockFieldRow(
                state = rememberTextFieldState(),
                placeholder =
                    stringResource(
                        if (state.saving) Res.string.notes_editor_saving else Res.string.notes_mobile_list_offline_field,
                    ),
                onOptions = onOptions.takeUnless { state.saving },
                enabled = false,
            )
        }

        mode.writing -> {
            DockToolRow(
                tools =
                    formatTools(
                        editor = fields.editor,
                        onLink = { mode.linking = true },
                        onChecklist = mode::addItems,
                    ),
                toolsLabel = stringResource(Res.string.notes_mobile_note_tools),
                main = DockAction(stringResource(Res.string.notes_mobile_note_done), Res.drawable.ic_check, onClick = draft::done),
                onOptions = onOptions,
            )
        }

        checklist.canAdd -> {
            AddItemRow(checklist, listState, onOptions, onWrite = mode::write)
        }

        else -> {
            DockButtonRow(
                text = stringResource(Res.string.notes_mobile_note_edit),
                icon = Res.drawable.ic_pencil,
                onClick = mode::write,
                onOptions = onOptions,
                main = false,
            )
        }
    }
}

@Composable
private fun AddItemRow(
    checklist: DraftChecklist,
    listState: LazyListState,
    onOptions: () -> Unit,
    onWrite: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    DockFieldRow(
        state = checklist.typed,
        placeholder = stringResource(Res.string.notes_checklist_new_item),
        sendLabel = stringResource(Res.string.notes_mobile_checklist_add_typed),
        onSend = { typed ->
            checklist.add(typed)
            // The text is the list's first row, so the last item's place is how many there are.
            scope.launch { listState.animateScrollToItem(checklist.items.size) }
        },
        onOptions = onOptions,
        secondary = DockAction(stringResource(Res.string.notes_mobile_note_edit), Res.drawable.ic_pencil, onClick = onWrite),
        maxLength = CHECKLIST_ITEM_TEXT_MAX_LENGTH,
        focusOnOpen = true,
    )
}
