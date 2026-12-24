package com.nothomealone.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_plus
import com.nothomealone.resources.ic_refresh_cw
import com.nothomealone.resources.ic_rss
import com.nothomealone.resources.ic_x
import com.nothomealone.resources.mobile_components_filter_chip_remove
import com.nothomealone.resources.mobile_states_try_again
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.minimumTouchTarget
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.stringResource

/**
 * A chip to pick from a set with: a 40 dp pill in a 48 dp touch area, grey, and ink once [selected]. Of a set
 * where one is picked at a time ([onlyOne]) screen readers announce it as a radio button, else as a checkbox.
 * [leading], such as a member's avatar, or an [icon] goes before the text, which takes two lines at large text.
 */
@Composable
fun ChoiceChip(
    text: String,
    selected: Boolean,
    onSelectedChange: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
    onlyOne: Boolean = false,
    enabled: Boolean = true,
    icon: DrawableResource? = null,
    leading: (@Composable () -> Unit)? = null,
) {
    val interactionSource = remember { MutableInteractionSource() }
    val pick =
        if (onlyOne) {
            Modifier.selectable(selected, interactionSource, indication = null, enabled = enabled, role = Role.RadioButton) {
                onSelectedChange(true)
            }
        } else {
            Modifier.toggleable(selected, interactionSource, indication = null, enabled = enabled, role = Role.Checkbox) {
                onSelectedChange(it)
            }
        }
    ChipPill(
        text = text,
        filled = selected,
        interactionSource = interactionSource,
        modifier = modifier.then(pick).then(if (enabled) Modifier else Modifier.alpha(DisabledAlpha)),
        icon = icon,
        leading = leading,
        maxLines = if (largeText) 2 else 1,
    )
}

/** A filter that narrows the list, under the header: its name with a cross. A tap anywhere on it removes the filter. */
@Composable
fun ActiveFilterChip(
    text: String,
    onRemove: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val interactionSource = remember { MutableInteractionSource() }
    val label = stringResource(Res.string.mobile_components_filter_chip_remove, text)
    Box(
        modifier =
            modifier
                .clickable(interactionSource, indication = null, role = Role.Button, onClick = onRemove)
                .semantics { contentDescription = label },
    ) {
        ChipPill(
            text = text,
            filled = true,
            interactionSource = interactionSource,
            modifier = Modifier.clearAndSetSemantics {},
            trailingIcon = Res.drawable.ic_x,
        )
    }
}

/** An outside calendar's event as a chip: outlined in its [colour] with the outside icon, where a member's is filled. */
@Composable
fun OutsideChip(
    text: String,
    colour: Color,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val interactionSource = remember { MutableInteractionSource() }
    ChipPill(
        text = text,
        filled = false,
        interactionSource = interactionSource,
        modifier = modifier.clickable(interactionSource, indication = null, role = Role.Button, onClick = onClick),
        icon = Res.drawable.ic_rss,
        iconColour = colour,
        outline = colour,
    )
}

/** A field a form doesn't need for most entries, waiting under "Add more"; a tap adds it to the form. */
@Composable
fun AddMoreChip(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    icon: DrawableResource = Res.drawable.ic_plus,
) {
    val interactionSource = remember { MutableInteractionSource() }
    ChipPill(
        text = text,
        filled = false,
        interactionSource = interactionSource,
        modifier = modifier.clickable(interactionSource, indication = null, role = Role.Button, onClick = onClick),
        icon = icon,
    )
}

/** "Try again" under what failed, such as a file that wasn't sent; its [description] says what it tries. */
@Composable
fun TryAgainChip(
    description: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val interactionSource = remember { MutableInteractionSource() }
    ChipPill(
        text = stringResource(Res.string.mobile_states_try_again),
        filled = false,
        interactionSource = interactionSource,
        modifier =
            modifier
                .clickable(interactionSource, indication = null, role = Role.Button, onClick = onClick)
                .semantics { contentDescription = description },
        icon = Res.drawable.ic_refresh_cw,
    )
}

/** A chip that opens a place, such as a folder: its [icon], in the place's own [iconColour] if it has one, and its name. */
@Composable
fun PlaceChip(
    text: String,
    icon: DrawableResource,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    iconColour: Color? = null,
) {
    val interactionSource = remember { MutableInteractionSource() }
    ChipPill(
        text = text,
        filled = false,
        interactionSource = interactionSource,
        modifier = modifier.clickable(interactionSource, indication = null, role = Role.Button, onClick = onClick),
        icon = icon,
        iconColour = iconColour,
    )
}

/**
 * A person where they are, such as over the family map: their [avatar], their [name] and a word or two ([detail]).
 * An [icon] at the end warns of something, such as a low battery, and [iconLabel] says it. A tap opens the person.
 */
@Composable
fun PersonChip(
    name: String,
    detail: String,
    onClick: () -> Unit,
    avatar: @Composable () -> Unit,
    modifier: Modifier = Modifier,
    icon: DrawableResource? = null,
    iconLabel: String? = null,
) {
    val interactionSource = remember { MutableInteractionSource() }
    ChipPill(
        text = name,
        detail = detail,
        filled = false,
        interactionSource = interactionSource,
        modifier = modifier.clickable(interactionSource, indication = null, role = Role.Button, onClick = onClick),
        leading = avatar,
        trailingIcon = icon,
        trailingIconLabel = iconLabel,
    )
}

/** Chips in one line that scrolls sideways, edge to edge. */
@Composable
fun ChipRow(
    modifier: Modifier = Modifier,
    chips: @Composable () -> Unit,
) {
    Row(
        modifier = modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = DesignLook.sidePadding),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
    ) { chips() }
}

/** Chips on as many lines as they need, as in a form, where all of them must be seen. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ChipGroup(
    modifier: Modifier = Modifier,
    chips: @Composable () -> Unit,
) {
    FlowRow(
        modifier = modifier.fillMaxWidth().padding(horizontal = DesignLook.sidePadding),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
    ) { chips() }
}

/** The pill in its touch area, whose 4 dp above and below also keep the lines of a [ChipGroup] apart at large text. */
@Composable
private fun ChipPill(
    text: String,
    filled: Boolean,
    interactionSource: MutableInteractionSource,
    modifier: Modifier,
    icon: DrawableResource? = null,
    iconColour: Color? = null,
    outline: Color? = null,
    detail: String? = null,
    trailingIcon: DrawableResource? = null,
    trailingIconLabel: String? = null,
    leading: (@Composable () -> Unit)? = null,
    maxLines: Int = 1,
) {
    val colors = NhaTheme.colors
    val content = if (filled) colors.primaryForeground else colors.foreground
    Box(modifier = modifier.minimumTouchTarget(), contentAlignment = Alignment.Center) {
        Row(
            modifier =
                Modifier
                    .padding(vertical = NhaSpacing.space1)
                    // As wide as its touch area at least, so a short text such as "l" starts on the row's edge.
                    .sizeIn(minWidth = NhaSpacing.space12, minHeight = NhaSpacing.space10)
                    .nhaFocusRing(interactionSource, CircleShape)
                    .then(
                        if (outline != null) {
                            Modifier.border(OutsideOutlineWidth, outline, CircleShape)
                        } else {
                            Modifier.background(if (filled) colors.primary else DesignLook.fill, CircleShape)
                        },
                    ).padding(
                        start = if (leading != null) NhaSpacing.space2 else NhaSpacing.space3Point5,
                        end = NhaSpacing.space3Point5,
                        top = NhaSpacing.space1,
                        bottom = NhaSpacing.space1,
                    ),
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5, Alignment.CenterHorizontally),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (leading != null) {
                // The text already says it: an avatar next to its member's name isn't read twice.
                Box(modifier = Modifier.clearAndSetSemantics {}) { leading() }
            } else if (icon != null) {
                Icon(icon = icon, contentDescription = null, size = NhaSpacing.space4Point5, tint = iconColour ?: content)
            }
            Text(
                text = text,
                style = DesignLook.status,
                fontWeight = if (detail == null) NhaFontWeight.weightMedium else NhaFontWeight.weightSemibold,
                color = content,
                maxLines = maxLines,
                overflow = TextOverflow.Ellipsis,
            )
            if (detail != null) Text(text = detail, style = DesignLook.status, color = content, maxLines = 1)
            if (trailingIcon != null) {
                Icon(icon = trailingIcon, contentDescription = trailingIconLabel, size = NhaSpacing.space4, tint = content)
            }
        }
    }
}
