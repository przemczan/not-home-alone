package com.nothomealone.profile

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.profile.image.rememberPhotoSource
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.ui.components.rememberSnackbarHostState
import kotlinx.coroutines.CancellationException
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
    val scope = rememberCoroutineScope()
    val photoSource = rememberPhotoSource(viewModel::onPhotoPicked)

    LaunchedEffect(viewModel) {
        viewModel.notices.collect { notice -> launch { snackbar.show(profileNoticeText(notice)) } }
    }
    // The first resume is the screen opening, which loads it already.
    var resumedBefore by remember { mutableStateOf(false) }
    LifecycleResumeEffect(viewModel) {
        if (resumedBefore) {
            scope.launch {
                try {
                    viewModel.refresh()
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (_: Exception) {
                    // The profile stays as loaded, which the screen's state shows.
                }
            }
        }
        resumedBefore = true
        onPauseOrDispose {}
    }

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
                onOpenEmailOnWeb = viewModel::onOpenEmailOnWeb,
                onLanguageChosen = viewModel::onLanguageChosen,
                onTimeZoneChosen = viewModel::onTimeZoneChosen,
                onBirthdayChosen = viewModel::onBirthdayChosen,
                onOpenDeleteAccount = viewModel::onOpenDeleteAccount,
                onOpenManageChildren = viewModel::onOpenManageChildren,
                onSignOut = viewModel::onSignOut,
                onConfirmSignOut = viewModel::onConfirmSignOut,
                onCancelSignOut = viewModel::onCancelSignOut,
            ),
    )
}
