package com.nothomealone.notes

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import com.nothomealone.auth.MemberRole
import com.nothomealone.auth.SignedInMember
import com.nothomealone.notes.ui.NoteChanges
import com.nothomealone.notes.ui.NotesNotices
import com.nothomealone.shell.LocalShellChrome
import com.nothomealone.shell.ShellChrome
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.itemactions.FakeSendToChat
import com.nothomealone.shell.itemactions.ItemActionRouter
import com.nothomealone.shell.itemactions.NoNavigation
import com.nothomealone.shell.itemactions.fakeItemActionRouter
import com.nothomealone.states.OfflineGuard
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.ThemeMode
import kotlinx.coroutines.flow.MutableStateFlow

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
}

/** What the shell gives a tab root's top bar: Anna, a Parent. */
internal val notesChrome =
    ShellChrome(
        member = SignedInMember("m1", "Anna Nowak", isAdmin = true, role = MemberRole.Parent, colour = "teal"),
        avatarPhotoUrl = null,
        unreadNotifications = 3,
        onOpenNotifications = {},
        onOpenAccount = {},
    )

/**
 * Draws [content] in the theme of [mode] and the shell's chrome, with [NoteChanges] on [repository], an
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
        CompositionLocalProvider(LocalShellChrome provides notesChrome) {
            NotesNotices(changes = host.changes, snackbar = host.snackbar)
            content(host)
        }
    }
}
