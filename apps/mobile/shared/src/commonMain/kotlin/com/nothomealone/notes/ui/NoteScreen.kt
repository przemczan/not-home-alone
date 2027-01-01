package com.nothomealone.notes.ui

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.compose.NavigationEventHandler
import androidx.navigationevent.compose.rememberNavigationEventState
import com.nothomealone.chat.ui.listTime
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.isNotFound
import com.nothomealone.madethrough.addedThroughText
import com.nothomealone.madethrough.changedThroughText
import com.nothomealone.madethrough.icon
import com.nothomealone.members.Member
import com.nothomealone.notes.NoteRoute
import com.nothomealone.notes.NoteVersionRoute
import com.nothomealone.notes.data.CHECKLIST_ITEM_TEXT_MAX_LENGTH
import com.nothomealone.notes.data.ChecklistItem
import com.nothomealone.notes.data.NOTE_TITLE_MAX_LENGTH
import com.nothomealone.notes.data.Note
import com.nothomealone.notes.ui.checklist.ChecklistNotices
import com.nothomealone.notes.ui.checklist.ChecklistRowActions
import com.nothomealone.notes.ui.checklist.SavedChecklist
import com.nothomealone.notes.ui.checklist.canAddTo
import com.nothomealone.notes.ui.checklist.checklistSection
import com.nothomealone.notes.ui.checklist.savedItemPanel
import com.nothomealone.notes.ui.editor.MarkdownView
import com.nothomealone.notes.ui.editor.formatTools
import com.nothomealone.notes.ui.editor.linkPanel
import com.nothomealone.notes.ui.editor.saveConflictPanel
import com.nothomealone.notifications.recentTime
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_check
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_notebook_pen
import com.nothomealone.resources.ic_pencil
import com.nothomealone.resources.ic_pin
import com.nothomealone.resources.ic_pin_off
import com.nothomealone.resources.notes_checklist_new_item
import com.nothomealone.resources.notes_editor_saving
import com.nothomealone.resources.notes_filing_pin
import com.nothomealone.resources.notes_filing_unpin
import com.nothomealone.resources.notes_list_offline
import com.nothomealone.resources.notes_mobile_checklist_add_typed
import com.nothomealone.resources.notes_mobile_note_done
import com.nothomealone.resources.notes_mobile_note_edit
import com.nothomealone.resources.notes_mobile_note_getting
import com.nothomealone.resources.notes_mobile_note_gone_text
import com.nothomealone.resources.notes_mobile_note_gone_title
import com.nothomealone.resources.notes_mobile_note_not_loaded
import com.nothomealone.resources.notes_mobile_note_offline_field
import com.nothomealone.resources.notes_mobile_note_private_status
import com.nothomealone.resources.notes_mobile_note_shared_status
import com.nothomealone.resources.notes_mobile_note_title
import com.nothomealone.resources.notes_mobile_note_tools
import com.nothomealone.resources.notes_note_back_to_notes
import com.nothomealone.resources.notes_note_note_title
import com.nothomealone.resources.notes_note_save_failed
import com.nothomealone.resources.notes_note_saved
import com.nothomealone.resources.notes_note_unknown_member
import com.nothomealone.resources.notes_note_unsaved
import com.nothomealone.resources.notes_untitled
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.itemactions.ItemActionRouter
import com.nothomealone.states.loadErrorReason
import com.nothomealone.states.rememberOfflineGuard
import com.nothomealone.today.greetingName
import com.nothomealone.ui.components.DesignLook
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockAction
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockFieldRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.DockToolRow
import com.nothomealone.ui.components.RefreshableLists
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenLoading
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.ScreenTitleField
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.components.loadedStatus
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.components.screenPanel
import com.nothomealone.ui.theme.NhaSpacing
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf
import kotlin.time.Clock
import kotlin.time.Instant

/**
 * One note, open: [NoteScreenContent] wired to [viewModel]. Leaving it, and opening one of its versions, save what waits first;
 * it goes back once the member archived or deleted the note here.
 */
@Composable
fun NoteScreen(
    noteId: String,
    navigator: ShellNavigator,
    viewModel: NoteViewModel = koinViewModel(key = "note-$noteId") { parametersOf(noteId) },
    itemActionRouter: ItemActionRouter = koinInject(),
    carriedNotices: CarriedNotices = koinInject(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val editingState by viewModel.editing.state.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    val guard = rememberOfflineGuard(snackbar, stringResource(Res.string.notes_list_offline))
    val scope = rememberCoroutineScope()
    val mode = rememberSaveable(saver = noteModeSaver) { NoteMode() }
    NotesNotices(viewModel.changes, snackbar, carriedNotices, accepts = {
        (it is NotesNotice.Restored && it.noteId == noteId) || (it is NotesNotice.KeptBoth && it.noteId == noteId)
    })
    ChecklistNotices(checklist = viewModel.checklist, snackbar = snackbar)
    LaunchedEffect(viewModel) { viewModel.closed.collect { navigator.back() } }
    NoteScreenContent(
        uiState = uiState,
        editingState = editingState,
        checklist = viewModel.checklist,
        options =
            NoteOptions(
                folders = uiState.folders,
                members = uiState.members,
                permissions = uiState.permissions,
                changes = viewModel.changes,
                guard = guard,
                noteLink = rememberNoteLink(),
                snackbar = snackbar,
                navigator = navigator,
                itemActionRouter = itemActionRouter,
                onOpenVersion = { note, versionId ->
                    scope.launch {
                        if (viewModel.editing.mayOpenVersion()) {
                            // Once restored, the note shows to be read, its checklist too.
                            mode.stopWriting()
                            navigator.push(NoteVersionRoute(note.id, versionId))
                        }
                    }
                },
                onDelete = viewModel::onDelete,
                onArchive = viewModel::onArchive,
            ),
        actions =
            NoteScreenActions(
                onBack = { scope.launch { if (viewModel.mayLeave()) navigator.back() } },
                onRefresh = viewModel::refresh,
                onChange = viewModel.editing::change,
                onDoneWriting = { scope.launch { viewModel.editing.saveNow() } },
                onKeepBoth = {
                    viewModel.editing.keepMine { made ->
                        carriedNotices.carry(NotesNotice.KeptBoth(made.id))
                        navigator.replace(NoteRoute(made.id))
                    }
                },
                onSaveMine = viewModel.editing::saveMine,
                onDiscardMine = viewModel.editing::discard,
            ),
        mode = mode,
    )
}

/** What the open note's controls do: the screen wires them to the view model; tests pass those they follow. */
internal class NoteScreenActions(
    /** Leaves the note once nothing waits to be saved. */
    val onBack: () -> Unit = {},
    val onRefresh: suspend () -> Unit = {},
    val onChange: (Note, title: String, text: String) -> Unit = { _, _, _ -> },
    /** The member stopped writing: what waits is saved now. */
    val onDoneWriting: () -> Unit = {},
    val onKeepBoth: () -> Unit = {},
    val onSaveMine: (Note) -> Unit = {},
    val onDiscardMine: () -> Unit = {},
)

/** What the member does on the open note: whether they write, add items, and which of its panels is open. */
@Stable
internal class NoteMode(
    writing: Boolean = false,
) {
    var writing: Boolean by mutableStateOf(writing)
        private set

    /** The checklist tool was tapped: the field for an item shows, though there may be none yet, and takes the focus. */
    var addingItems: Boolean by mutableStateOf(false)
        private set

    var linking: Boolean by mutableStateOf(false)
    var openItemId: String? by mutableStateOf(null)
    val panels: NotePanels = NotePanels()

    fun write() {
        writing = true
        addingItems = false
    }

    fun stopWriting() {
        writing = false
        linking = false
    }

    fun addItems() {
        stopWriting()
        addingItems = true
    }
}

internal val noteModeSaver: Saver<NoteMode, Boolean> = Saver(save = { it.writing }, restore = { NoteMode(it) })

/**
 * The note as drawn from [uiState] and [editingState]. It opens to be read: its text, then its checklist, whose items are
 * ticked and added without editing. "Edit the note" starts writing in place, with the title in the header and the format
 * tools in the dock. A note that went, or that the member may not see, says so in its place.
 */
@Composable
internal fun NoteScreenContent(
    uiState: NoteUiState,
    editingState: NoteEditingState,
    checklist: SavedChecklist,
    options: NoteOptions,
    actions: NoteScreenActions,
    mode: NoteMode,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
    clock: Clock = Clock.System,
) {
    val note = (uiState.note as? LoadState.Content)?.data
    if (uiState.gone != null || uiState.note.isNotFound()) {
        GoneNote(options, onBack = actions.onBack)
    } else if (note == null) {
        NoteNotLoaded(uiState, options, actions, timeZone)
    } else {
        OpenNote(note, uiState, editingState, checklist, options, actions, mode, timeZone, clock)
    }
}

@Composable
private fun OpenNote(
    note: Note,
    uiState: NoteUiState,
    editingState: NoteEditingState,
    checklist: SavedChecklist,
    options: NoteOptions,
    actions: NoteScreenActions,
    mode: NoteMode,
    timeZone: TimeZone,
    clock: Clock,
) {
    val now = remember(note.updatedAt) { clock.now() }
    val offline by options.guard.isOffline.collectAsState()
    val itemsFlow = remember(checklist) { checklist.items }
    val items by itemsFlow.collectAsState(LoadState.Loading)
    val fields = rememberNoteFields(note, editingState.draft) { title, text -> actions.onChange(note, title, text) }
    val listState = rememberLazyListState()
    val mayChange = options.permissions.canEdit && !note.archived
    val writing = mode.writing && mayChange && !offline
    val stopWriting = {
        mode.stopWriting()
        actions.onDoneWriting()
    }
    val back = if (writing) stopWriting else actions.onBack
    NavigationEventHandler(
        state = rememberNavigationEventState(NavigationEventInfo.None),
        isBackEnabled = writing || editingState.hasChanges,
        onBackCompleted = back,
    )
    LaunchedEffect(writing) { if (writing) listState.scrollToItem(0) }
    ConflictProblem(editingState, options)

    val shownTitle = editingState.draft?.title ?: note.title
    val updatedBy = uiState.members.firstOrNull { it.id == note.updatedBy }
    val updatedByName = updatedBy?.let { greetingName(it.displayName) } ?: stringResource(Res.string.notes_note_unknown_member)
    val updatedAt = listTime(note.updatedAt, now, timeZone)
    ScreenLayout(
        title = shownTitle.ifBlank { stringResource(Res.string.notes_untitled) },
        status =
            editingStatus(editingState, writing)
                ?: loadedStatus(uiState.note, offline, timeZone, Res.string.notes_mobile_note_getting) {
                    madeThroughStatus(note, uiState.members, now, timeZone)
                        ?: ScreenStatus(
                            if (note.shared) {
                                stringResource(Res.string.notes_mobile_note_shared_status, updatedByName, updatedAt)
                            } else {
                                stringResource(Res.string.notes_mobile_note_private_status, updatedAt)
                            },
                        )
                },
        onBack = back,
        titleField =
            if (writing) {
                {
                    ScreenTitleField(
                        state = fields.title,
                        placeholder = stringResource(Res.string.notes_note_note_title),
                        maxLength = NOTE_TITLE_MAX_LENGTH,
                        modifier = Modifier.testTag("note-title"),
                    )
                }
            } else {
                null
            },
        dock = { dock ->
            val optionsOpen = notePanel(mode.panels, note, options, timeZone, clock)
            val conflict = editingState.draft?.takeIf { editingState.conflict }
            val panel =
                screenPanel {
                    if (conflict != null) {
                        saveConflictPanel(
                            theirs = note,
                            mine = conflict,
                            savedByName = updatedByName,
                            savedAt = updatedAt,
                            busy = editingState.keeping || editingState.saving,
                            onKeepBoth = actions.onKeepBoth,
                            onSaveMine = { actions.onSaveMine(note) },
                            onDiscardMine = actions.onDiscardMine,
                        )
                    } else {
                        partPanel(mode, writing, fields, checklist, items, options) ?: optionsOpen
                    }
                }
            Dock(state = dock, snackbar = options.snackbar, panel = panel) {
                NoteDockRow(note, mode, writing, offline, fields, checklist, items, options, listState, onStopWriting = stopWriting)
            }
        },
    ) { padding ->
        RefreshableLists(onRefresh = actions.onRefresh) {
            NoteParts(
                shownText = editingState.draft?.text ?: note.text,
                editingState = editingState,
                fields = fields,
                writing = writing,
                items = items,
                members = uiState.members,
                viewerId = options.permissions.memberId,
                rowActions =
                    ChecklistRowActions(
                        onRetry = checklist::retry,
                        onTick =
                            if (mayChange) {
                                { item, ticked -> options.guard.guard { checklist.setTicked(item, ticked) } }
                            } else {
                                null
                            },
                        onOpen = if (mayChange) ({ mode.openItemId = it }) else null,
                    ),
                listState = listState,
                padding = padding,
            )
        }
    }
}

/** "Keep both" failed: the conflict's panel stays, so a snackbar over it says so. */
@Composable
private fun ConflictProblem(
    state: NoteEditingState,
    options: NoteOptions,
) {
    val failed = state.conflict && state.saveFailed
    LaunchedEffect(failed) { if (failed) options.snackbar.show(getString(Res.string.notes_note_save_failed)) }
}

/** The status line while the member's changes matter more than who saved last; null once they don't. */
@Composable
private fun editingStatus(
    state: NoteEditingState,
    writing: Boolean,
): ScreenStatus? {
    val text =
        when {
            state.hasChanges && (state.saveFailed || state.needsContent || state.conflict) -> Res.string.notes_note_unsaved
            state.hasChanges || state.saving -> Res.string.notes_editor_saving
            writing -> Res.string.notes_note_saved
            else -> return null
        }
    return ScreenStatus(stringResource(text))
}

/**
 * The connection the note was last changed through, else the one it was added through while nobody saved it since; null
 * for any other. A change has no time: ticking an item counts as one, and leaves [Note.updatedAt] as it was.
 */
@Composable
private fun madeThroughStatus(
    note: Note,
    members: List<Member>,
    now: Instant,
    timeZone: TimeZone,
): ScreenStatus? {
    val (added, changed) = note.madeThrough
    val addedAt = note.createdAt?.takeIf { it == note.updatedAt }
    return when {
        changed != null -> changedThroughText(changed, members)?.let { ScreenStatus(it, icon = changed.icon) }
        added == null || addedAt == null -> null
        else -> addedThroughText(added, members)?.let { ScreenStatus("$it, ${recentTime(addedAt, now, timeZone)}", icon = added.icon) }
    }
}

/** The panel over a part of the note, its link or an item; null while neither is open. */
@Composable
private fun partPanel(
    mode: NoteMode,
    writing: Boolean,
    fields: NoteFields,
    checklist: SavedChecklist,
    items: LoadState<List<ChecklistItem>>,
    options: NoteOptions,
): DockPanel? {
    val openItemId = mode.openItemId
    return when {
        writing && mode.linking -> {
            linkPanel(fields.editor, onClose = { mode.linking = false })
        }

        openItemId != null -> {
            val loaded = (items as? LoadState.Content)?.data.orEmpty()
            savedItemPanel(checklist, loaded, openItemId, options.guard, onClose = { mode.openItemId = null })
        }

        else -> {
            null
        }
    }
}

/** The text, to read or to write in, and under it while reading the checklist. */
@Composable
private fun NoteParts(
    shownText: String,
    editingState: NoteEditingState,
    fields: NoteFields,
    writing: Boolean,
    items: LoadState<List<ChecklistItem>>,
    members: List<Member>,
    viewerId: String?,
    rowActions: ChecklistRowActions,
    listState: LazyListState,
    padding: PaddingValues,
) {
    val textPadding = Modifier.padding(horizontal = DesignLook.sidePadding, vertical = NhaSpacing.space2)
    LazyColumn(state = listState, contentPadding = padding, modifier = Modifier.fillMaxSize()) {
        item(key = "text") {
            if (writing) {
                NoteTextField(fields, modifier = textPadding)
            } else if (shownText.isNotBlank()) {
                MarkdownView(markdown = shownText, modifier = textPadding.fillMaxWidth().testTag("note-view"))
            }
        }
        item(key = "save-problem") { SaveProblem(editingState) }
        if (!writing) {
            checklistSection(
                state = items,
                // A tick made here names nobody until the server answers: it is the member's own.
                member = { item -> item.tickedBy?.let { id -> members.firstOrNull { it.id == id.ifEmpty { viewerId } } } },
                actions = rowActions,
            )
        }
    }
}

@Composable
private fun NoteDockRow(
    note: Note,
    mode: NoteMode,
    writing: Boolean,
    offline: Boolean,
    fields: NoteFields,
    checklist: SavedChecklist,
    items: LoadState<List<ChecklistItem>>,
    options: NoteOptions,
    listState: LazyListState,
    onStopWriting: () -> Unit,
) {
    val onOptions = { mode.panels.openOptions(note) }
    val count = (items as? LoadState.Content)?.data?.size ?: 0
    val newItem = remember { TextFieldState() }
    val scope = rememberCoroutineScope()
    val edit = stringResource(Res.string.notes_mobile_note_edit)
    when {
        note.archived -> {
            BringBackRow(
                onClick = { options.guard.guard { options.changes.setArchived(note, archived = false) } },
                onOptions = onOptions,
            )
        }

        !options.permissions.canEdit -> {
            DockButtonRow(
                text = stringResource(if (note.pinned) Res.string.notes_filing_unpin else Res.string.notes_filing_pin),
                icon = if (note.pinned) Res.drawable.ic_pin_off else Res.drawable.ic_pin,
                onClick = { options.guard.guard { options.changes.setPinned(note, !note.pinned) } },
                onOptions = onOptions,
                main = false,
            )
        }

        offline -> {
            DockFieldRow(
                state = newItem,
                placeholder = stringResource(Res.string.notes_mobile_note_offline_field),
                onOptions = onOptions,
                enabled = false,
            )
        }

        writing -> {
            DockToolRow(
                tools =
                    formatTools(
                        editor = fields.editor,
                        onLink = { mode.linking = true },
                        onChecklist =
                            if (items is LoadState.Content && canAddTo(count)) {
                                {
                                    onStopWriting()
                                    mode.addItems()
                                }
                            } else {
                                null
                            },
                    ),
                toolsLabel = stringResource(Res.string.notes_mobile_note_tools),
                main = DockAction(stringResource(Res.string.notes_mobile_note_done), Res.drawable.ic_check, onClick = onStopWriting),
                onOptions = onOptions,
            )
        }

        (count > 0 || mode.addingItems) && canAddTo(count) -> {
            DockFieldRow(
                state = newItem,
                placeholder = stringResource(Res.string.notes_checklist_new_item),
                sendLabel = stringResource(Res.string.notes_mobile_checklist_add_typed),
                onSend = { typed ->
                    checklist.add(
                        typed = typed,
                        indent = 0,
                        afterItemId = null,
                        onAdded = { scope.launch { listState.scrollToEnd() } },
                        onFailed = { newItem.restore(typed) },
                    )
                },
                onOptions = onOptions,
                secondary = DockAction(edit, Res.drawable.ic_pencil, onClick = mode::write),
                maxLength = CHECKLIST_ITEM_TEXT_MAX_LENGTH,
                focusOnOpen = mode.addingItems,
            )
        }

        else -> {
            DockButtonRow(
                text = edit,
                icon = Res.drawable.ic_pencil,
                onClick = mode::write,
                onOptions = onOptions,
                // Greyed until the checklist loads, as with items the row is the field for a new one.
                enabled = items != LoadState.Loading,
                modifier = Modifier.testTag("note-edit"),
                main = false,
            )
        }
    }
}

/** Puts [sent] back in the field for an item once its add failed, unless something was typed there since. */
private fun TextFieldState.restore(sent: String) {
    if (text.isEmpty()) setTextAndPlaceCursorAtEnd(sent)
}

/** To the item just added, which is the last. */
private suspend fun LazyListState.scrollToEnd() {
    val last = layoutInfo.totalItemsCount - 1
    if (last >= 0) animateScrollToItem(last)
}

/** The note loads, or couldn't be. */
@Composable
private fun NoteNotLoaded(
    uiState: NoteUiState,
    options: NoteOptions,
    actions: NoteScreenActions,
    timeZone: TimeZone,
) {
    val offline by options.guard.isOffline.collectAsState()
    val failure = (uiState.note as? LoadState.Error)?.cause
    ScreenLayout(
        title = stringResource(Res.string.notes_mobile_note_title),
        status = loadedStatus(uiState.note, offline, timeZone, Res.string.notes_mobile_note_getting) { ScreenStatus("") },
        onBack = actions.onBack,
        dock = { dock ->
            Dock(state = dock, snackbar = options.snackbar) {
                if (failure != null) {
                    TryAgainRow(actions.onRefresh)
                } else {
                    DockButtonRow(
                        text = stringResource(Res.string.notes_mobile_note_edit),
                        icon = Res.drawable.ic_pencil,
                        onClick = {},
                        enabled = false,
                        main = false,
                    )
                }
            }
        },
    ) { padding ->
        if (failure != null) {
            ScreenMessage(
                icon = Res.drawable.ic_notebook_pen,
                title = stringResource(Res.string.notes_mobile_note_not_loaded),
                text = stringResource(loadErrorReason(failure)),
                padding = padding,
            )
        } else {
            ScreenLoading(padding)
        }
    }
}

/** The note was deleted or made private while open, or isn't the member's to see. */
@Composable
private fun GoneNote(
    options: NoteOptions,
    onBack: () -> Unit,
) {
    ScreenLayout(
        title = stringResource(Res.string.notes_mobile_note_title),
        onBack = onBack,
        dock = { dock ->
            Dock(state = dock, snackbar = options.snackbar) {
                DockButtonRow(
                    text = stringResource(Res.string.notes_note_back_to_notes),
                    icon = Res.drawable.ic_notebook_pen,
                    onClick = onBack,
                    modifier = Modifier.testTag("note-gone"),
                    main = false,
                )
            }
        },
    ) { padding ->
        ScreenMessage(
            icon = Res.drawable.ic_lock,
            title = stringResource(Res.string.notes_mobile_note_gone_title),
            text = stringResource(Res.string.notes_mobile_note_gone_text),
            padding = padding,
        )
    }
}
