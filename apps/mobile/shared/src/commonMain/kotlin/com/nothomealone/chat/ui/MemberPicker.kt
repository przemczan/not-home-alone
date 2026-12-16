package com.nothomealone.chat.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import com.composeunstyled.Text
import com.nothomealone.chat.data.ChatMember
import com.nothomealone.resources.Res
import com.nothomealone.resources.chat_members_none_to_add
import com.nothomealone.shell.memberColor
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.Checkbox
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import org.jetbrains.compose.resources.stringResource

/**
 * A checkbox per member under [label], as the web's member picker: [picked] holds the ids ticked, and
 * [error] shows under them. With nobody to pick it says so instead.
 */
@Composable
internal fun MemberPicker(
    label: String,
    members: List<ChatMember>,
    picked: List<String>,
    onChange: (List<String>) -> Unit,
    modifier: Modifier = Modifier,
    error: String? = null,
) {
    val colors = NhaTheme.colors
    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1)) {
        Text(text = label, style = NhaTheme.typography.label, color = colors.foreground, modifier = Modifier.semantics { heading() })
        if (members.isEmpty()) {
            Text(
                text = stringResource(Res.string.chat_members_none_to_add),
                style = NhaTheme.typography.bodySm,
                color = colors.subtleForeground,
            )
        }
        members.forEach { member ->
            Checkbox(
                checked = member.id in picked,
                onCheckedChange = { checked -> onChange(if (checked) picked + member.id else picked - member.id) },
                label = member.displayName,
            )
        }
        if (error != null) Text(text = error, style = NhaTheme.typography.caption, color = colors.destructiveText)
    }
}

/** A row per member with their avatar, for picking one: a tap calls [onPick]; with nobody to pick, [noneText]. */
@Composable
internal fun MemberChoiceList(
    members: List<ChatMember>,
    noneText: String,
    onPick: (ChatMember) -> Unit,
) {
    if (members.isEmpty()) {
        Text(
            text = noneText,
            style = NhaTheme.typography.bodySm,
            color = NhaTheme.colors.subtleForeground,
            modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space5, vertical = NhaSpacing.space2),
        )
        return
    }
    Column(modifier = Modifier.fillMaxWidth()) {
        members.forEach { member ->
            ListRow(
                title = member.displayName,
                leading = {
                    Avatar(name = member.displayName, color = memberColor(member.colour), size = AvatarSize.Sm, photoUrl = member.avatarUrl)
                },
                onClick = { onPick(member) },
            )
        }
    }
}
