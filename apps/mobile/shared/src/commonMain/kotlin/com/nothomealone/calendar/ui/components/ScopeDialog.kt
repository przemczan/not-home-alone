package com.nothomealone.calendar.ui.components

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.composeunstyled.Text
import com.nothomealone.calendar.data.EventScope
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_event_cancel
import com.nothomealone.resources.calendar_event_delete
import com.nothomealone.resources.calendar_form_save
import com.nothomealone.resources.calendar_scopes_delete_body
import com.nothomealone.resources.calendar_scopes_delete_title
import com.nothomealone.resources.calendar_scopes_following
import com.nothomealone.resources.calendar_scopes_save_body
import com.nothomealone.resources.calendar_scopes_save_title
import com.nothomealone.resources.calendar_scopes_series
import com.nothomealone.resources.calendar_scopes_this
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogButtons
import com.nothomealone.ui.components.RadioGroup
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.StringResource
import org.jetbrains.compose.resources.stringResource

/** What a [ScopeDialog] asks the scope of: saving changes, or deleting. */
enum class ScopeAction { Change, Delete }

/**
 * Design 10.8: which occurrences of the repeating event [eventTitle] a change or a delete takes, as the web's
 * scope-dialog.tsx asks it: [scopes] as radio buttons, "This event" or the first offered picked to start with,
 * then Cancel and Save, or Delete in the danger tone. Cancel, Back and a tap on the scrim call [onDismiss],
 * with nothing done; [busy] shows the confirm button working while the choice is sent.
 */
@Composable
fun ScopeDialog(
    visible: Boolean,
    action: ScopeAction,
    eventTitle: String,
    scopes: List<EventScope>,
    onConfirm: (EventScope) -> Unit,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
    busy: Boolean = false,
) {
    val deleting = action == ScopeAction.Delete
    val title = stringResource(if (deleting) Res.string.calendar_scopes_delete_title else Res.string.calendar_scopes_save_title)
    // Each asking starts from the first scope offered.
    var picked by remember(visible, scopes) { mutableStateOf(scopes.firstOrNull()) }
    Dialog(visible = visible, title = title, onDismissRequest = onDismiss, modifier = modifier.testTag("scope-dialog")) {
        Text(
            text =
                stringResource(
                    if (deleting) Res.string.calendar_scopes_delete_body else Res.string.calendar_scopes_save_body,
                    eventTitle,
                ),
            style = NhaTheme.typography.body,
            color = NhaTheme.colors.mutedForeground,
            modifier = Modifier.padding(bottom = NhaSpacing.space3),
        )
        val labels = EventScope.entries.associateWith { stringResource(scopeName(it)) }
        picked?.let { scope ->
            RadioGroup(
                value = scope,
                onValueChange = { picked = it },
                options = scopes,
                optionLabel = { labels.getValue(it) },
                contentDescription = title,
                modifier = Modifier.fillMaxWidth().padding(bottom = NhaSpacing.space4),
            )
        }
        DialogButtons {
            Button(text = stringResource(Res.string.calendar_event_cancel), onClick = onDismiss, variant = ButtonVariant.Ghost)
            Button(
                text = stringResource(if (deleting) Res.string.calendar_event_delete else Res.string.calendar_form_save),
                onClick = { picked?.let(onConfirm) },
                variant = if (deleting) ButtonVariant.Danger else ButtonVariant.Primary,
                enabled = picked != null,
                loading = busy,
            )
        }
    }
}

private fun scopeName(scope: EventScope): StringResource =
    when (scope) {
        EventScope.This -> Res.string.calendar_scopes_this
        EventScope.Following -> Res.string.calendar_scopes_following
        EventScope.Series -> Res.string.calendar_scopes_series
    }
