package com.nothomealone.admin.member

import androidx.compose.foundation.ScrollState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.MutableState
import com.nothomealone.admin.data.AdminMember
import com.nothomealone.profile.Birthday
import com.nothomealone.profile.ColourChoice
import com.nothomealone.profile.birthdayPanel
import com.nothomealone.profile.birthdayText
import com.nothomealone.profile.colourPanel
import com.nothomealone.profile.photoPanel
import com.nothomealone.profile.removePhotoPanel
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_fields_username
import com.nothomealone.resources.accounts_member_mobile_birthday_hint
import com.nothomealone.resources.accounts_member_mobile_colour
import com.nothomealone.resources.accounts_member_mobile_edit
import com.nothomealone.resources.accounts_member_mobile_photo_about
import com.nothomealone.resources.accounts_member_mobile_photo_of
import com.nothomealone.resources.accounts_member_mobile_remove_photo_text
import com.nothomealone.resources.accounts_member_mobile_remove_photo_title
import com.nothomealone.resources.accounts_member_mobile_save
import com.nothomealone.resources.accounts_member_mobile_set_birthday
import com.nothomealone.resources.accounts_members_mobile_for_signing_in
import com.nothomealone.resources.accounts_members_mobile_name
import com.nothomealone.resources.accounts_profile_birthday_label
import com.nothomealone.resources.accounts_profile_mobile_birthday_not_set
import com.nothomealone.resources.accounts_username_taken
import com.nothomealone.resources.accounts_validation_display_name
import com.nothomealone.resources.accounts_validation_username
import com.nothomealone.resources.ic_cake
import com.nothomealone.settings.PhoneClock
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.LineField
import com.nothomealone.ui.components.LineFieldKind
import com.nothomealone.ui.components.PanelError
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelNameField
import com.nothomealone.ui.components.ValueRow
import com.nothomealone.ui.components.rememberHeldTextFieldState
import org.jetbrains.compose.resources.stringResource

/** The member's name, username, birthday and colour, saved together. What is wrong shows under its field. */
@Composable
internal fun editMemberPanel(
    form: MemberProfileForm,
    member: AdminMember,
    scroll: ScrollState,
    actions: MemberActions,
    onOpen: (MemberPanel) -> Unit,
): DockPanel =
    DockPanel(
        key = "edit-member",
        title = stringResource(Res.string.accounts_member_mobile_edit, member.displayName),
        onClose = actions.onEditDismissed,
        hasUnsavedChanges = form.differsFrom(member) && !form.saving,
        scroll = scroll,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.accounts_member_mobile_save, member.displayName),
                onClick = actions.onSaveProfile,
                enabled = form.valid,
                busy = form.saving,
            )
        },
    ) {
        val onChange = actions.onProfileChanged
        PanelNameField(
            state = rememberHeldTextFieldState(form.displayName) { text -> onChange { it.copy(displayName = text) } },
            placeholder = stringResource(Res.string.accounts_members_mobile_name),
            maxLength = MemberProfileForm.DISPLAY_NAME_MAX_LENGTH,
        )
        if (!form.displayNameValid) PanelError(stringResource(Res.string.accounts_validation_display_name))
        val username = stringResource(Res.string.accounts_fields_username)
        PanelLabel(username, value = stringResource(Res.string.accounts_members_mobile_for_signing_in))
        LineField(
            state = rememberHeldTextFieldState(form.username) { text -> onChange { it.copy(username = text) } },
            label = username,
            kind = LineFieldKind.Code,
            error =
                when {
                    !form.usernameValid -> stringResource(Res.string.accounts_validation_username)
                    form.usernameTaken -> stringResource(Res.string.accounts_username_taken)
                    else -> null
                },
            maxLength = MemberProfileForm.USERNAME_MAX_LENGTH,
            enabled = !form.saving,
            onDone = actions.onSaveProfile,
        )
        ValueRow(
            label = stringResource(Res.string.accounts_profile_birthday_label),
            icon = Res.drawable.ic_cake,
            values = listOf(form.birthday?.let { birthdayText(it) } ?: stringResource(Res.string.accounts_profile_mobile_birthday_not_set)),
            onClick = { onOpen(MemberPanel.Birthday) },
            enabled = !form.saving,
        )
        ColourChoice(
            label = stringResource(Res.string.accounts_member_mobile_colour),
            colour = form.colour,
            onPick = { colour -> onChange { it.copy(colour = colour) } },
            onCustom = { onOpen(MemberPanel.Colour) },
        )
    }

@Composable
internal fun memberBirthdayPanel(
    form: MemberProfileForm,
    clock: PhoneClock,
    actions: MemberActions,
    onClose: () -> Unit,
): DockPanel =
    birthdayPanel(
        birthday = form.birthday,
        currentYear = clock.today.year,
        save = stringResource(Res.string.accounts_member_mobile_set_birthday),
        hint = stringResource(Res.string.accounts_member_mobile_birthday_hint, form.displayName),
        onSave = { birthday ->
            actions.onProfileChanged { it.copy(birthday = birthday) }
            onClose()
        },
        onClose = onClose,
        asksToDiscard = false,
    )

@Composable
internal fun memberColourPanel(
    uiState: MemberUiState,
    member: AdminMember,
    form: MemberProfileForm,
    actions: MemberActions,
    onClose: () -> Unit,
): DockPanel =
    colourPanel(
        colour = form.colour,
        onColourChosen = { colour -> actions.onProfileChanged { it.copy(colour = colour) } },
        onClose = onClose,
    ) { MemberAvatar(uiState, member, colour = it, size = AvatarSize.Lg) }

@Composable
internal fun memberPhotoPanel(
    uiState: MemberUiState,
    member: AdminMember,
    actions: MemberActions,
    open: MutableState<MemberPanel?>,
): DockPanel =
    photoPanel(
        title = stringResource(Res.string.accounts_member_mobile_photo_of, member.displayName),
        about = stringResource(Res.string.accounts_member_mobile_photo_about),
        hasPhoto = uiState.hasPhoto,
        onTake = actions.onTakePhoto,
        onChoose = actions.onChoosePhoto,
        onRemove = { open.value = MemberPanel.RemovePhoto },
        onClose = { open.value = null },
        avatar = { MemberAvatar(uiState, member, size = AvatarSize.Lg) },
    )

@Composable
internal fun removeMemberPhotoPanel(
    name: String,
    actions: MemberActions,
    open: MutableState<MemberPanel?>,
): DockPanel =
    removePhotoPanel(
        title = stringResource(Res.string.accounts_member_mobile_remove_photo_title, name),
        text = stringResource(Res.string.accounts_member_mobile_remove_photo_text),
        onRemove = {
            open.value = null
            actions.onRemovePhoto()
        },
        onClose = { open.value = MemberPanel.Photo },
    )
