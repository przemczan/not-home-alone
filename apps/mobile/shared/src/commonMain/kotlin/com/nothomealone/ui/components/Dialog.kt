package com.nothomealone.ui.components

import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.tooling.preview.Preview
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.compose.NavigationEventHandler
import androidx.navigationevent.compose.rememberNavigationEventState
import com.composeunstyled.DialogPanel
import com.composeunstyled.DialogProperties
import com.composeunstyled.Scrim
import com.composeunstyled.Text
import com.composeunstyled.UnstyledDialog
import com.nothomealone.resources.Res
import com.nothomealone.resources.mobile_catalogue_dialog_cancel
import com.nothomealone.resources.mobile_catalogue_dialog_delete
import com.nothomealone.resources.mobile_catalogue_dialog_delete_text
import com.nothomealone.resources.mobile_catalogue_dialog_delete_title
import com.nothomealone.resources.mobile_catalogue_dialog_sign_out
import com.nothomealone.resources.mobile_catalogue_dialog_sign_out_text
import com.nothomealone.resources.mobile_catalogue_dialog_sign_out_title
import com.nothomealone.resources.mobile_catalogue_dialog_stay
import com.nothomealone.ui.catalogue.ComponentPreview
import com.nothomealone.ui.theme.NhaDuration
import com.nothomealone.ui.theme.NhaEasing
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource

/** A button of a [Dialog]: its [label], which names the act ("Delete", "Sign out"), and what it does. */
class DialogAction(
    val label: String,
    val onClick: () -> Unit,
)

/**
 * A centred dialog for a blocking question with few outcomes (docs/mobile-app/decisions/0015), on
 * Unstyled Dialog: the [title] (a heading, and the pane title screen readers name it by), one line
 * of [text] saying the consequence, and the buttons at the end, which wrap below each other when the
 * text is large: [dismiss] as a ghost button, then [confirm], the danger button when [destructive],
 * else the primary one.
 *
 * Back and a tap on the scrim do the same as the [dismiss] button; without one they do nothing. The
 * caller shows it with [visible] and hides it in the actions' onClick.
 */
@Composable
fun Dialog(
    visible: Boolean,
    title: String,
    text: String,
    confirm: DialogAction,
    modifier: Modifier = Modifier,
    dismiss: DialogAction? = null,
    destructive: Boolean = false,
) {
    Dialog(visible = visible, title = title, onDismissRequest = dismiss?.onClick, modifier = modifier) {
        DialogBody(text = text, confirm = confirm, dismiss = dismiss, destructive = destructive)
    }
}

/**
 * A [Dialog] whose [content] under the [title] is the caller's own, for a dialog with more to show than one
 * line, such as an address and its state: [DialogButtons] end it as on every dialog. Back and a tap on the
 * scrim call [onDismissRequest]; with none they do nothing.
 */
@Composable
fun Dialog(
    visible: Boolean,
    title: String,
    onDismissRequest: (() -> Unit)?,
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit,
) {
    val reducedMotion = NhaTheme.reducedMotion
    val enter = if (reducedMotion) EnterTransition.None else fadeIn(tween(NhaDuration.durationBase, easing = NhaEasing.easeOut))
    val exit = if (reducedMotion) ExitTransition.None else fadeOut(tween(NhaDuration.durationExit, easing = NhaEasing.easeIn))
    val overlay = NhaTheme.colors.overlay
    val cancellable = onDismissRequest != null

    UnstyledDialog(
        visible = visible,
        onDismissRequest = { onDismissRequest?.invoke() },
        properties = DialogProperties(dismissOnBackPress = cancellable, dismissOnClickOutside = cancellable),
        overlay = { Scrim(scrimColor = overlay, enter = enter, exit = exit) },
    ) {
        // Unstyled takes the Back and Escape keys; the system back, which predictive back delivers
        // with no key event, comes through here.
        NavigationEventHandler(
            state = rememberNavigationEventState(NavigationEventInfo.None),
            isBackEnabled = visible,
            onBackCompleted = { onDismissRequest?.invoke() },
        )
        Box(
            modifier =
                Modifier
                    .fillMaxSize()
                    .windowInsetsPadding(WindowInsets.safeDrawing)
                    .padding(horizontal = NhaSpacing.space6),
            contentAlignment = Alignment.Center,
        ) {
            DialogPanel(paneTitle = title, enter = enter, exit = exit, modifier = modifier) {
                DialogSurface(title = title, content = content)
            }
        }
    }
}

/**
 * The dialog as drawn, without its behaviour: the raised surface with the large radius and floating
 * shadow, the title, the text and the buttons. [Dialog] uses it; the catalogue draws it in place.
 */
@Composable
internal fun DialogSurface(
    title: String,
    text: String,
    confirm: DialogAction,
    modifier: Modifier = Modifier,
    dismiss: DialogAction? = null,
    destructive: Boolean = false,
) {
    DialogSurface(title = title, modifier = modifier) {
        DialogBody(text = text, confirm = confirm, dismiss = dismiss, destructive = destructive)
    }
}

/** The raised surface with the large radius and floating shadow, the title, and the [content] under it. */
@Composable
private fun DialogSurface(
    title: String,
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit,
) {
    val colors = NhaTheme.colors
    val shape = RoundedCornerShape(NhaRadius.xl)
    Column(
        modifier =
            modifier
                .fillMaxWidth()
                .then(NhaTheme.shadows.lg.fold<_, Modifier>(Modifier) { acc, shadow -> acc.dropShadow(shape, shadow) })
                .clip(shape)
                .background(colors.popover)
                .padding(start = NhaSpacing.space6, end = NhaSpacing.space6, top = NhaSpacing.space6, bottom = NhaSpacing.space5),
    ) {
        Text(
            text = title,
            style = NhaTheme.typography.sectionTitle,
            color = colors.foreground,
            modifier = Modifier.padding(bottom = NhaSpacing.space2).semantics { heading() },
        )
        content()
    }
}

/** A plain dialog's line of [text] and its buttons. */
@Composable
private fun DialogBody(
    text: String,
    confirm: DialogAction,
    dismiss: DialogAction?,
    destructive: Boolean,
) {
    Text(
        text = text,
        style = NhaTheme.typography.body,
        color = NhaTheme.colors.mutedForeground,
        modifier = Modifier.padding(bottom = NhaSpacing.space5),
    )
    DialogButtons {
        if (dismiss != null) {
            Button(text = dismiss.label, onClick = dismiss.onClick, variant = ButtonVariant.Ghost)
        }
        Button(
            text = confirm.label,
            onClick = confirm.onClick,
            variant = if (destructive) ButtonVariant.Danger else ButtonVariant.Primary,
        )
    }
}

/**
 * A dialog's buttons at its end, right-aligned, which wrap below each other when the text is large: the
 * dismissing ghost button first, then the main one.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun DialogButtons(buttons: @Composable () -> Unit) {
    FlowRow(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2, Alignment.End),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
    ) {
        buttons()
    }
}

/** A destructive confirm and a sign-out question, as on the design's boards, drawn in place over the scrim. */
@Composable
internal fun DialogSamples() {
    Column(
        // With the catalogue's own 16 dp padding, the dialogs sit 24 dp from the sides as on a phone.
        modifier =
            Modifier
                .fillMaxWidth()
                .background(NhaTheme.colors.overlay)
                .padding(horizontal = NhaSpacing.space2, vertical = NhaSpacing.space6),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space6),
    ) {
        DialogSurface(
            title = stringResource(Res.string.mobile_catalogue_dialog_delete_title),
            text = stringResource(Res.string.mobile_catalogue_dialog_delete_text),
            confirm = DialogAction(stringResource(Res.string.mobile_catalogue_dialog_delete)) {},
            dismiss = DialogAction(stringResource(Res.string.mobile_catalogue_dialog_cancel)) {},
            destructive = true,
        )
        DialogSurface(
            title = stringResource(Res.string.mobile_catalogue_dialog_sign_out_title),
            text = stringResource(Res.string.mobile_catalogue_dialog_sign_out_text),
            confirm = DialogAction(stringResource(Res.string.mobile_catalogue_dialog_sign_out)) {},
            dismiss = DialogAction(stringResource(Res.string.mobile_catalogue_dialog_stay)) {},
        )
    }
}

@Preview
@Composable
private fun DialogPreview() {
    ComponentPreview { DialogSamples() }
}
