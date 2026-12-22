package com.nothomealone.profile

import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.compose.NavigationEventHandler
import androidx.navigationevent.compose.rememberNavigationEventState
import com.composeunstyled.Text
import com.composeunstyled.UnstyledButton
import com.nothomealone.data.cache.LoadState
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_profile_load_failed
import com.nothomealone.resources.accounts_profile_mobile_discard
import com.nothomealone.resources.accounts_profile_mobile_discard_body
import com.nothomealone.resources.accounts_profile_mobile_discard_title
import com.nothomealone.resources.accounts_profile_mobile_keep_editing
import com.nothomealone.resources.accounts_profile_save
import com.nothomealone.resources.common_account_menu_profile
import com.nothomealone.resources.common_sign_out
import com.nothomealone.resources.ic_log_out
import com.nothomealone.states.ScreenState
import com.nothomealone.ui.components.CropRect
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogAction
import com.nothomealone.ui.components.Icon
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonCircle
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.components.rememberBottomSheetState
import com.nothomealone.ui.theme.MinimumTouchTarget
import com.nothomealone.ui.theme.NhaFontWeight
import com.nothomealone.ui.theme.NhaRadius
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import com.nothomealone.ui.theme.nhaFocusRing
import kotlinx.coroutines.launch
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Clock

/**
 * What the profile's controls do: [ProfileScreen] wires them to the ViewModel and the navigator; tests
 * pass only those they follow.
 */
internal class ProfileActions(
    /** Leaves the screen, once nothing unsaved is left or the member discarded it. */
    val onBack: () -> Unit = {},
    val onRetry: suspend () -> Unit = {},
    val onSave: () -> Unit = {},
    val onDiscard: () -> Unit = {},
    val onDisplayNameChange: (String) -> Unit = {},
    val onColourChange: (String) -> Unit = {},
    val onTakePhoto: () -> Unit = {},
    val onChooseFromGallery: () -> Unit = {},
    val onRemovePhoto: () -> Unit = {},
    val onCropDone: (crop: CropRect, quarterTurns: Int) -> Unit = { _, _ -> },
    val onCropCancelled: () -> Unit = {},
    val onConfirmEmail: () -> Unit = {},
    val onOpenEmailOnWeb: () -> Unit = {},
    val onLanguageChosen: (String?) -> Unit = {},
    val onTimeZoneChosen: (String?) -> Unit = {},
    val onBirthdayChosen: (Birthday?) -> Unit = {},
    val onOpenDeleteAccount: () -> Unit = {},
    val onSignOut: () -> Unit = {},
    val onConfirmSignOut: () -> Unit = {},
    val onCancelSignOut: () -> Unit = {},
)

/**
 * The profile as drawn from [uiState] (designs 4.1–4.4): the top bar with "Save changes", the photo, name,
 * colour and the rows that open their sheets, the web links and Sign out; the dialogs; and the crop screen
 * over it all while a photo is being cropped. Back with unsaved changes asks to discard them first.
 */
@Composable
internal fun ProfileContent(
    uiState: ProfileUiState,
    actions: ProfileActions,
    snackbar: SnackbarHostState,
    modifier: Modifier = Modifier,
    currentYear: Int = currentYear(),
) {
    val scope = rememberCoroutineScope()
    val photoSheet = rememberBottomSheetState()
    val languageSheet = rememberBottomSheetState()
    val timeZoneSheet = rememberBottomSheetState(fullHeight = true)
    val birthdaySheet = rememberBottomSheetState()
    var emailDialogShown by remember { mutableStateOf(false) }
    val sending = uiState.progress.sendingConfirmation
    var discardDialogShown by remember { mutableStateOf(false) }
    val cropping = uiState.progress.crop != null

    fun back() {
        if (uiState.hasUnsavedChanges) discardDialogShown = true else actions.onBack()
    }

    // The link's notice is a snackbar, which the dialog would cover: it closes once the link is sent, or not.
    var sendingSeen by remember { mutableStateOf(false) }
    LaunchedEffect(sending) {
        if (sending) {
            sendingSeen = true
        } else if (sendingSeen) {
            sendingSeen = false
            emailDialogShown = false
        }
    }

    // Without unsaved changes the back stack takes Back itself, with its predictive animation.
    NavigationEventHandler(
        state = rememberNavigationEventState(NavigationEventInfo.None),
        isBackEnabled = uiState.hasUnsavedChanges,
        onBackCompleted = { discardDialogShown = true },
    )

    Box(modifier = modifier.fillMaxSize()) {
        Column(
            modifier =
                Modifier
                    .fillMaxSize()
                    .background(NhaTheme.colors.background)
                    // The crop screen covers the profile: screen readers shouldn't reach under it.
                    .then(if (cropping) Modifier.clearAndSetSemantics {} else Modifier),
        ) {
            TopBar(
                title = stringResource(Res.string.common_account_menu_profile),
                navigation = { TopBarBackButton(onClick = ::back) },
                actions = {
                    TextAction(
                        stringResource(Res.string.accounts_profile_save),
                        enabled = uiState.canSave,
                        onClick = actions.onSave,
                    )
                },
                modifier = Modifier.fillMaxWidth(),
            )
            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                Column(modifier = Modifier.fillMaxSize()) {
                    Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                        ScreenState(
                            state = uiState.profile,
                            errorTitle = stringResource(Res.string.accounts_profile_load_failed),
                            onRetry = actions.onRetry,
                            skeleton = { ProfileSkeleton() },
                        ) { profile ->
                            ProfileForm(
                                uiState = uiState,
                                profile = profile,
                                actions = actions,
                                onChangePhoto = { scope.launch { photoSheet.show() } },
                                onOpenEmail = { emailDialogShown = true },
                                onOpenLanguage = { scope.launch { languageSheet.show() } },
                                onOpenTimeZone = { scope.launch { timeZoneSheet.show() } },
                                onOpenBirthday = { scope.launch { birthdaySheet.show() } },
                            )
                        }
                    }
                    // The only way to sign out: it can't wait for a profile that may never load.
                    if (uiState.profile !is LoadState.Content) {
                        SignOutButton(
                            onClick = actions.onSignOut,
                            modifier =
                                Modifier
                                    .windowInsetsPadding(WindowInsets.navigationBars)
                                    .padding(horizontal = NhaSpacing.space0Point5, vertical = NhaSpacing.space4),
                        )
                    }
                }
                SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
            }
        }

        val profile = (uiState.profile as? LoadState.Content)?.data
        PhotoSheet(
            state = photoSheet,
            hasPhoto = uiState.hasPhoto,
            onTakePhoto = actions.onTakePhoto,
            onChooseFromGallery = actions.onChooseFromGallery,
            onRemovePhoto = actions.onRemovePhoto,
        )
        if (profile != null) {
            LanguageSheet(state = languageSheet, language = profile.language, onLanguageChosen = actions.onLanguageChosen)
            TimeZoneSheet(
                state = timeZoneSheet,
                timeZone = profile.timeZone,
                familyTimeZone = profile.familyTimeZone,
                onTimeZoneChosen = actions.onTimeZoneChosen,
            )
            BirthdaySheet(
                state = birthdaySheet,
                birthday = profile.birthday,
                currentYear = currentYear,
                onBirthdayChosen = actions.onBirthdayChosen,
            )
        }

        if (profile != null) {
            EmailDialog(
                visible = emailDialogShown,
                profile = profile,
                sending = sending,
                onConfirm = actions.onConfirmEmail,
                onOpenOnWeb = {
                    emailDialogShown = false
                    actions.onOpenEmailOnWeb()
                },
                onClose = { emailDialogShown = false },
            )
        }
        Dialog(
            visible = discardDialogShown,
            title = stringResource(Res.string.accounts_profile_mobile_discard_title),
            text = stringResource(Res.string.accounts_profile_mobile_discard_body),
            confirm =
                DialogAction(stringResource(Res.string.accounts_profile_mobile_discard)) {
                    discardDialogShown = false
                    actions.onDiscard()
                    actions.onBack()
                },
            dismiss = DialogAction(stringResource(Res.string.accounts_profile_mobile_keep_editing)) { discardDialogShown = false },
            destructive = true,
        )
        SignOutDialog(
            unsentChanges = uiState.progress.unsentChanges,
            onSignOut = actions.onConfirmSignOut,
            onStaySignedIn = actions.onCancelSignOut,
        )

        uiState.progress.crop?.let { crop ->
            CropScreen(crop = crop, onDone = actions.onCropDone, onCancel = actions.onCropCancelled)
        }
    }
}

@Composable
private fun ProfileForm(
    uiState: ProfileUiState,
    profile: Profile,
    actions: ProfileActions,
    onChangePhoto: () -> Unit,
    onOpenEmail: () -> Unit,
    onOpenLanguage: () -> Unit,
    onOpenTimeZone: () -> Unit,
    onOpenBirthday: () -> Unit,
) {
    Column(
        modifier =
            Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .windowInsetsPadding(WindowInsets.navigationBars.union(WindowInsets.ime))
                .padding(NhaSpacing.space4),
        verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
    ) {
        ProfilePhoto(uiState = uiState, onClick = onChangePhoto, modifier = Modifier.align(Alignment.CenterHorizontally))
        DisplayNameField(
            displayName = uiState.displayName,
            valid = uiState.displayNameValid,
            onDisplayNameChange = actions.onDisplayNameChange,
        )
        ColourField(colour = uiState.colour, onColourChange = actions.onColourChange)
        ProfileSettingsCard(
            profile = profile,
            onOpenEmail = onOpenEmail,
            onOpenLanguage = onOpenLanguage,
            onOpenTimeZone = onOpenTimeZone,
            onOpenBirthday = onOpenBirthday,
        )
        DeleteAccountCard(onOpenDeleteAccount = actions.onOpenDeleteAccount)
        SignOutButton(onClick = actions.onSignOut, modifier = Modifier.offset(x = -NhaSpacing.space3Point5))
    }
}

/**
 * A top bar's text action, such as "Save changes": text only, as the design's ghost button, in the
 * disabled text colour while not [enabled].
 */
@Composable
internal fun TextAction(
    text: String,
    enabled: Boolean,
    onClick: () -> Unit,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val shape = RoundedCornerShape(NhaRadius.md)
    UnstyledButton(
        onClick = onClick,
        enabled = enabled,
        interactionSource = interactionSource,
        contentPadding = PaddingValues(horizontal = NhaSpacing.space3Point5, vertical = NhaSpacing.space2),
        modifier =
            Modifier
                .heightIn(min = MinimumTouchTarget)
                .nhaFocusRing(interactionSource, shape)
                .clip(shape)
                .background(if (enabled && pressed) colors.accentPressed else colors.card),
    ) {
        Text(
            text = text,
            style = NhaTheme.typography.body,
            fontWeight = NhaFontWeight.weightMedium,
            color = if (enabled) colors.foreground else colors.disabledForeground,
        )
    }
}

/** Sign out as the design's danger ghost button: the log-out icon and the label in the danger text colour. */
@Composable
private fun SignOutButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val colors = NhaTheme.colors
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val shape = RoundedCornerShape(NhaRadius.md)
    UnstyledButton(
        onClick = onClick,
        interactionSource = interactionSource,
        contentPadding = PaddingValues(horizontal = NhaSpacing.space3Point5, vertical = NhaSpacing.space2),
        modifier =
            modifier
                .heightIn(min = MinimumTouchTarget)
                .nhaFocusRing(interactionSource, shape)
                .clip(shape)
                .background(if (pressed) colors.accentPressed else colors.background),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2), verticalAlignment = Alignment.CenterVertically) {
            Icon(icon = Res.drawable.ic_log_out, contentDescription = null, size = NhaSpacing.space5, tint = colors.destructiveText)
            Text(
                text = stringResource(Res.string.common_sign_out),
                style = NhaTheme.typography.body,
                fontWeight = NhaFontWeight.weightMedium,
                color = colors.destructiveText,
            )
        }
    }
}

/** The form's shape while the profile first loads: the photo, the name, the colours and the rows. */
@Composable
private fun ProfileSkeleton() {
    SkeletonGroup {
        Column(
            modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        ) {
            SkeletonCircle(size = NhaSpacing.space24, modifier = Modifier.align(Alignment.CenterHorizontally))
            Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space1Point5)) {
                Skeleton(modifier = Modifier.width(NhaSpacing.space24).height(NhaSpacing.space4))
                Skeleton(modifier = Modifier.fillMaxWidth().height(NhaSpacing.space12), shape = RoundedCornerShape(NhaRadius.md))
            }
            Column(verticalArrangement = Arrangement.spacedBy(NhaSpacing.space3)) {
                Skeleton(modifier = Modifier.width(NhaSpacing.space16).height(NhaSpacing.space4))
                repeat(COLOUR_ROWS) {
                    Row(horizontalArrangement = Arrangement.spacedBy(SWATCH_GAP)) {
                        repeat(COLOURS_PER_ROW) { SkeletonCircle(size = SWATCH_SIZE) }
                    }
                }
                // Custom colour, alone in its row.
                SkeletonCircle(size = SWATCH_SIZE)
            }
            Skeleton(modifier = Modifier.fillMaxWidth().height(SKELETON_CARD_HEIGHT), shape = RoundedCornerShape(NhaRadius.lg))
        }
    }
}

/** This year where the member is, the newest a birthday's year can be. */
internal fun currentYear(): Int =
    Clock.System
        .now()
        .toLocalDateTime(TimeZone.currentSystemDefault())
        .year

private val SKELETON_CARD_HEIGHT = NhaSpacing.space14 * 4
