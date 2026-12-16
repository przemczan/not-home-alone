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
    val reducedMotion = NhaTheme.reducedMotion
    val enter = if (reducedMotion) EnterTransition.None else fadeIn(tween(NhaDuration.durationBase, easing = NhaEasing.easeOut))
    val exit = if (reducedMotion) ExitTransition.None else fadeOut(tween(NhaDuration.durationExit, easing = NhaEasing.easeIn))
    val overlay = NhaTheme.colors.overlay
    val cancellable = dismiss != null

    UnstyledDialog(
        visible = visible,
        onDismissRequest = { dismiss?.onClick() },
        properties = DialogProperties(dismissOnBackPress = cancellable, dismissOnClickOutside = cancellable),
        overlay = { Scrim(scrimColor = overlay, enter = enter, exit = exit) },
    ) {
        // Unstyled takes the Back and Escape keys; the system back, which predictive back delivers
        // with no key event, comes through here.
        NavigationEventHandler(
            state = rememberNavigationEventState(NavigationEventInfo.None),
            isBackEnabled = visible,
            onBackCompleted = { dismiss?.onClick() },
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
                DialogSurface(title = title, text = text, confirm = confirm, dismiss = dismiss, destructive = destructive)
            }
        }
    }
}

/**
 * The dialog as drawn, without its behaviour: the raised surface with the large radius and floating
 * shadow, the title, the text and the buttons. [Dialog] uses it; the catalogue draws it in place.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun DialogSurface(
    title: String,
    text: String,
    confirm: DialogAction,
    modifier: Modifier = Modifier,
    dismiss: DialogAction? = null,
    destructive: Boolean = false,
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
        Text(
            text = text,
            style = NhaTheme.typography.body,
            color = colors.mutedForeground,
            modifier = Modifier.padding(bottom = NhaSpacing.space5),
        )
        FlowRow(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2, Alignment.End),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        ) {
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
