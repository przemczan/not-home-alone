package com.nothomealone.admin.member

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import com.nothomealone.admin.data.AdminMember
import com.nothomealone.admin.roleName
import com.nothomealone.members.MemberState
import com.nothomealone.profile.Birthday
import com.nothomealone.profile.birthdayText
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_member_mobile_cant_sign_in
import com.nothomealone.resources.accounts_member_mobile_getting
import com.nothomealone.resources.accounts_member_mobile_saving
import com.nothomealone.resources.accounts_member_mobile_setup_pending
import com.nothomealone.resources.accounts_member_mobile_turns
import com.nothomealone.resources.accounts_members_mobile_admin
import com.nothomealone.resources.accounts_profile_mobile_uploading_photo
import com.nothomealone.settings.PhoneClock
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.loadedStatus
import com.nothomealone.ui.theme.memberColor
import kotlinx.datetime.LocalDate
import kotlinx.datetime.number
import org.jetbrains.compose.resources.pluralStringResource
import org.jetbrains.compose.resources.stringResource

/** The status line: a change on its way, else who the member is, "Child · turns 9 on 26 December", or that they can't sign in. */
@Composable
internal fun memberStatus(
    uiState: MemberUiState,
    clock: PhoneClock,
): ScreenStatus =
    when {
        uiState.pendingPhoto?.uploading == true -> {
            ScreenStatus(stringResource(Res.string.accounts_profile_mobile_uploading_photo))
        }

        uiState.working.isNotEmpty() -> {
            ScreenStatus(stringResource(Res.string.accounts_member_mobile_saving))
        }

        else -> {
            loadedStatus(uiState.loaded, uiState.offline, clock.zone, Res.string.accounts_member_mobile_getting) {
                ScreenStatus(uiState.loadedMember?.let { aboutMember(it, clock.today) }.orEmpty())
            }
        }
    }

@Composable
private fun aboutMember(
    member: AdminMember,
    today: LocalDate,
): String =
    if (member.state == MemberState.Disabled) {
        stringResource(Res.string.accounts_member_mobile_cant_sign_in)
    } else {
        listOfNotNull(
            roleName(member.role),
            if (member.isAdmin) stringResource(Res.string.accounts_members_mobile_admin) else null,
            if (member.state == MemberState.SetupPending) stringResource(Res.string.accounts_member_mobile_setup_pending) else null,
            member.birthday?.let { turnsText(it, today) },
        ).joinToString(" · ")
    }

/** The age the next birthday makes them, and when; null when that isn't known. */
@Composable
private fun turnsText(
    birthday: Birthday,
    today: LocalDate,
): String? =
    turningAge(birthday, today)?.let { age ->
        pluralStringResource(Res.plurals.accounts_member_mobile_turns, age, age, birthdayText(birthday.copy(year = null)))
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

/** The member's photo, the new one from the moment it is cropped, or their initials in [colour]; the words beside it say whose. */
@Composable
internal fun MemberAvatar(
    uiState: MemberUiState,
    member: AdminMember,
    colour: String = member.colour,
    size: AvatarSize = AvatarSize.Md,
) = Avatar(
    name = member.displayName,
    color = memberColor(colour),
    size = size,
    photoUrl = member.avatarUrl,
    newPhoto = uiState.pendingPhotoJpeg,
    modifier = Modifier.clearAndSetSemantics {},
)
