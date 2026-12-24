package com.nothomealone.profile

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import com.nothomealone.calendar.view.zoneName
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_fields_username
import com.nothomealone.resources.accounts_profile_email_none
import com.nothomealone.resources.accounts_profile_language_family_default
import com.nothomealone.resources.accounts_profile_mobile_about_you
import com.nothomealone.resources.accounts_profile_mobile_birthday_not_set
import com.nothomealone.resources.accounts_profile_mobile_email_not_confirmed
import com.nothomealone.resources.accounts_profile_mobile_email_on_the_web
import com.nothomealone.resources.accounts_profile_mobile_language_and_time
import com.nothomealone.resources.accounts_profile_mobile_photo_and_colour_supporting
import com.nothomealone.resources.accounts_profile_mobile_sign_out_supporting
import com.nothomealone.resources.accounts_profile_mobile_signing_in
import com.nothomealone.resources.accounts_profile_time_zone_family_named
import com.nothomealone.resources.common_account_menu_sign_in_methods
import com.nothomealone.resources.common_sign_out
import com.nothomealone.resources.ic_at_sign
import com.nothomealone.resources.ic_key_round
import com.nothomealone.resources.ic_log_out
import com.nothomealone.settings.Setting
import com.nothomealone.settings.SettingsSection
import com.nothomealone.ui.components.Avatar
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.theme.memberColor
import org.jetbrains.compose.resources.stringResource

/** Profile's rows by section, each with what it is set to now. */
@Composable
internal fun profileSections(
    uiState: ProfileUiState,
    profile: Profile,
    actions: ProfileActions,
    onOpen: (ProfilePanel) -> Unit,
): List<SettingsSection> =
    listOf(
        SettingsSection(title = null, listOf(photoSetting(uiState, profile, onOpen))),
        SettingsSection(
            stringResource(Res.string.accounts_profile_mobile_about_you),
            listOf(
                panelSetting(ProfilePanel.Name, profile.displayName, onOpen),
                Setting(
                    text = stringResource(Res.string.accounts_fields_username),
                    icon = Res.drawable.ic_at_sign,
                    value = profile.username,
                ),
                panelSetting(
                    ProfilePanel.Birthday,
                    profile.birthday?.let { birthdayText(it) } ?: stringResource(Res.string.accounts_profile_mobile_birthday_not_set),
                    onOpen,
                ),
                emailSetting(profile, actions, onOpen),
            ),
        ),
        SettingsSection(
            stringResource(Res.string.accounts_profile_mobile_language_and_time),
            listOf(
                panelSetting(
                    ProfilePanel.Language,
                    profile.language?.let { languageName(it) } ?: stringResource(Res.string.accounts_profile_language_family_default),
                    onOpen,
                ),
                panelSetting(
                    ProfilePanel.TimeZone,
                    profile.timeZone?.let(::zoneName)
                        ?: stringResource(Res.string.accounts_profile_time_zone_family_named, zoneName(profile.familyTimeZone)),
                    onOpen,
                ),
            ),
        ),
        SettingsSection(
            stringResource(Res.string.accounts_profile_mobile_signing_in),
            listOf(
                Setting(
                    text = stringResource(Res.string.common_account_menu_sign_in_methods),
                    icon = Res.drawable.ic_key_round,
                    onOpen = actions.onOpenSignInMethods,
                ),
                Setting(
                    text = stringResource(Res.string.common_sign_out),
                    icon = Res.drawable.ic_log_out,
                    supporting = stringResource(Res.string.accounts_profile_mobile_sign_out_supporting),
                    pushes = false,
                    onOpen = actions.onSignOut,
                ),
            ),
        ),
    )

@Composable
private fun panelSetting(
    panel: ProfilePanel,
    value: String,
    onOpen: (ProfilePanel) -> Unit,
): Setting = Setting(text = stringResource(panel.title), icon = panel.icon, value = value, onOpen = { onOpen(panel) })

@Composable
private fun photoSetting(
    uiState: ProfileUiState,
    profile: Profile,
    onOpen: (ProfilePanel) -> Unit,
): Setting =
    Setting(
        text = stringResource(ProfilePanel.Photo.title),
        icon = ProfilePanel.Photo.icon,
        supporting = stringResource(Res.string.accounts_profile_mobile_photo_and_colour_supporting),
        lead = { OwnAvatar(uiState, profile, colour = uiState.colour) },
        onOpen = { onOpen(ProfilePanel.Photo) },
    )

/** An address waiting to be confirmed is confirmed here; everything else about the email is on the web. */
@Composable
private fun emailSetting(
    profile: Profile,
    actions: ProfileActions,
    onOpen: (ProfilePanel) -> Unit,
): Setting {
    val title = stringResource(ProfilePanel.Email.title)
    val pending = profile.pendingEmail
    return if (pending != null) {
        Setting(
            text = title,
            icon = ProfilePanel.Email.icon,
            supporting = stringResource(Res.string.accounts_profile_mobile_email_not_confirmed, pending.address),
            onOpen = { onOpen(ProfilePanel.Email) },
        )
    } else {
        Setting(
            text = title,
            icon = ProfilePanel.Email.icon,
            supporting = profile.email ?: stringResource(Res.string.accounts_profile_email_none),
            value = stringResource(Res.string.accounts_profile_mobile_email_on_the_web),
            opensWeb = true,
            onOpen = actions.onOpenOnWeb,
        )
    }
}

/** The member's photo, the new one from the moment it is cropped, or their initials in [colour]; the words beside it say whose. */
@Composable
internal fun OwnAvatar(
    uiState: ProfileUiState,
    profile: Profile,
    colour: String,
    size: AvatarSize = AvatarSize.Md,
) = Avatar(
    name = profile.displayName,
    color = memberColor(colour),
    size = size,
    photoUrl = uiState.avatarPhotoUrl,
    newPhoto = uiState.pendingPhoto,
    modifier = Modifier.clearAndSetSemantics {},
)
