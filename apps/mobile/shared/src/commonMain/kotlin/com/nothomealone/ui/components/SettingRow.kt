package com.nothomealone.ui.components

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_chevron_right
import com.nothomealone.resources.ic_external_link
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.DrawableResource

/**
 * A setting on a screen of settings (docs/mobile-app/ui-guidelines.md, section 4): its [icon] on a grey tile, what it is
 * set to as the [value] at its end or, when that is longer, in [supporting], and an arrow to where it is changed. One that
 * [opensWeb] has an arrow out instead, and one with nothing to open, no arrow. At large text
 * its words wrap rather than being cut.
 */
@Composable
fun SettingRow(
    text: String,
    icon: DrawableResource,
    modifier: Modifier = Modifier,
    supporting: String? = null,
    value: String? = null,
    opensWeb: Boolean = false,
    onClick: (() -> Unit)? = null,
) = SettingRow(
    text = text,
    lead = { LeadTile(icon) },
    modifier = modifier,
    supporting = supporting,
    value = value,
    opensWeb = opensWeb,
    onClick = onClick,
)

/** A [SettingRow] with its own [lead], such as the member's avatar. */
@Composable
fun SettingRow(
    text: String,
    lead: @Composable () -> Unit,
    modifier: Modifier = Modifier,
    supporting: String? = null,
    value: String? = null,
    opensWeb: Boolean = false,
    onClick: (() -> Unit)? = null,
) {
    val arrow: @Composable () -> Unit = {
        Icon(
            icon = if (opensWeb) Res.drawable.ic_external_link else Res.drawable.ic_chevron_right,
            contentDescription = null,
            size = NhaSpacing.space5,
            tint = NhaTheme.colors.subtleForeground,
        )
    }
    ScreenRow(
        title = text,
        supporting = supporting,
        value = value,
        lead = lead,
        trailing = arrow.takeIf { onClick != null },
        onClick = onClick,
        modifier = modifier,
        wrap = largeText,
    )
}

/** A setting that is on or off, saved at once: the whole row is the switch. */
@Composable
fun SettingSwitchRow(
    text: String,
    icon: DrawableResource,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
    supporting: String? = null,
    enabled: Boolean = true,
) = OptionSwitchRow(
    text = text,
    checked = checked,
    onCheckedChange = onCheckedChange,
    lead = { LeadTile(icon) },
    modifier = modifier,
    supporting = supporting,
    enabled = enabled,
    minHeight = if (supporting != null) NhaSpacing.space16 else NhaSpacing.space14,
)
