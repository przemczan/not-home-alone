package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.semantics
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_pencil
import com.nothomealone.resources.ic_quote
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.DrawableResource

/**
 * What to know before anything else in a panel, on a grey box, such as why a Parent sent a task back: the [title] over
 * its [text], both whole however long. The [lead] is a picture of what the title says, such as that Parent's avatar, so
 * screen readers skip it. One that leads to what to do about it ([onClick]) has an arrow at its end, another one
 * when it [opensWeb], and says so in [action] where its text doesn't.
 */
@Composable
fun CalloutRow(
    title: String,
    text: String,
    modifier: Modifier = Modifier,
    opensWeb: Boolean = false,
    action: String? = null,
    onClick: (() -> Unit)? = null,
    lead: @Composable () -> Unit,
) = CalloutBox(modifier, onClick, lead, opensWeb) {
    Text(text = title, style = DesignLook.rowTitle, color = NhaTheme.colors.foreground)
    Text(text = text, style = NhaTheme.typography.bodySm, color = NhaTheme.colors.mutedForeground)
    if (action != null) CalloutAction(action)
}

/** What a tap on a callout does, under its words. */
@Composable
private fun CalloutAction(text: String) =
    Text(
        text = text,
        style = NhaTheme.typography.bodySm,
        fontWeight = NhaFontWeight.weightSemibold,
        color = NhaTheme.colors.foreground,
    )

/** The grey box every kind of callout stands on: the [lead], the [words] and, for one that opens something, its [end]. */
@Composable
private fun CalloutBox(
    modifier: Modifier,
    onClick: (() -> Unit)?,
    lead: @Composable () -> Unit,
    opensWeb: Boolean = false,
    onClickLabel: String? = null,
    end: @Composable () -> Unit = { RowArrow(opensWeb) },
    words: @Composable ColumnScope.() -> Unit,
) {
    val shape = RoundedCornerShape(NhaRadius.lg)
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val tap =
        if (onClick == null) {
            Modifier.semantics(mergeDescendants = true) {}
        } else {
            Modifier
                .nhaFocusRing(interactionSource, shape)
                .clickable(interactionSource, indication = null, onClickLabel = onClickLabel, role = Role.Button, onClick = onClick)
        }
    Row(
        modifier =
            modifier
                .fillMaxWidth()
                .padding(horizontal = NhaSpacing.space3, vertical = NhaSpacing.space2)
                .then(tap)
                .background(if (pressed) NhaTheme.colors.accentPressed else DesignLook.fill, shape)
                .padding(horizontal = NhaSpacing.space3, vertical = NhaSpacing.space3Point5),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space3Point5),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Row(modifier = Modifier.clearAndSetSemantics {}) { LeadSlot(lead) }
        Column(modifier = Modifier.weight(1f), content = words)
        if (onClick != null) end()
    }
}

/**
 * A lasting fact about the choice above it in a panel, on a grey box, such as what others are told now: its [text], whole
 * however long, after an [icon] that says no more. One that leads to what to do about it ([onClick]) says so in
 * [supporting].
 */
@Composable
fun NoteRow(
    text: String,
    icon: DrawableResource,
    modifier: Modifier = Modifier,
    supporting: String? = null,
    onClick: (() -> Unit)? = null,
) = CalloutBox(modifier, onClick, lead = { Icon(icon = icon, contentDescription = null, tint = NhaTheme.colors.mutedForeground) }) {
    Text(text = text, style = NhaTheme.typography.bodySm, color = NhaTheme.colors.foreground)
    if (supporting != null) CalloutAction(supporting)
}

/**
 * What the member said themselves, whole on a grey box, such as the sentence suggestions were made from. A tap changes it
 * ([onChange]), which screen readers call [changeLabel].
 */
@Composable
fun QuoteRow(
    text: String,
    changeLabel: String,
    onChange: () -> Unit,
    modifier: Modifier = Modifier,
) = CalloutBox(
    modifier = modifier,
    onClick = onChange,
    lead = { Icon(icon = Res.drawable.ic_quote, contentDescription = null, tint = NhaTheme.colors.mutedForeground) },
    onClickLabel = changeLabel,
    end = {
        Icon(
            icon = Res.drawable.ic_pencil,
            contentDescription = null,
            size = NhaSpacing.space5,
            tint = NhaTheme.colors.mutedForeground,
        )
    },
) {
    Text(text = text, style = NhaTheme.typography.bodySm, color = NhaTheme.colors.mutedForeground)
}

/**
 * A [CalloutRow] about something that needs doing, such as a second step to add: a tap goes straight to the fix. One whose
 * fix isn't in the app only says what is wrong, and one whose text doesn't say what the tap does names it in [action].
 */
@Composable
fun WarningRow(
    title: String,
    text: String,
    icon: DrawableResource,
    onClick: (() -> Unit)? = null,
    modifier: Modifier = Modifier,
    opensWeb: Boolean = false,
    action: String? = null,
) = CalloutRow(title = title, text = text, modifier = modifier, opensWeb = opensWeb, action = action, onClick = onClick) {
    Icon(icon = icon, contentDescription = null, tint = NhaTheme.colors.warningForeground)
}
