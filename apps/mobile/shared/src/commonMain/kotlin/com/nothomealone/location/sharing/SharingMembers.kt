package com.nothomealone.location.sharing

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.nothomealone.location.phone.joinNames
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.location_phone_names_and
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.AvatarStack
import com.nothomealone.ui.components.AvatarStackMember
import com.nothomealone.ui.components.ChoiceChip
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.memberColor
import org.jetbrains.compose.resources.stringResource

/** A member's avatar in their colour, with their photo when they have one. */
@Composable
internal fun MemberAvatar(
    member: Member,
    size: AvatarSize,
) {
    Avatar(name = member.displayName, color = memberColor(member.colour), size = size, photoUrl = member.avatarUrl)
}

/** [members]' avatars overlapping, at the end of a row or before it. */
@Composable
internal fun MemberStack(
    members: List<Member>,
    size: AvatarSize = AvatarSize.Xs,
) {
    AvatarStack(
        members = members.map { AvatarStackMember(it.displayName, memberColor(it.colour), it.avatarUrl) },
        size = size,
        ring = NhaTheme.colors.popover,
    )
}

/** A member to pick, as a chip with their avatar: whom a check-in goes to, or whom to share with for a while. */
@Composable
internal fun MemberChip(
    member: Member,
    selected: Boolean,
    onSelectedChange: (Boolean) -> Unit,
    enabled: Boolean = true,
) {
    ChoiceChip(
        text = member.displayName,
        selected = selected,
        onSelectedChange = onSelectedChange,
        enabled = enabled,
        leading = { MemberAvatar(member, AvatarSize.Xs) },
        modifier = Modifier.testTag("location-pick-${member.id}"),
    )
}

/** [members]' names as the language lists them: "Tomek and Ewa". */
@Composable
internal fun namesOf(members: List<Member>): String =
    joinNames(members.map { it.displayName }) { rest, last -> stringResource(Res.string.location_phone_names_and, rest, last) }
