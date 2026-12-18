package com.nothomealone.admin.member

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.maxLength
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import com.nothomealone.profile.BirthdaySheet
import com.nothomealone.profile.ColourField
import com.nothomealone.profile.CropScreen
import com.nothomealone.profile.CropState
import com.nothomealone.profile.DisplayNameField
import com.nothomealone.profile.PhotoSheet
import com.nothomealone.profile.ProfilePhoto
import com.nothomealone.profile.birthdayText
import com.nothomealone.profile.currentYear
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_fields_username
import com.nothomealone.resources.accounts_members_load_failed
import com.nothomealone.resources.accounts_profile_birthday_label
import com.nothomealone.resources.accounts_profile_mobile_birthday_not_set
import com.nothomealone.resources.accounts_profile_username_hint
import com.nothomealone.resources.accounts_username_taken
import com.nothomealone.resources.accounts_validation_username
import com.nothomealone.settings.signinmethods.ui.rememberHeldTextFieldState
import com.nothomealone.shoppinglist.ui.RefreshableLists
import com.nothomealone.states.ScreenState
import com.nothomealone.ui.components.Card
import com.nothomealone.ui.components.Field
import com.nothomealone.ui.components.Input
import com.nothomealone.ui.components.ListRow
import com.nothomealone.ui.components.ListRowChevron
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonCircle
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.NhaSpacing
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.stringResource

/**
 * Profile (design 14.4): the form of 4.1 for someone else, with their photo, display name, username, colour and
 * birthday. The photo changes at once, as on 4.1; the rest waits for "Save changes" in the top bar. Their email
 * and language stay their own.
 */
@Composable
internal fun ProfileTab(
    uiState: MemberUiState,
    actions: MemberActions,
) {
    val scope = rememberCoroutineScope()
    val photoSheet = rememberBottomSheetState()
    val birthdaySheet = rememberBottomSheetState()
    val year = currentYear()
    ScreenState(
        state = uiState.profile,
        errorTitle = stringResource(Res.string.accounts_members_load_failed),
        onRetry = actions.onRefresh,
        skeleton = { ProfileSkeleton() },
    ) { profile ->
        val saved = profile.member
        val form = uiState.profileForm ?: MemberProfileForm.of(saved)
        RefreshableLists(onRefresh = actions.onRefresh) {
            Column(
                modifier =
                    Modifier
                        .fillMaxSize()
                        .verticalScroll(rememberScrollState())
                        .windowInsetsPadding(WindowInsets.navigationBars.union(WindowInsets.ime))
                        .padding(NhaSpacing.space4)
                        .testTag("member-profile"),
                verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
            ) {
                ProfilePhoto(
                    name = form.displayName,
                    colour = form.colour,
                    photoUrl = saved.avatarUrl?.let { url -> uiState.serverOrigin?.let { it + url } },
                    pendingJpeg = uiState.pendingPhotoJpeg,
                    uploading = uiState.pendingPhoto?.uploading == true,
                    onClick = { scope.launch { photoSheet.show() } },
                    modifier = Modifier.align(Alignment.CenterHorizontally),
                )
                DisplayNameField(
                    displayName = form.displayName,
                    valid = form.displayNameValid,
                    onDisplayNameChange = actions.onDisplayNameChange,
                )
                UsernameField(form = form, onUsernameChange = actions.onUsernameChange)
                ColourField(colour = form.colour, onColourChange = actions.onColourChange)
                Card {
                    ListRow(
                        title = stringResource(Res.string.accounts_profile_birthday_label),
                        supportingText =
                            form.birthday?.let { birthdayText(it) } ?: stringResource(Res.string.accounts_profile_mobile_birthday_not_set),
                        trailing = { ListRowChevron() },
                        onClick = { scope.launch { birthdaySheet.show() } },
                        modifier = Modifier.testTag("member-birthday"),
                    )
                }
            }
        }
        BirthdaySheet(
            state = birthdaySheet,
            birthday = form.birthday,
            currentYear = year,
            onBirthdayChosen = actions.onBirthdayChange,
        )
    }
    PhotoSheet(
        state = photoSheet,
        hasPhoto = uiState.pendingPhotoJpeg != null || uiState.loadedProfile?.member?.avatarUrl != null,
        onTakePhoto = actions.onTakePhoto,
        onChooseFromGallery = actions.onChooseFromGallery,
        onRemovePhoto = actions.onRemovePhoto,
    )
}

/** The username, with the web's hint, and under it why it can't be saved: its form, or another member has it. */
@Composable
private fun UsernameField(
    form: MemberProfileForm,
    onUsernameChange: (String) -> Unit,
) {
    val username = rememberHeldTextFieldState(form.username, onUsernameChange)
    Field(
        label = stringResource(Res.string.accounts_fields_username),
        hint = stringResource(Res.string.accounts_profile_username_hint),
        error =
            when {
                !form.usernameValid -> stringResource(Res.string.accounts_validation_username)
                form.usernameTaken -> stringResource(Res.string.accounts_username_taken)
                else -> null
            },
    ) { control ->
        Input(
            state = username,
            field = control,
            inputTransformation = InputTransformation.maxLength(MemberProfileForm.USERNAME_MAX_LENGTH),
            keyboardOptions =
                KeyboardOptions(
                    capitalization = KeyboardCapitalization.None,
                    autoCorrectEnabled = false,
                    keyboardType = KeyboardType.Ascii,
                    imeAction = ImeAction.Done,
                ),
            modifier = Modifier.testTag("member-username"),
        )
    }
}

/** The crop screen of 4.3 over the page, while a picked photo is cropped. */
@Composable
internal fun MemberCropScreen(
    crop: CropState,
    actions: MemberActions,
) {
    CropScreen(crop = crop, onDone = actions.onCropDone, onCancel = actions.onCropCancelled)
}

@Composable
private fun ProfileSkeleton() {
    SkeletonGroup {
        Column(
            modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            SkeletonCircle(size = NhaSpacing.space24)
            repeat(FIELD_COUNT) { Skeleton(modifier = Modifier.fillMaxWidth().height(NhaSpacing.space12)) }
        }
    }
}

private const val FIELD_COUNT = 3
