package com.nothomealone.notes.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.testTag
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.compose.NavigationEventHandler
import androidx.navigationevent.compose.rememberNavigationEventState
import com.nothomealone.notes.NewNoteRoute
import com.nothomealone.notes.NoteRoute
import com.nothomealone.notes.ui.checklist.DraftChecklistSection
import com.nothomealone.notes.ui.editor.FormatToolbar
import com.nothomealone.notes.ui.editor.NoteEditor
import com.nothomealone.notes.ui.editor.rememberNoteEditorState
import com.nothomealone.resources.Res
import com.nothomealone.resources.notes_checklist_default_title
import com.nothomealone.resources.notes_list_offline
import com.nothomealone.resources.notes_new_note_create
import com.nothomealone.resources.notes_new_note_create_checklist
import com.nothomealone.resources.notes_note_note_title
import com.nothomealone.resources.notes_note_save_failed
import com.nothomealone.resources.notes_note_text
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.OfflineGuard
import com.nothomealone.states.rememberOfflineGuard
import com.nothomealone.ui.components.Alert
import com.nothomealone.ui.components.AlertVariant
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/**
 * A new note or checklist (design 8.3): [NewNoteContent] wired to [viewModel]'s draft. Once the draft has
 * content its first save makes the note, which then opens in the draft's place; Back, from the system or the
 * top bar, makes it first ([NewNoteDraft.mayLeave]), and an empty draft makes nothing. Save makes it at once,
 * without waiting for the pause.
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
) {
    val draft = viewModel.draft
    val scope = rememberCoroutineScope()
    val snackbar = rememberSnackbarHostState()
    val guard = rememberOfflineGuard(snackbar, stringResource(Res.string.notes_list_offline))
    LaunchedEffect(draft) { draft.opened.collect { navigator.replace(NoteRoute(it)) } }
    val leave: () -> Unit = { scope.launch { if (draft.mayLeave()) navigator.back() } }
    NavigationEventHandler(
        state = rememberNavigationEventState(NavigationEventInfo.None),
        isBackEnabled = true,
        onBackCompleted = leave,
    )
    NewNoteContent(draft = draft, guard = guard, snackbar = snackbar, onBack = leave)
}

/**
 * The draft as drawn: the top bar with back and Save (a spinner while the note is being made); the title, the text
 * with the format toolbar on the keyboard, and for a checklist its items. A note starts in its title, a
 * checklist in its first item; the fields are off while the note is made, and offline.
 */
@Composable
internal fun NewNoteContent(
    draft: NewNoteDraft,
    guard: OfflineGuard,
    snackbar: SnackbarHostState,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val state by draft.state.collectAsStateWithLifecycle()
    val offline by guard.isOffline.collectAsState()
    val checklist = draft.checklist
    val editor = rememberNoteEditorState("")
    val title = rememberTextFieldState(draft.initialTitle)
    val titleFocus = remember { FocusRequester() }
    var editorFocused by remember { mutableStateOf(false) }
    val enabled = !offline && !state.making
    val focusManager = LocalFocusManager.current
    // A checklist item's input would go on taking keys under the cover, typing what the note being made won't hold.
    LaunchedEffect(state.making) { if (state.making) focusManager.clearFocus() }

    LaunchedEffect(title, editor) {
        snapshotFlow { title.text.toString() }.drop(1).collect { draft.change(it, editor.markdown) }
    }
    if (checklist != null) {
        LaunchedEffect(checklist) { snapshotFlow { checklist.items }.drop(1).collect { draft.changed() } }
    } else {
        LaunchedEffect(Unit) { titleFocus.requestFocus() }
    }

    Column(modifier = modifier.fillMaxSize().background(NhaTheme.colors.background)) {
        TopBar(
            title = "",
            navigation = { TopBarBackButton(onClick = onBack) },
            actions = {
                Button(
                    text =
                        stringResource(
                            if (checklist != null) Res.string.notes_new_note_create_checklist else Res.string.notes_new_note_create,
                        ),
                    onClick = draft::save,
                    enabled = !offline && state.hasContent,
                    loading = state.making,
                    modifier = Modifier.padding(end = NhaSpacing.space2).testTag("new-note-save"),
                )
            },
            modifier = Modifier.fillMaxWidth(),
        )
        Box(
            modifier =
                Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .windowInsetsPadding(WindowInsets.ime.union(WindowInsets.navigationBars).only(WindowInsetsSides.Bottom)),
        ) {
            Column(modifier = Modifier.fillMaxSize()) {
                NoteColumn(modifier = Modifier.weight(1f)) {
                    Box(modifier = TextInset) {
                        Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2Point5)) {
                            TitleField(
                                state = title,
                                enabled = enabled,
                                modifier = Modifier.focusRequester(titleFocus),
                                // Left blank, a checklist is made as "Checklist" (the web's title hint).
                                placeholder =
                                    stringResource(
                                        if (checklist !=
                                            null
                                        ) {
                                            Res.string.notes_checklist_default_title
                                        } else {
                                            Res.string.notes_note_note_title
                                        },
                                    ),
                            )
                            NoteEditor(
                                state = editor,
                                onChange = { text -> draft.change(title.text.toString(), text) },
                                enabled = enabled,
                                placeholder = stringResource(Res.string.notes_note_text),
                                modifier = Modifier.fillMaxWidth().onFocusChanged { editorFocused = it.hasFocus },
                            )
                        }
                        if (offline) OfflineCover(guard = guard, modifier = Modifier.matchParentSize())
                    }
                    if (state.failed) {
                        Alert(text = stringResource(Res.string.notes_note_save_failed), variant = AlertVariant.Danger, modifier = TextInset)
                    }
                    if (checklist != null) {
                        Box {
                            DraftChecklistSection(draft = checklist, focusFirstItem = true)
                            if (!enabled) MakingCover(guard = guard, offline = offline, modifier = Modifier.matchParentSize())
                        }
                    }
                }
                if (editorFocused && enabled) FormatToolbar(state = editor, modifier = Modifier.fillMaxWidth())
            }
            SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
        }
    }
}

/** Over the draft checklist while it can't change: offline a tap says why, else it is taken and does nothing. */
@Composable
private fun MakingCover(
    guard: OfflineGuard,
    offline: Boolean,
    modifier: Modifier = Modifier,
) {
    if (offline) {
        OfflineCover(guard = guard, modifier = modifier)
    } else {
        Box(modifier = modifier.clickable(interactionSource = remember { MutableInteractionSource() }, indication = null) {})
    }
}
