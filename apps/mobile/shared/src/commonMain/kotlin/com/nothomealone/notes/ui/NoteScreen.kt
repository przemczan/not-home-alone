package com.nothomealone.notes.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.compose.NavigationEventHandler
import androidx.navigationevent.compose.rememberNavigationEventState
import com.composeunstyled.Text
import com.nothomealone.data.cache.LoadState
import com.nothomealone.data.cache.isNotFound
import com.nothomealone.notes.NoteHistoryRoute
import com.nothomealone.notes.NoteRoute
import com.nothomealone.notes.data.Note
import com.nothomealone.notes.data.NoteDetails
import com.nothomealone.notes.data.plainPreview
import com.nothomealone.notes.ui.checklist.ChecklistNotices
import com.nothomealone.notes.ui.editor.ConflictBusy
import com.nothomealone.notes.ui.editor.SaveConflictSheet
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_arrow_left
import com.nothomealone.resources.ic_ellipsis_vertical
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.ic_notebook_pen
import com.nothomealone.resources.ic_users
import com.nothomealone.resources.mobile_components_menu_more
import com.nothomealone.resources.notes_list_offline
import com.nothomealone.resources.notes_list_private
import com.nothomealone.resources.notes_list_shared
import com.nothomealone.resources.notes_list_title
import com.nothomealone.resources.notes_note_back_to_notes
import com.nothomealone.resources.notes_note_deleted
import com.nothomealone.resources.notes_note_load_failed
import com.nothomealone.resources.notes_note_no_longer_shared
import com.nothomealone.resources.notes_note_unknown_member
import com.nothomealone.resources.notes_untitled
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.itemactions.ItemActionRouter
import com.nothomealone.states.NotAvailableScreen
import com.nothomealone.states.OfflineGuard
import com.nothomealone.states.ScreenState
import com.nothomealone.states.rememberOfflineGuard
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.EmptyState
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/**
 * One note, open (design 8.3 and 8.4): [NoteScreenContent] wired to [viewModel], its body the note edited in
 * place ([NoteBody]) and its status "Saving…" then "Saved". Back, from the system or the top bar, saves what
 * waits first ([NoteViewModel.mayLeave]), and so does History before it opens; a save refused as saved since
 * opens [SaveConflictSheet] (8.6). It goes back once the member deleted the note here.
 */
@Composable
fun NoteScreen(
    noteId: String,
    navigator: ShellNavigator,
    viewModel: NoteViewModel = koinViewModel(key = "note-$noteId") { parametersOf(noteId) },
    itemActionRouter: ItemActionRouter = koinInject(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val editingState by viewModel.editing.state.collectAsStateWithLifecycle()
    val items by viewModel.checklist.items.collectAsStateWithLifecycle(LoadState.Loading)
    val snackbar = rememberSnackbarHostState()
    val guard = rememberOfflineGuard(snackbar, stringResource(Res.string.notes_list_offline))
    val scope = rememberCoroutineScope()
    NotesNotices(changes = viewModel.changes, snackbar = snackbar)
    ChecklistNotices(checklist = viewModel.checklist, snackbar = snackbar)
    LaunchedEffect(viewModel) { viewModel.deleted.collect { navigator.back() } }
    val leave: () -> Unit = { scope.launch { if (viewModel.mayLeave()) navigator.back() } }
    NavigationEventHandler(
        state = rememberNavigationEventState(NavigationEventInfo.None),
        isBackEnabled = editingState.hasChanges,
        onBackCompleted = leave,
    )
    val unknownMember = stringResource(Res.string.notes_note_unknown_member)
    val memberName = { id: String -> uiState.members.firstOrNull { it.id == id }?.displayName ?: unknownMember }
    val canEdit = uiState.permissions.canEdit
    val noChecklist = (items as? LoadState.Content)?.data?.isEmpty() == true
    NoteScreenContent(
        uiState = uiState,
        changes = viewModel.changes,
        guard = guard,
        snackbar = snackbar,
        navigator = navigator,
        itemActionRouter = itemActionRouter,
        noteLink = rememberNoteLink(),
        onBack = leave,
        onRefresh = viewModel::refresh,
        onDelete = viewModel::onDelete,
        onHistory = { details ->
            scope.launch { if (viewModel.editing.mayOpenHistory()) navigator.push(NoteHistoryRoute(details.id)) }
        },
        onAddChecklist = if (canEdit && noChecklist) viewModel.checklist::startAdding else null,
        status = { NoteSaveStatus(editingState) },
        body = { note ->
            NoteBody(
                note = note,
                editingState = editingState,
                canEdit = canEdit,
                checklist = viewModel.checklist,
                guard = guard,
                memberName = memberName,
                onChange = { title, text -> viewModel.editing.change(note, title, text) },
                onDismissBanner = viewModel.editing::dismissBanner,
            )
        },
    )
    val note = (uiState.note as? LoadState.Content)?.data
    if (note != null) {
        SaveConflictSheet(
            visible = editingState.conflict,
            note = note,
            savedByName = memberName(note.updatedBy),
            busy =
                when {
                    editingState.keeping -> ConflictBusy.KeepMine
                    editingState.saving -> ConflictBusy.SaveMine
                    else -> null
                },
            onSaveMine = { viewModel.editing.saveMine(note) },
            onKeepMine = { viewModel.editing.keepMine { made -> navigator.replace(NoteRoute(made.id)) } },
            onDiscardMine = viewModel.editing::discard,
        )
    }
}

/**
 * The note as drawn from [uiState]: the top bar with back, [status], whether it is shared or private, and
 * More, which opens its actions (8.7) as a card's long-press does; under it [body]. A note that went while
 * open says why, with All notes back; one the member may not open (not found), also one loaded before and
 * deleted or made private since, is [NotAvailableScreen]. Other modules' actions on the note come through
 * [itemActionRouter] and use [navigator].
 */
@Composable
internal fun NoteScreenContent(
    uiState: NoteUiState,
    changes: NoteChanges,
    guard: OfflineGuard,
    snackbar: SnackbarHostState,
    navigator: ShellNavigator,
    itemActionRouter: ItemActionRouter,
    noteLink: (NoteDetails) -> String,
    onBack: () -> Unit,
    onRefresh: suspend () -> Unit,
    onDelete: (Note) -> Unit,
    modifier: Modifier = Modifier,
    onHistory: ((NoteDetails) -> Unit)? = null,
    onAddChecklist: (() -> Unit)? = null,
    status: @Composable RowScope.() -> Unit = {},
    body: @Composable (Note) -> Unit = { NotePlainView(it) },
) {
    val state = uiState.note
    val gone = uiState.gone
    if (gone == null && state.isNotFound()) {
        NotAvailableScreen(title = stringResource(Res.string.notes_list_title), onBack = onBack, modifier = modifier)
        return
    }
    val noteActions = rememberNoteActionsState()
    val note = (state as? LoadState.Content)?.data?.takeIf { gone == null }
    Box(modifier = modifier.fillMaxSize()) {
        Column(modifier = Modifier.fillMaxSize().background(NhaTheme.colors.background)) {
            TopBar(
                title = "",
                navigation = { TopBarBackButton(onClick = onBack) },
                actions = {
                    if (note != null) {
                        status()
                        val visibility = if (note.shared) Res.string.notes_list_shared else Res.string.notes_list_private
                        IconButton(
                            icon = if (note.shared) Res.drawable.ic_users else Res.drawable.ic_lock,
                            contentDescription = stringResource(visibility),
                            onClick = { noteActions.open(note) },
                            modifier = Modifier.testTag("note-visibility"),
                        )
                        IconButton(
                            icon = Res.drawable.ic_ellipsis_vertical,
                            contentDescription = stringResource(Res.string.mobile_components_menu_more),
                            onClick = { noteActions.open(note) },
                            modifier = Modifier.testTag("note-more"),
                        )
                    }
                },
                modifier = Modifier.fillMaxWidth(),
            )
            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                if (gone != null) {
                    NoteGoneMessage(gone = gone, onBack = onBack)
                } else {
                    ScreenState(
                        state = state,
                        errorTitle = stringResource(Res.string.notes_note_load_failed),
                        onRetry = onRefresh,
                        skeleton = { NoteSkeleton() },
                    ) { loaded -> body(loaded) }
                }
                SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
            }
        }
        NoteActionsSheet(
            state = noteActions,
            folders = uiState.folders,
            permissions = uiState.permissions,
            changes = changes,
            guard = guard,
            noteLink = noteLink,
            snackbar = snackbar,
            navigator = navigator,
            itemActionRouter = itemActionRouter,
            onDelete = { (it as? Note)?.let(onDelete) },
            onHistory = onHistory,
            onAddChecklist = onAddChecklist,
        )
    }
}

/** The note as plain text, its title as the headline: [NoteScreenContent]'s body when none is given. */
@Composable
internal fun NotePlainView(
    note: Note,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier =
            modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space3),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2Point5),
    ) {
        Text(
            text = note.title.ifBlank { stringResource(Res.string.notes_untitled) },
            style = NhaTheme.typography.pageTitle,
            color = NhaTheme.colors.foreground,
            modifier = Modifier.semantics { heading() },
        )
        Text(text = plainPreview(note.text), style = NhaTheme.typography.body, color = NhaTheme.colors.foreground)
    }
}

/** The note went while open, as the web's open-note.tsx says: no longer shared, or deleted. */
@Composable
private fun NoteGoneMessage(
    gone: NoteGone,
    onBack: () -> Unit,
) {
    Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
        EmptyState(
            icon = if (gone == NoteGone.Deleted) Res.drawable.ic_notebook_pen else Res.drawable.ic_lock,
            title =
                stringResource(
                    if (gone == NoteGone.Deleted) Res.string.notes_note_deleted else Res.string.notes_note_no_longer_shared,
                ),
            text = "",
            modifier = Modifier.fillMaxWidth().testTag("note-gone"),
            action = {
                Button(
                    text = stringResource(Res.string.notes_note_back_to_notes),
                    onClick = onBack,
                    variant = ButtonVariant.Secondary,
                    leadingIcon = Res.drawable.ic_arrow_left,
                )
            },
        )
    }
}

/** A headline and lines of text, while the note first loads (design 11.1). */
@Composable
private fun NoteSkeleton() {
    SkeletonGroup {
        Column(
            modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space3),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        ) {
            Skeleton(modifier = Modifier.fillMaxWidth(HEADLINE_WIDTH).height(NhaSpacing.space6))
            repeat(SKELETON_LINES) { Skeleton(modifier = Modifier.fillMaxWidth().height(NhaSpacing.space3)) }
            Skeleton(modifier = Modifier.fillMaxWidth(LAST_LINE_WIDTH).height(NhaSpacing.space3))
        }
    }
}

private const val SKELETON_LINES = 3
private const val HEADLINE_WIDTH = 0.6f
private const val LAST_LINE_WIDTH = 0.4f
