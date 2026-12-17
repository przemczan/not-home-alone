package com.nothomealone.calendar.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.composeunstyled.Text
import com.nothomealone.calendar.view.MemberFilter
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.calendar_feed_only_taking_part_hint
import com.nothomealone.resources.calendar_filter_members
import com.nothomealone.resources.calendar_filter_mine
import com.nothomealone.resources.calendar_filter_mobile_show_all
import com.nothomealone.shell.memberColor
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.BottomSheet
import com.nothomealone.ui.components.BottomSheetState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Checkbox
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.components.Switch
import com.nothomealone.ui.theme.NhaBorderWidth
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource

/**
 * Design 10.5, "Whose events": each member in their colour with a tick, the views keeping the items of those
 * ticked (nobody ticked keeps everyone's); "Show all"; and "Only events I take part in". Each change applies
 * at once, behind the sheet.
 */
@Composable
internal fun CalendarFilterSheet(
    state: BottomSheetState,
    members: List<Member>,
    filter: MemberFilter,
    takingPart: Boolean,
    onToggleMember: (String) -> Unit,
    onShowAll: () -> Unit,
    onTakingPartChange: (Boolean) -> Unit,
) {
    BottomSheet(state = state, onDismiss = {}, title = stringResource(Res.string.calendar_filter_members)) {
        Row(modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space2), horizontalArrangement = Arrangement.End) {
            Button(
                text = stringResource(Res.string.calendar_filter_mobile_show_all),
                onClick = onShowAll,
                variant = ButtonVariant.Ghost,
                enabled = !filter.showsAll || takingPart,
                modifier = Modifier.testTag("calendar-filter-show-all"),
            )
        }
        members.forEach { member ->
            val picked = filter.isPicked(member.id)
            ListRow(
                title = member.displayName,
                leading = {
                    Avatar(
                        name = member.displayName,
                        color = memberColor(member.colour),
                        size = AvatarSize.Md,
                        photoUrl = member.avatarUrl,
                    )
                },
                trailing = {
                    Checkbox(
                        checked = picked,
                        onCheckedChange = { onToggleMember(member.id) },
                        label = member.displayName,
                        showLabel = false,
                    )
                },
                onClick = { onToggleMember(member.id) },
                modifier = Modifier.testTag("calendar-filter-member-${member.id}"),
            )
        }
        Box(
            modifier =
                Modifier
                    .padding(vertical = NhaSpacing.space2)
                    .fillMaxWidth()
                    .height(NhaBorderWidth.borderWidth)
                    .background(NhaTheme.colors.border),
        )
        TakingPartRow(takingPart = takingPart, onTakingPartChange = onTakingPartChange)
    }
}

@Composable
private fun TakingPartRow(
    takingPart: Boolean,
    onTakingPartChange: (Boolean) -> Unit,
) {
    val label = stringResource(Res.string.calendar_filter_mine)
    Row(
        modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space3),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(text = label, style = NhaTheme.typography.body, color = NhaTheme.colors.foreground)
            Text(
                text = stringResource(Res.string.calendar_feed_only_taking_part_hint),
                style = NhaTheme.typography.bodySm,
                color = NhaTheme.colors.mutedForeground,
            )
        }
        Switch(
            checked = takingPart,
            onCheckedChange = onTakingPartChange,
            label = label,
            showLabel = false,
            modifier = Modifier.testTag("calendar-filter-taking-part"),
        )
    }
}
