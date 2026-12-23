package com.nothomealone.profile

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import com.nothomealone.auth.MemberRole
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_profile_delete_account_confirm
import com.nothomealone.resources.accounts_profile_delete_account_confirm_body
import com.nothomealone.resources.accounts_profile_delete_account_confirm_title
import com.nothomealone.resources.accounts_profile_email_none
import com.nothomealone.resources.accounts_profile_email_pending_link_open
import com.nothomealone.resources.accounts_profile_email_pending_no_link
import com.nothomealone.resources.accounts_profile_email_send_again
import com.nothomealone.resources.accounts_profile_email_unavailable
import com.nothomealone.resources.accounts_profile_language_family_default
import com.nothomealone.resources.accounts_profile_mobile_birthday_delete
import com.nothomealone.resources.accounts_profile_mobile_birthday_hint
import com.nothomealone.resources.accounts_profile_mobile_birthday_update
import com.nothomealone.resources.accounts_profile_mobile_choose_photo
import com.nothomealone.resources.accounts_profile_mobile_email_change_on_web
import com.nothomealone.resources.accounts_profile_mobile_email_send_link
import com.nothomealone.resources.accounts_profile_mobile_language_hint
import com.nothomealone.resources.accounts_profile_mobile_name_save
import com.nothomealone.resources.accounts_profile_mobile_open_on_web
import com.nothomealone.resources.accounts_profile_mobile_photo_and_colour_about
import com.nothomealone.resources.accounts_profile_mobile_photo_and_colour_supporting
import com.nothomealone.resources.accounts_profile_mobile_remove_photo_text
import com.nothomealone.resources.accounts_profile_mobile_remove_photo_title
import com.nothomealone.resources.accounts_profile_mobile_take_photo
import com.nothomealone.resources.accounts_profile_mobile_your_colour
import com.nothomealone.resources.accounts_settings_mobile_date_and_time
import com.nothomealone.resources.accounts_validation_display_name
import com.nothomealone.resources.common_colours_hex
import com.nothomealone.resources.common_colours_hex_invalid
import com.nothomealone.resources.common_colours_picker_apply
import com.nothomealone.resources.common_sign_out
import com.nothomealone.resources.ic_camera
import com.nothomealone.resources.ic_external_link
import com.nothomealone.resources.ic_house
import com.nothomealone.resources.ic_image
import com.nothomealone.resources.ic_languages
import com.nothomealone.resources.ic_log_out
import com.nothomealone.resources.ic_mail
import com.nothomealone.resources.ic_palette
import com.nothomealone.settings.PhoneClock
import com.nothomealone.settings.dayText
import com.nothomealone.shell.memberColor
import com.nothomealone.shell.signout.signOutPanel
import com.nothomealone.states.clockTime
import com.nothomealone.time.familyTimeZoneOf
import com.nothomealone.ui.components.AvatarSize
import com.nothomealone.ui.components.CalloutRow
import com.nothomealone.ui.components.ColourTile
import com.nothomealone.ui.components.ColourTiles
import com.nothomealone.ui.components.DesignLook
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockChoice
import com.nothomealone.ui.components.DockPanel
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.LeadTile
import com.nothomealone.ui.components.LineField
import com.nothomealone.ui.components.LineFieldKind
import com.nothomealone.ui.components.OptionRow
import com.nothomealone.ui.components.PanelHint
import com.nothomealone.ui.components.PanelLabel
import com.nothomealone.ui.components.PanelTitle
import com.nothomealone.ui.components.PickRow
import com.nothomealone.ui.components.questionPanel
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.Rgb
import com.nothomealone.ui.theme.toRgb
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Instant

/** What is open from Profile's dock: signing out's question first, then [open], once the [profile] it shows has loaded. */
@Composable
internal fun profilePanel(
    uiState: ProfileUiState,
    profile: Profile?,
    actions: ProfileActions,
    open: MutableState<ProfilePanel?>,
    clock: ProfileClock,
): DockPanel? {
    val onClose = { open.value = null }
    uiState.signOut?.let { return signOutPanel(it, onConfirm = actions.onConfirmSignOut, onCancel = actions.onCancelSignOut) }
    if (open.value == ProfilePanel.Options) return optionsPanel(profile, actions, open)
    if (profile == null) return null
    return when (open.value) {
        ProfilePanel.Options, null -> null
        ProfilePanel.Photo -> photoPanel(uiState, profile, actions, open)
        ProfilePanel.RemovePhoto -> removePhotoPanel(actions.onRemovePhoto, open)
        ProfilePanel.Colour -> colourPanel(uiState, profile, actions.onColourChosen, onClose = { open.value = ProfilePanel.Photo })
        ProfilePanel.Name -> namePanel(profile.displayName, uiState.progress.saving, actions.onSaveName, onClose)
        ProfilePanel.Birthday -> birthdayPanel(profile.birthday, uiState.progress.saving, clock, actions.onSaveBirthday, onClose)
        ProfilePanel.Email -> emailPanel(profile, uiState.progress.sendingConfirmation, actions, clock, onClose)
        ProfilePanel.Language -> languagePanel(profile.language, actions.onLanguageChosen, onClose)
        ProfilePanel.TimeZone -> ownTimeZonePanel(profile, clock, actions.onTimeZoneChosen, onClose)
        ProfilePanel.DeleteAccount -> deleteAccountPanel(uiState.progress.deletingAccount, actions.onDeleteAccount, onClose)
    }
}

/** A Child's account is their Parents' to delete. While the profile hasn't loaded, its row to sign out is here. */
@Composable
private fun optionsPanel(
    profile: Profile?,
    actions: ProfileActions,
    open: MutableState<ProfilePanel?>,
): DockPanel {
    val title = stringResource(ProfilePanel.Options.title)
    val thenClose = { act: () -> Unit ->
        open.value = null
        act()
    }
    return DockPanel(key = ProfilePanel.Options, title = title, onClose = { open.value = null }) {
        PanelTitle(title)
        OptionRow(
            text = stringResource(Res.string.accounts_profile_mobile_open_on_web),
            icon = Res.drawable.ic_external_link,
            onClick = { thenClose(actions.onOpenOnWeb) },
        )
        if (profile == null) {
            OptionRow(
                text = stringResource(Res.string.common_sign_out),
                icon = Res.drawable.ic_log_out,
                onClick = { thenClose(actions.onSignOut) },
            )
        }
        if (profile?.role == MemberRole.Parent) {
            OptionRow(
                text = stringResource(ProfilePanel.DeleteAccount.title),
                icon = ProfilePanel.DeleteAccount.icon,
                destructive = true,
                onClick = { open.value = ProfilePanel.DeleteAccount },
            )
        }
    }
}

/** A new photo goes on to the crop; a colour is saved as it is picked, so the panel stays to compare them. */
@Composable
private fun photoPanel(
    uiState: ProfileUiState,
    profile: Profile,
    actions: ProfileActions,
    open: MutableState<ProfilePanel?>,
): DockPanel {
    val title = stringResource(ProfilePanel.Photo.title)
    val thenClose = { act: () -> Unit ->
        open.value = null
        act()
    }
    return DockPanel(key = ProfilePanel.Photo, title = title, onClose = { open.value = null }) {
        PanelTitle(
            title = title,
            supporting = stringResource(Res.string.accounts_profile_mobile_photo_and_colour_about),
            trailing = { OwnAvatar(uiState, profile, colour = uiState.colour, size = AvatarSize.Lg) },
        )
        OptionRow(
            text = stringResource(Res.string.accounts_profile_mobile_take_photo),
            icon = Res.drawable.ic_camera,
            onClick = { thenClose(actions.onTakePhoto) },
        )
        OptionRow(
            text = stringResource(Res.string.accounts_profile_mobile_choose_photo),
            icon = Res.drawable.ic_image,
            onClick = { thenClose(actions.onChoosePhoto) },
        )
        if (uiState.hasPhoto) {
            OptionRow(
                text = stringResource(ProfilePanel.RemovePhoto.title),
                icon = ProfilePanel.RemovePhoto.icon,
                destructive = true,
                onClick = { open.value = ProfilePanel.RemovePhoto },
            )
        }
        PanelLabel(stringResource(Res.string.accounts_profile_mobile_your_colour))
        ColourTiles(
            memberColours.map { name ->
                ColourTile(
                    label = stringResource(colourName(name)),
                    colour = memberColor(name).color,
                    selected = name == uiState.colour,
                ) { actions.onColourChosen(name) }
            },
        )
        OptionRow(
            text = stringResource(ProfilePanel.Colour.title),
            icon = Res.drawable.ic_palette,
            value = uiState.colour.takeIf { Rgb.parse(it) != null },
            onClick = { open.value = ProfilePanel.Colour },
        )
    }
}

@Composable
private fun removePhotoPanel(
    onRemove: () -> Unit,
    open: MutableState<ProfilePanel?>,
): DockPanel =
    questionPanel(
        key = ProfilePanel.RemovePhoto,
        title = stringResource(Res.string.accounts_profile_mobile_remove_photo_title),
        text = stringResource(Res.string.accounts_profile_mobile_remove_photo_text),
        act = stringResource(ProfilePanel.RemovePhoto.title),
        onAct = {
            open.value = null
            onRemove()
        },
        onClose = { open.value = ProfilePanel.Photo },
    )

/** Any other colour, from the one now: on the square and the slider, or by its code. Back returns to the photo and colour. */
@Composable
private fun colourPanel(
    uiState: ProfileUiState,
    profile: Profile,
    onColourChosen: (String) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(ProfilePanel.Colour.title)
    // Fixed as it opens: a pick before it that couldn't be saved goes back without taking this one along.
    val start = remember { uiState.colour }
    val picker = rememberColourPickerState(memberColor(start).color.toRgb())
    val typed = picker.typed
    val use = {
        if (typed != null) {
            onColourChosen(typed)
            onClose()
        }
    }
    return DockPanel(
        key = ProfilePanel.Colour,
        title = title,
        onClose = onClose,
        row = {
            DockButtonRow(text = stringResource(Res.string.common_colours_picker_apply), onClick = use, enabled = typed != null)
        },
    ) {
        PanelTitle(title, trailing = { OwnAvatar(uiState, profile, colour = picker.colour.toHex(), size = AvatarSize.Lg) })
        Column(
            modifier = Modifier.padding(horizontal = DesignLook.sidePadding).padding(bottom = NhaSpacing.space3),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3),
        ) { ColourArea(picker) }
        LineField(
            state = picker.code,
            label = stringResource(Res.string.common_colours_hex),
            kind = LineFieldKind.Code,
            error = if (typed == null) stringResource(Res.string.common_colours_hex_invalid) else null,
            maxLength = CODE_MAX_LENGTH,
            onDone = use,
        )
    }
}

/** The name, saved with the wide button; the screen closes the panel once it is. Closing with changes asks first. */
@Composable
private fun namePanel(
    saved: String,
    saving: Boolean,
    onSave: (String) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(ProfilePanel.Name.title)
    val input = rememberTextFieldState(saved)
    val typed = input.text.toString()
    val valid = ProfileUiState.isValidDisplayName(typed)
    val changed = typed.trim() != saved
    val save = {
        when {
            !changed -> onClose()
            valid && !saving -> onSave(typed)
        }
    }
    return DockPanel(
        key = ProfilePanel.Name,
        title = title,
        onClose = onClose,
        hasUnsavedChanges = changed,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.accounts_profile_mobile_name_save),
                onClick = save,
                enabled = valid,
                busy = saving,
            )
        },
    ) {
        PanelTitle(title, supporting = stringResource(Res.string.accounts_profile_mobile_photo_and_colour_supporting))
        LineField(
            state = input,
            label = title,
            kind = LineFieldKind.Name,
            error = if (valid) null else stringResource(Res.string.accounts_validation_display_name),
            maxLength = ProfileUiState.DISPLAY_NAME_MAX_LENGTH,
            focusOnOpen = true,
            enabled = !saving,
            onDone = save,
        )
    }
}

/** The birthday on three wheels, whose year may be left out. Saving and removing close the panel once they are done. */
@Composable
private fun birthdayPanel(
    saved: Birthday?,
    saving: Boolean,
    clock: ProfileClock,
    onSave: (Birthday?) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(ProfilePanel.Birthday.title)
    val start = saved ?: Birthday(day = 1, month = 1)
    var chosen by remember(saved) { mutableStateOf(start) }
    val remove = DockChoice(stringResource(Res.string.accounts_profile_mobile_birthday_delete)) { onSave(null) }
    return DockPanel(
        key = ProfilePanel.Birthday,
        title = title,
        onClose = onClose,
        hasUnsavedChanges = chosen != start,
        row = {
            DockButtonRow(
                text = stringResource(Res.string.accounts_profile_mobile_birthday_update),
                onClick = { if (chosen == saved) onClose() else onSave(chosen) },
                busy = saving,
                choices = listOfNotNull(remove.takeIf { saved != null }),
            )
        },
    ) {
        PanelTitle(title)
        BirthdayWheels(
            day = chosen.day,
            month = chosen.month,
            year = chosen.year ?: NO_YEAR,
            currentYear = clock.now.toLocalDateTime(clock.zone).year,
            onChange = { day, month, picked ->
                val year = picked.takeIf { it != NO_YEAR }
                chosen = Birthday(day.coerceAtMost(daysInMonth(month, year)), month, year)
            },
            enabled = !saving,
        )
        PanelHint(stringResource(Res.string.accounts_profile_mobile_birthday_hint))
    }
}

/**
 * The address waiting to be confirmed (accounts-and-access 0027), and the button that sends its link, or again once one
 * went; without a mail server it says an admin must set one up. Changing the address is on the web.
 */
@Composable
private fun emailPanel(
    profile: Profile,
    sending: Boolean,
    actions: ProfileActions,
    clock: ProfileClock,
    onClose: () -> Unit,
): DockPanel? {
    val pending = profile.pendingEmail ?: return null
    val title = stringResource(ProfilePanel.Email.title)
    val send =
        if (pending.linkExpiresAt == null) {
            Res.string.accounts_profile_mobile_email_send_link
        } else {
            Res.string.accounts_profile_email_send_again
        }
    val change =
        DockChoice(stringResource(Res.string.accounts_profile_mobile_email_change_on_web)) {
            onClose()
            actions.onOpenOnWeb()
        }
    return DockPanel(
        key = ProfilePanel.Email,
        title = title,
        onClose = onClose,
        row = {
            DockButtonRow(
                text = stringResource(send),
                onClick = actions.onConfirmEmail,
                enabled = profile.emailConfirmationAvailable,
                busy = sending,
                choices = listOf(change),
            )
        },
    ) {
        PanelTitle(title, supporting = profile.email ?: stringResource(Res.string.accounts_profile_email_none))
        CalloutRow(
            title = pending.address,
            text =
                pending.linkExpiresAt?.let {
                    stringResource(Res.string.accounts_profile_email_pending_link_open, linkExpiry(it, clock.now, zoneOf(profile)))
                } ?: stringResource(Res.string.accounts_profile_email_pending_no_link),
        ) { Icon(icon = Res.drawable.ic_mail, contentDescription = null) }
        if (!profile.emailConfirmationAvailable) PanelHint(stringResource(Res.string.accounts_profile_email_unavailable))
    }
}

/** Until when the last link works, as "14 December, 21:10" where the member is, with the year when it isn't this one. */
@Composable
private fun linkExpiry(
    expiresAt: Instant,
    now: Instant,
    timeZone: TimeZone,
): String {
    val day = dayText(expiresAt, PhoneClock(timeZone, today = now.toLocalDateTime(timeZone).date))
    return stringResource(Res.string.accounts_settings_mobile_date_and_time, day, clockTime(expiresAt, timeZone))
}

/** The zone the profile says the member is in: their own, else the family's. */
private fun zoneOf(profile: Profile): TimeZone = familyTimeZoneOf(profile.timeZone ?: profile.familyTimeZone)

/** The family's language, then each a profile can be in; a pick is saved at once and closes the panel. */
@Composable
private fun languagePanel(
    language: String?,
    onLanguageChosen: (String?) -> Unit,
    onClose: () -> Unit,
): DockPanel {
    val title = stringResource(ProfilePanel.Language.title)
    val pick = { picked: String? ->
        if (picked != language) onLanguageChosen(picked)
        onClose()
    }
    return DockPanel(key = ProfilePanel.Language, title = title, onClose = onClose) {
        PanelTitle(title)
        PickRow(
            text = stringResource(Res.string.accounts_profile_language_family_default),
            picked = language == null,
            onPick = { pick(null) },
            lead = { LeadTile(Res.drawable.ic_house) },
        )
        ProfileLanguages.forEach { own ->
            PickRow(
                text = languageName(own),
                picked = own == language,
                onPick = { pick(own) },
                lead = { LeadTile(Res.drawable.ic_languages) },
            )
        }
        PanelHint(stringResource(Res.string.accounts_profile_mobile_language_hint))
    }
}

@Composable
private fun deleteAccountPanel(
    deleting: Boolean,
    onDelete: () -> Unit,
    onClose: () -> Unit,
): DockPanel =
    questionPanel(
        key = ProfilePanel.DeleteAccount,
        title = stringResource(Res.string.accounts_profile_delete_account_confirm_title),
        text = stringResource(Res.string.accounts_profile_delete_account_confirm_body),
        act = stringResource(Res.string.accounts_profile_delete_account_confirm),
        onAct = onDelete,
        onClose = onClose,
        busy = deleting,
    )

/** The languages a profile can be in, as the web offers them. */
private val ProfileLanguages: List<String> = listOf("en", "pl")
