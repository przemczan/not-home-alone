package com.nothomealone.ui.components

import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.collapse
import androidx.compose.ui.semantics.expand
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_chevron_down
import com.nothomealone.resources.ic_chevron_right
import com.nothomealone.resources.ic_chevron_up
import com.nothomealone.resources.mobile_components_section_more
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.minimumTouchTarget
import com.nothomealone.ui.theme.nhaFocusRing
import org.jetbrains.compose.resources.DrawableResource
import org.jetbrains.compose.resources.pluralStringResource

/** How many rows a long section shows before a [SectionMoreRow] (docs/mobile-app/ui-guidelines.md, section 6). */
const val SECTION_ROWS_SHOWN = 5

/** The rows a section shows: all of them once [expanded], else the first [SECTION_ROWS_SHOWN]. */
fun <T> List<T>.sectionRows(expanded: Boolean): List<T> = if (expanded) this else take(SECTION_ROWS_SHOWN)

/**
 * The small title over the rows it groups, a heading for screen readers, after an [icon] that says the same, with how
 * many there are ([count]), a word on them all ([value]), such as when the next one comes, and a quiet action, such as
 * "Clear", at its end. An action that [opensScreen] has an arrow after it; one done in place has none.
 *
 * Given [onExpandedChange] the whole title folds the section away and back, a chevron shows which, and screen
 * readers offer to expand or collapse it. The caller leaves the rows out while not [expanded].
 */
@Composable
fun SectionTitle(
    title: String,
    modifier: Modifier = Modifier,
    icon: DrawableResource? = null,
    count: Int? = null,
    value: String? = null,
    action: String? = null,
    onAction: () -> Unit = {},
    opensScreen: Boolean = false,
    expanded: Boolean = true,
    onExpandedChange: ((Boolean) -> Unit)? = null,
) {
    val interactionSource = remember { MutableInteractionSource() }
    val side = DesignLook.sidePadding
    // The action brings its own, inside its touch area.
    val end = if (action == null) side else NhaSpacing.space0
    Row(
        modifier = modifier.fillMaxWidth().padding(top = NhaSpacing.space2),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (onExpandedChange == null) {
            SectionWords(
                title = title,
                icon = icon,
                count = count,
                value = value,
                modifier = Modifier.weight(1f).padding(start = side, end = end).semantics(mergeDescendants = true) { heading() },
            )
        } else {
            UnstyledButton(
                onClick = { onExpandedChange(!expanded) },
                role = Role.Button,
                interactionSource = interactionSource,
                contentAlignment = Alignment.CenterStart,
                modifier =
                    Modifier
                        .weight(1f)
                        .heightIn(min = NhaSpacing.controlLg)
                        .nhaFocusRing(interactionSource, RectangleShape)
                        .semantics {
                            heading()
                            if (expanded) {
                                collapse {
                                    onExpandedChange(false)
                                    true
                                }
                            } else {
                                expand {
                                    onExpandedChange(true)
                                    true
                                }
                            }
                        },
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(start = side, end = end),
                    horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    SectionWords(title, icon, count, value, Modifier.weight(1f))
                    Icon(
                        icon = if (expanded) Res.drawable.ic_chevron_up else Res.drawable.ic_chevron_down,
                        contentDescription = null,
                        // The words sit lower than the row's middle: the chevron follows them.
                        modifier = Modifier.padding(top = NhaSpacing.space2),
                        size = NhaSpacing.space4Point5,
                        tint = NhaTheme.colors.mutedForeground,
                    )
                }
            }
        }
        if (action != null) SectionAction(action, opensScreen, onAction)
    }
}

/** At large text the [value] goes under the [title]. */
@Composable
private fun SectionWords(
    title: String,
    icon: DrawableResource?,
    count: Int?,
    value: String?,
    modifier: Modifier,
) {
    Column(modifier = modifier.padding(top = NhaSpacing.space3Point5, bottom = NhaSpacing.space1Point5)) {
        Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5)) {
            if (icon != null) {
                FirstLineMark(NhaTheme.typography.label) {
                    Icon(icon, contentDescription = null, size = NhaSpacing.space3Point5, tint = NhaTheme.colors.mutedForeground)
                }
            }
            Text(
                text = title,
                style = NhaTheme.typography.label,
                color = NhaTheme.colors.mutedForeground,
                modifier = Modifier.weight(1f),
            )
            if (count != null) SectionValue(count.toString())
            if (value != null && !largeText) SectionValue(value)
        }
        if (value != null && largeText) SectionValue(value)
    }
}

@Composable
private fun SectionValue(text: String) = Text(text = text, style = NhaTheme.typography.label, color = NhaTheme.colors.subtleForeground)

@Composable
private fun SectionAction(
    text: String,
    opensScreen: Boolean,
    onClick: () -> Unit,
) {
    val interactionSource = remember { MutableInteractionSource() }
    UnstyledButton(
        onClick = onClick,
        role = Role.Button,
        interactionSource = interactionSource,
        modifier = Modifier.minimumTouchTarget().nhaFocusRing(interactionSource, RoundedCornerShape(NhaRadius.sm)),
    ) {
        Row(
            modifier =
                Modifier.padding(
                    start = NhaSpacing.space3,
                    end = DesignLook.sidePadding,
                    top = NhaSpacing.space3Point5,
                    bottom = NhaSpacing.space1Point5,
                ),
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space0Point5),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = text,
                style = NhaTheme.typography.label,
                fontWeight = NhaFontWeight.weightSemibold,
                color = NhaTheme.colors.mutedForeground,
            )
            if (opensScreen) {
                Icon(
                    icon = Res.drawable.ic_chevron_right,
                    contentDescription = null,
                    size = NhaSpacing.space4,
                    tint = NhaTheme.colors.mutedForeground,
                )
            }
        }
    }
}

/**
 * The last row of a section cut to its first rows, such as "9 more in Produce"; a tap shows them all. A [section] whose
 * name is too long to say again gives its own [text].
 */
@Composable
fun SectionMoreRow(
    hidden: Int,
    section: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    text: String = pluralStringResource(Res.plurals.mobile_components_section_more, hidden, hidden, section),
) {
    RowBox(minHeight = NhaSpacing.space14, shape = RectangleShape, onClick = onClick, onOptions = null, modifier = modifier) {
        LeadSlot {
            Icon(
                icon = Res.drawable.ic_chevron_down,
                contentDescription = null,
                size = NhaSpacing.space5,
                tint = NhaTheme.colors.mutedForeground,
            )
        }
        Box(modifier = Modifier.weight(1f)) {
            Text(
                text = text,
                style = DesignLook.rowTitle,
                color = NhaTheme.colors.mutedForeground,
            )
        }
    }
}
