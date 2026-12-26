package com.nothomealone.profile

import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.files.problemText
import com.nothomealone.profile.image.rememberPhotoSource
import com.nothomealone.settings.SignInMethodsRoute
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.states.RefreshOnReturn
import com.nothomealone.ui.components.rememberSnackbarHostState
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.getString
import org.koin.compose.viewmodel.koinViewModel

/**
 * The member's own profile, pushed from Settings: [ProfileContent] wired to [viewModel], open on [openPanel] when a
 * setting was looked for there, its notices shown as snackbars. The profile has no live event, so it loads again
 * each time the member comes back to it, such as from the web.
 */
@Composable
internal fun ProfileScreen(
    navigator: ShellNavigator,
    openPanel: ProfilePanel? = null,
    viewModel: ProfileViewModel = koinViewModel(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    val photoSource = rememberPhotoSource(viewModel::onPhotoPicked)
    val scope = rememberCoroutineScope()
    val open = rememberSaveable { mutableStateOf(openPanel) }

    LaunchedEffect(viewModel) {
        viewModel.notices.collect { notice ->
            if (open.value == panelClosedBy(notice)) open.value = null
            launch { snackbar.show(profileNoticeText(notice)) }
        }
    }
    RefreshOnReturn(viewModel) { viewModel.refresh() }

    ProfileContent(
        uiState = uiState,
        snackbar = snackbar,
        open = open,
        actions =
            ProfileActions(
                onBack = navigator::back,
                onRefresh = viewModel::refresh,
                onSaveName = viewModel::onSaveName,
                onColourChosen = viewModel::onColourChosen,
                onTakePhoto = { photoSource.takePhoto().problemText?.let { scope.launch { snackbar.show(getString(it)) } } },
                onChoosePhoto = photoSource::chooseFromGallery,
                onRemovePhoto = viewModel::onRemovePhoto,
                onCropDone = viewModel::onCropDone,
                onCropCancelled = viewModel::onCropCancelled,
                onConfirmEmail = viewModel::onConfirmEmail,
                onOpenOnWeb = viewModel::onOpenOnWeb,
                onLanguageChosen = viewModel::onLanguageChosen,
                onTimeZoneChosen = viewModel::onTimeZoneChosen,
                onSaveBirthday = viewModel::onSaveBirthday,
                onOpenSignInMethods = { navigator.push(SignInMethodsRoute) },
                onSignOut = viewModel::onSignOut,
                onConfirmSignOut = viewModel::onConfirmSignOut,
                onCancelSignOut = viewModel::onCancelSignOut,
                onDeleteAccount = viewModel::onDeleteAccount,
            ),
    )
}

/** The panel that is done once [notice] is said; what is typed stays in it when saving failed. */
private fun panelClosedBy(notice: ProfileNotice): ProfilePanel? =
    when (notice) {
        ProfileNotice.NameSaved -> ProfilePanel.Name
        ProfileNotice.BirthdaySaved, ProfileNotice.BirthdayRemoved -> ProfilePanel.Birthday
        ProfileNotice.LastAdmin, ProfileNotice.DeleteFailed -> ProfilePanel.DeleteAccount
        else -> null
    }
