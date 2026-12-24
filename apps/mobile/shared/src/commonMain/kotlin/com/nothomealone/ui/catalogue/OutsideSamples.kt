package com.nothomealone.ui.catalogue

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import com.nothomealone.resources.Res
import com.nothomealone.resources.ic_clock
import com.nothomealone.resources.ic_lock
import com.nothomealone.resources.mobile_catalogue_design_from
import com.nothomealone.resources.mobile_catalogue_design_next_event_details
import com.nothomealone.resources.mobile_catalogue_design_next_event_in
import com.nothomealone.resources.mobile_catalogue_design_swimming
import com.nothomealone.resources.mobile_catalogue_design_swimming_place
import com.nothomealone.resources.mobile_catalogue_design_to
import com.nothomealone.resources.mobile_components_status_could_not_load
import com.nothomealone.ui.components.ChipRow
import com.nothomealone.ui.components.DesignLook
import com.nothomealone.ui.components.DetailRow
import com.nothomealone.ui.components.LeadTime
import com.nothomealone.ui.components.NextEventCard
import com.nothomealone.ui.components.OutsideChip
import com.nothomealone.ui.components.OutsideMark
import com.nothomealone.ui.components.OutsideNameIcon
import com.nothomealone.ui.components.RowBar
import com.nothomealone.ui.components.RowEmphasis
import com.nothomealone.ui.components.ScreenRow
import com.nothomealone.ui.components.SectionTitle
import com.nothomealone.ui.components.outsideOutline
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource

/** An outside calendar's event everywhere one is drawn: as a row, a chip, a block on the hours and the next event. */
@Composable
internal fun OutsideSamples() {
    val colour = NhaTheme.colors.members.green
    val title = stringResource(Res.string.mobile_catalogue_design_swimming)
    val place = stringResource(Res.string.mobile_catalogue_design_swimming_place)
    PageSample {
        SectionTitle(title = place, icon = Res.drawable.ic_lock)
        ScreenRow(title = title, supporting = place, supportingLead = { OutsideNameIcon(colour) }, lead = { OutsideMark(colour) })
        ScreenRow(
            title = title,
            supporting = place,
            supportingLead = { OutsideNameIcon(colour) },
            bar = RowBar(colour.color, hollow = true),
            lead = {
                LeadTime(
                    start = stringResource(Res.string.mobile_catalogue_design_from),
                    end = stringResource(Res.string.mobile_catalogue_design_to),
                )
            },
        )
        ScreenRow(
            title = title,
            supporting = stringResource(Res.string.mobile_components_status_could_not_load),
            detail = place,
            emphasis = RowEmphasis.Wrong,
            lead = { OutsideMark(colour) },
            wrap = true,
        )
        DetailRow(text = title, icon = Res.drawable.ic_clock, supporting = place, busy = true)
        ChipRow { OutsideChip(text = title, colour = colour.color, onClick = {}) }
        Box(
            modifier =
                Modifier
                    .padding(horizontal = DesignLook.sidePadding, vertical = NhaSpacing.space2)
                    .size(NhaSpacing.space12)
                    .outsideOutline(colour.color, NhaRadius.lg),
            contentAlignment = Alignment.Center,
        ) { OutsideNameIcon(colour) }
        NextEventCard(
            startsIn = stringResource(Res.string.mobile_catalogue_design_next_event_in),
            title = title,
            details = stringResource(Res.string.mobile_catalogue_design_next_event_details),
            mark = { OutsideMark(colour, size = NhaSpacing.space7) },
            onClick = {},
        )
    }
}
