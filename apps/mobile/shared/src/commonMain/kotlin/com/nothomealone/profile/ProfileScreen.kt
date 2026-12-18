package com.nothomealone.profile

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.admin.MembersRoute
import com.nothomealone.profile.image.rememberPhotoSource
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.RefreshOnReturn
import com.nothomealone.ui.components.rememberSnackbarHostState
import kotlinx.coroutines.launch
import org.koin.compose.viewmodel.koinViewModel

/**
 * The member's own profile (designs 4.1–4.4), pushed from the account sheet and Settings: [ProfileContent]
 * wired to [viewModel], its notices shown as snackbars. The profile has no live event, so it loads again
 * each time the member comes back to it, such as from the web.
 */
@Composable
internal fun ProfileScreen(
    navigator: ShellNavigator,
    viewModel: ProfileViewModel = koinViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    val photoSource = rememberPhotoSource(viewModel::onPhotoPicked)

    LaunchedEffect(viewModel) {
        viewModel.notices.collect { notice -> launch { snackbar.show(profileNoticeText(notice)) } }
    }
    RefreshOnReturn(viewModel) { viewModel.refresh() }

    ProfileContent(
        uiState = uiState,
        snackbar = snackbar,
        actions =
            ProfileActions(
                onBack = navigator::back,
                onRetry = viewModel::refresh,
                onSave = viewModel::onSave,
                onDiscard = viewModel::onDiscard,
                onDisplayNameChange = viewModel::onDisplayNameChange,
                onColourChange = viewModel::onColourChange,
                onTakePhoto = photoSource::takePhoto,
                onChooseFromGallery = photoSource::chooseFromGallery,
                onRemovePhoto = viewModel::onRemovePhoto,
                onCropDone = viewModel::onCropDone,
                onCropCancelled = viewModel::onCropCancelled,
                onConfirmEmail = viewModel::onConfirmEmail,
                onOpenEmailOnWeb = viewModel::onOpenEmailOnWeb,
                onLanguageChosen = viewModel::onLanguageChosen,
                onTimeZoneChosen = viewModel::onTimeZoneChosen,
                onBirthdayChosen = viewModel::onBirthdayChosen,
                onOpenDeleteAccount = viewModel::onOpenDeleteAccount,
                // "Manage children", for Parents (accounts-and-access 0012): Members, where they manage the Children.
                onOpenManageChildren = { navigator.push(MembersRoute) },
                onSignOut = viewModel::onSignOut,
                onConfirmSignOut = viewModel::onConfirmSignOut,
                onCancelSignOut = viewModel::onCancelSignOut,
            ),
    )
}
