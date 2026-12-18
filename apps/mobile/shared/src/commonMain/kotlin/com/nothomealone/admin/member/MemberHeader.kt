package com.nothomealone.admin.member

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.style.TextOverflow
import com.composeunstyled.Text
import com.nothomealone.admin.data.AdminMember
import com.nothomealone.admin.roleName
import com.nothomealone.members.MemberState
import com.nothomealone.profile.Birthday
import com.nothomealone.profile.birthdayText
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_admin
import com.nothomealone.resources.accounts_member_birthday_turning
import com.nothomealone.resources.accounts_member_username
import com.nothomealone.resources.accounts_members_state_disabled
import com.nothomealone.resources.accounts_members_state_setup_pending
import com.nothomealone.resources.accounts_profile_birthday_turns
import com.nothomealone.shell.memberColor
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.Badge
import com.nothomealone.ui.components.BadgeTone
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.datetime.LocalDate
import kotlinx.datetime.number
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/**
 * The member's picture, name, username and birthday with the age they turn, and their badges, as Members' row
 * has them (design 14.4). The picture is the server's, relative to [serverOrigin].
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun MemberHeader(
    member: AdminMember,
    serverOrigin: String?,
    today: LocalDate,
) {
    val colors = NhaTheme.colors
    Row(
        modifier = Modifier.fillMaxWidth().padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space3).testTag("member-header"),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Avatar(
            name = member.displayName,
            color = memberColor(member.colour),
            size = AvatarSize.Xl,
            photoUrl = member.avatarUrl?.let { url -> serverOrigin?.let { it + url } },
        )
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5)) {
            Text(
                text = member.displayName,
                style = NhaTheme.typography.sectionTitle,
                color = if (member.state == MemberState.Disabled) colors.mutedForeground else colors.foreground,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                text = details(member, today),
                style = NhaTheme.typography.bodySm,
                color = colors.mutedForeground,
            )
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
                verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1),
            ) {
                Badge(text = roleName(member.role))
                if (member.isAdmin) Badge(text = stringResource(Res.string.accounts_admin), tone = BadgeTone.Accent)
                when (member.state) {
                    MemberState.SetupPending -> {
                        Badge(text = stringResource(Res.string.accounts_members_state_setup_pending), tone = BadgeTone.Warning)
                    }

                    MemberState.Disabled -> {
                        Badge(text = stringResource(Res.string.accounts_members_state_disabled), tone = BadgeTone.Danger)
                    }

                    MemberState.Active, MemberState.Removed -> {}
                }
            }
        }
    }
}

/** "@jan · 3 Feb · Turns 13": the username, then the birthday, with the age they turn when the year is known. */
@Composable
private fun details(
    member: AdminMember,
    today: LocalDate,
): String {
    val username = stringResource(Res.string.accounts_member_username, member.username)
    val birthday = member.birthday ?: return username
    val date = birthdayText(birthday)
    val age = turningAge(birthday, today)
    val shownBirthday =
        if (age == null) {
            date
        } else {
            stringResource(
                Res.string.accounts_member_birthday_turning,
                date,
                pluralStringResource(Res.plurals.accounts_profile_birthday_turns, age, age),
            )
        }
    return "$username · $shownBirthday"
}

/**
 * The age [birthday] makes them next, today's included when it is today, as the web's `turningAge`; null without
 * a year, or before their first birthday.
 */
internal fun turningAge(
    birthday: Birthday,
    today: LocalDate,
): Int? {
    val year = birthday.year ?: return null
    val month = today.month.number
    val passed = month > birthday.month || (month == birthday.month && today.day > birthday.day)
    val age = today.year + (if (passed) 1 else 0) - year
    return age.takeIf { it >= 1 }
}
