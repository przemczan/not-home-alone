package com.nothomealone.calendar.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import com.composeunstyled.Text
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_toolbar_next
import com.nothomealone.resources.calendar_toolbar_previous
import com.nothomealone.resources.calendar_toolbar_today
import com.nothomealone.resources.ic_chevron_left
import com.nothomealone.resources.ic_chevron_right
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.IconButton
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource

/** The view's [title], such as "December 2026", then "Today" and the arrows to the previous and next ([onStep]). */
@Composable
fun RangeBar(
    title: String,
    onToday: () -> Unit,
    onStep: (Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier.fillMaxWidth().heightIn(min = NhaSpacing.space12).padding(start = NhaSpacing.space4, end = NhaSpacing.space1),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = title,
            style = NhaTheme.typography.sectionTitle,
            color = NhaTheme.colors.foreground,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f).semantics { heading() }.testTag("calendar-range-title"),
        )
        Button(
            text = stringResource(Res.string.calendar_toolbar_today),
            onClick = onToday,
            variant = ButtonVariant.Ghost,
            modifier = Modifier.testTag("calendar-today"),
        )
        IconButton(
            icon = Res.drawable.ic_chevron_left,
            contentDescription = stringResource(Res.string.calendar_toolbar_previous),
            onClick = { onStep(-1) },
            modifier = Modifier.testTag("calendar-previous"),
        )
        IconButton(
            icon = Res.drawable.ic_chevron_right,
            contentDescription = stringResource(Res.string.calendar_toolbar_next),
            onClick = { onStep(1) },
            modifier = Modifier.testTag("calendar-next"),
        )
    }
}
