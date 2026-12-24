package com.nothomealone.today

import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.clearText
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import com.nothomealone.modules.ModuleEntry
import com.nothomealone.modules.TodayAdding
import com.nothomealone.modules.TodayTypedAdding
import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_today_add_failed
import com.nothomealone.resources.mobile_today_add_offline
import com.nothomealone.resources.mobile_today_add_title
import com.nothomealone.resources.mobile_today_add_typed
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.OptionTile
import com.nothomealone.ui.components.OptionTiles
import com.nothomealone.ui.components.PanelText
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.closeThen
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import kotlin.coroutines.cancellation.CancellationException

/** A module the member may add to from Today, and what a typed line becomes there now, if anything. */
internal class AddingChoice(
    val moduleKey: String,
    val adding: TodayAdding,
    val typed: TodayTypedAdding?,
)

/** What the modules of [entries] offer to add, in their order. */
@Composable
internal fun addingChoicesOf(
    entries: List<ModuleEntry>,
    navigator: ShellNavigator,
): List<AddingChoice> =
    entries
        .mapNotNull { entry -> entry.todayAdding?.let { entry.key to it } }
        .sortedBy { (_, adding) -> adding.order }
        .map { (moduleKey, adding) -> key(moduleKey) { AddingChoice(moduleKey, adding, adding.typed(navigator)) } }

/** What adding a typed line does: the snackbar's words, or the failure's, with the text back in the field. */
@Stable
internal class TypedText(
    val input: TextFieldState,
    private val scope: CoroutineScope,
    private val snackbar: SnackbarHostState,
) {
    /** The line whose panel the member closed: it stays closed until they type on or come back to the field. */
    var closedFor: String? by mutableStateOf(null)

    val text: String get() = input.text.toString().trim()

    fun add(
        text: String,
        typed: TodayTypedAdding,
    ) {
        input.clearText()
        closedFor = null
        // The line is added even when the member leaves Today, and so its scope, right after sending it.
        scope.launch(start = CoroutineStart.UNDISPATCHED) {
            val said =
                try {
                    withContext(NonCancellable) { typed.add(text) }
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (_: Exception) {
                    if (input.text.isEmpty()) input.setTextAndPlaceCursorAtEnd(text)
                    getString(Res.string.mobile_today_add_failed, text)
                }
            if (said != null) snackbar.show(said)
        }
    }
}

@Composable
internal fun rememberTypedText(
    field: TextFieldState,
    snackbar: SnackbarHostState,
): TypedText {
    val scope = rememberCoroutineScope()
    return remember(field, snackbar) { TypedText(field, scope, snackbar) }
}

/** Behind the plus: a tile for each of [choices]; offline, only those that can wait to be sent. */
@Composable
internal fun addPanel(
    choices: List<AddingChoice>,
    offline: Boolean,
    onOpen: (moduleKey: String) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(Res.string.mobile_today_add_title)
    return DockPanel(key = "today-add", title = title, onClose = onClose) {
        PanelTitle(title)
        OptionTiles(
            choices.map { choice ->
                OptionTile(
                    label = stringResource(choice.adding.label),
                    icon = choice.adding.icon,
                    onClick = closeThen { onOpen(choice.moduleKey) },
                )
            },
        )
        if (offline) PanelText(stringResource(Res.string.mobile_today_add_offline))
    }
}

/** Over the field while the member types: what the line can become. */
@Composable
internal fun typedPanel(
    typed: TypedText,
    choices: List<AddingChoice>,
): DockPanel {
    val text = typed.text
    val title = stringResource(Res.string.mobile_today_add_typed, text)
    return DockPanel(
        key = "today-typed",
        title = title,
        onClose = { typed.closedFor = text },
        keepsTyping = true,
    ) {
        PanelTitle(title)
        choices.forEach { choice ->
            val become = choice.typed ?: return@forEach
            OptionRow(text = become.label, icon = choice.adding.icon, onClick = { typed.add(text, become) })
        }
    }
}
