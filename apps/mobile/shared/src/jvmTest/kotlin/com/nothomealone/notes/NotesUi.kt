package com.nothomealone.notes

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SignedInMember
import com.nothomealone.notes.ui.CarriedNotices
import com.nothomealone.notes.ui.NoteChanges
import com.nothomealone.notes.ui.NoteOptions
import com.nothomealone.notes.ui.NotesClockTime
import com.nothomealone.notes.ui.NotesListUiState
import com.nothomealone.notes.ui.NotesNotices
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_calendar
import com.nothomealone.resources.ic_house
import com.nothomealone.resources.ic_layout_grid
import com.nothomealone.resources.ic_message_circle
import com.nothomealone.resources.ic_shopping_cart
import com.nothomealone.shell.LocalMainTabs
import com.nothomealone.shell.LocalShellChrome
import com.nothomealone.shell.MainTabs
import com.nothomealone.shell.ShellChrome
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.itemactions.FakeSendToChat
import com.nothomealone.shell.itemactions.ItemActionRouter
import com.nothomealone.shell.itemactions.NoNavigation
import com.nothomealone.shell.itemactions.fakeItemActionRouter
import com.nothomealone.states.OfflineGuard
import com.nothomealone.ui.components.DockTab
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.datetime.TimeZone

/**
 * What the notes' screens are drawn with in the tests, without Koin: their changes go to the fake repository, and
 * the shell offers chat's [FakeSendToChat] on a shared note.
 */
internal class NotesHostState(
    val changes: NoteChanges,
    val guard: OfflineGuard,
    val snackbar: SnackbarHostState,
    val sendToChat: FakeSendToChat,
    val itemActionRouter: ItemActionRouter,
) {
    val navigator: ShellNavigator = NoNavigation
    val carriedNotices = CarriedNotices()

    /** What a note held in the list of [uiState] needs for its options, as the list's screens give it. */
    fun optionsOf(uiState: NotesListUiState) =
        NoteOptions(
            folders = uiState.loadedFolders,
            permissions = uiState.permissions,
            changes = changes,
            guard = guard,
            noteLink = { "" },
            snackbar = snackbar,
            navigator = navigator,
            itemActionRouter = itemActionRouter,
            onOpenVersion = { _, _ -> },
            onDelete = { changes.delete(it) },
        )
}

/** [NotesStates.NOW], in UTC. */
internal val notesTime = NotesClockTime(NotesStates.NOW, TimeZone.UTC)

/** The shell's tabs under the dock of the notes, More being the one that leads to them. */
private val notesTabs =
    MainTabs(
        tabs =
            listOf(
                DockTab("Today", Res.drawable.ic_house, selected = false) {},
                DockTab("Shopping", Res.drawable.ic_shopping_cart, selected = false) {},
                DockTab("Calendar", Res.drawable.ic_calendar, selected = false) {},
                DockTab("Chat", Res.drawable.ic_message_circle, selected = false) {},
                DockTab("More", Res.drawable.ic_layout_grid, selected = true) {},
            ),
        more = null,
    )

/** What the shell gives a tab root's top bar: Anna, a Parent. */
internal val notesChrome =
    ShellChrome(
        member = SignedInMember("m1", "Anna Nowak", isAdmin = true, role = MemberRole.Parent, colour = "teal"),
    )

/**
 * Draws [content] in the theme of [mode] and the shell's chrome and tabs, with [NoteChanges] on [repository], an
 * [OfflineGuard] that is [offline] or not, chat on unless [chatOn] is false, and the notices shown on the host's
 * snackbar as the screens do.
 */
@Composable
internal fun NotesHost(
    repository: FakeNotesRepository,
    mode: ThemeMode = ThemeMode.Light,
    offline: Boolean = false,
    chatOn: Boolean = true,
    content: @Composable (NotesHostState) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val snackbar = rememberSnackbarHostState()
    val host =
        remember(repository) {
            val sendToChat = FakeSendToChat()
            NotesHostState(
                changes = NoteChanges(repository, scope),
                guard = OfflineGuard(MutableStateFlow(offline), scope) { },
                snackbar = snackbar,
                sendToChat = sendToChat,
                itemActionRouter = fakeItemActionRouter(sendToChat, chatOn = chatOn),
            )
        }
    NhaTheme(mode) {
        CompositionLocalProvider(LocalShellChrome provides notesChrome, LocalMainTabs provides notesTabs) {
            NotesNotices(host.changes, host.snackbar, carried = host.carriedNotices, accepts = { true })
            content(host)
        }
    }
}
