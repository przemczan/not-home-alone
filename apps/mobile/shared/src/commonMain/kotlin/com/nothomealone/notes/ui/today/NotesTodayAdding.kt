package com.nothomealone.notes.ui.today

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import com.nothomealone.modules.TodayAdding
import com.nothomealone.modules.TodayTypedAdding
import com.nothomealone.notes.NewNoteRoute
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_notebook_pen
import com.nothomealone.resources.notes_today_note
import com.nothomealone.resources.notes_today_start
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.SnackbarHostState
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/** A note from Today: the new note screen, with a typed line already in its title. */
internal object NotesTodayAdding : TodayAdding {
    override val order: Int = 4
    override val label: StringResource = Res.string.notes_today_note
    override val icon: DrawableResource = Res.drawable.ic_notebook_pen

    @Composable
    override fun form(
        navigator: ShellNavigator,
        snackbar: SnackbarHostState,
        onClosed: () -> Unit,
    ): DockPanel? {
        LaunchedEffect(Unit) {
            navigator.push(NewNoteRoute())
            onClosed()
        }
        return null
    }

    @Composable
    override fun typed(navigator: ShellNavigator): TodayTypedAdding =
        TodayTypedAdding(
            label = stringResource(Res.string.notes_today_note),
            sendLabel = stringResource(Res.string.notes_today_start),
        ) { text ->
            navigator.push(NewNoteRoute(title = text.trim()))
            null
        }
}
