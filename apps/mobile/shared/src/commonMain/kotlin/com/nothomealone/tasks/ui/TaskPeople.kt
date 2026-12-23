package com.nothomealone.tasks.ui

import androidx.compose.runtime.Composable
import com.nothomealone.members.Member
import com.nothomealone.resources.Res
import com.nothomealone.resources.tasks_task_unknown_member
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.theme.memberColor
import org.jetbrains.compose.resources.stringResource

/** A member's name as the tasks show it; one no longer in the family says so. */
@Composable
internal fun memberName(
    memberId: String,
    members: Map<String, Member>,
): String = members[memberId]?.displayName ?: stringResource(Res.string.tasks_task_unknown_member)

/** Whom a task is given to, as their avatar in their colour. A member not loaded yet shows nothing. */
@Composable
internal fun AssigneeMark(
    assigneeId: String,
    members: Map<String, Member>,
    size: AvatarSize,
) {
    val member = members[assigneeId] ?: return
    Avatar(name = member.displayName, color = memberColor(member.colour), size = size, photoUrl = member.avatarUrl)
}
