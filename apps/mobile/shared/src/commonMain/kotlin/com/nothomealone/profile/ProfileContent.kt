package com.nothomealone.profile

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import com.nothomealone.admin.roleName
import com.nothomealone.data.cache.LoadState
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_profile_mobile_could_not_load
import com.nothomealone.resources.accounts_profile_mobile_getting
import com.nothomealone.resources.accounts_profile_mobile_role_and_admin
import com.nothomealone.resources.accounts_profile_mobile_uploading_photo
import com.nothomealone.resources.common_account_menu_profile
import com.nothomealone.resources.ic_user
import com.nothomealone.settings.SettingsSectionRows
import com.nothomealone.states.loadErrorReason
import com.nothomealone.time.deviceTimeZone
import com.nothomealone.ui.components.CropRect
import com.nothomealone.ui.components.RefreshableLists
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenLoading
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.ScreenStatus
import com.nothomealone.ui.components.SettingsDock
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.components.loadedStatus
import com.nothomealone.ui.components.screenPanel
import kotlinx.datetime.TimeZone
import org.jetbrains.compose.resources.stringResource
import kotlin.time.Clock
import kotlin.time.Instant

/**
 * What the profile's controls do: [ProfileScreen] wires them to the ViewModel and the navigator; tests
 * pass only those they follow.
 */
internal class ProfileActions(
    val onBack: () -> Unit = {},
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    val onSaveName: (String) -> Unit = {},
    val onColourChosen: (String) -> Unit = {},
    val onTakePhoto: () -> Unit = {},
    val onChoosePhoto: () -> Unit = {},
    val onRemovePhoto: () -> Unit = {},
    val onCropDone: (crop: CropRect, quarterTurns: Int) -> Unit = { _, _ -> },
    val onCropCancelled: () -> Unit = {},
    val onConfirmEmail: () -> Unit = {},
    /** The profile's page on the web, where the email is changed. */
    val onOpenOnWeb: () -> Unit = {},
    val onLanguageChosen: (String?) -> Unit = {},
    val onTimeZoneChosen: (String?) -> Unit = {},
    val onSaveBirthday: (Birthday?) -> Unit = {},
    val onOpenSignInMethods: () -> Unit = {},
    val onSignOut: () -> Unit = {},
    val onConfirmSignOut: () -> Unit = {},
    val onCancelSignOut: () -> Unit = {},
    val onDeleteAccount: () -> Unit = {},
)

/** The moment and the zone this phone is at, which the time zones' clocks and the newest year of birth follow. */
internal class ProfileClock(
    val now: Instant = Clock.System.now(),
    val zone: TimeZone = deviceTimeZone(),
)

/**
 * The profile as drawn from [uiState]: what it is set to by section, each opening from the dock, whose field finds
 * one, and the crop over it all while a photo is being cropped. Signing out works whether the profile loaded or not.
 */
@Composable
internal fun ProfileContent(
    uiState: ProfileUiState,
    actions: ProfileActions,
    snackbar: SnackbarHostState,
    open: MutableState<ProfilePanel?> = rememberSaveable { mutableStateOf(null) },
    clock: ProfileClock = remember(open.value) { ProfileClock() },
) {
    val crop = uiState.progress.crop
    val loaded = (uiState.profile as? LoadState.Content)?.data
    val sections = loaded?.let { profileSections(uiState, it, actions, onOpen = { panel -> open.value = panel }) }.orEmpty()
    if (loaded != null && loaded.pendingEmail == null) {
        // Nothing waits to be confirmed: a link asked for later mustn't open the panel by itself.
        LaunchedEffect(open.value) { if (open.value == ProfilePanel.Email) open.value = null }
    }
    CloseOnceLinkIsSent(
        sending = uiState.progress.sendingConfirmation,
        // Another panel may be open by then.
        onClose = { if (open.value == ProfilePanel.Email) open.value = null },
    )
    Box(modifier = Modifier.fillMaxSize()) {
        ScreenLayout(
            title = stringResource(Res.string.common_account_menu_profile),
            status = profileStatus(uiState),
            onBack = actions.onBack,
            // The crop covers the profile: screen readers shouldn't reach under it.
            modifier = if (crop != null) Modifier.clearAndSetSemantics {} else Modifier,
            dock = { dock ->
                val onOptions = { open.value = ProfilePanel.Options }
                SettingsDock(
                    state = dock,
                    snackbar = snackbar,
                    settings = sections.flatMap { it.found() },
                    panel = screenPanel { profilePanel(uiState, loaded, actions, open, clock) },
                    onOptions = onOptions,
                    row = if (uiState.profile is LoadState.Error) ({ TryAgainRow(actions.onRefresh, onOptions) }) else null,
                )
            },
        ) { padding ->
            RefreshableLists(onRefresh = actions.onRefresh) {
                when (uiState.profile) {
                    LoadState.Loading -> {
                        ScreenLoading(padding)
                    }

                    is LoadState.Error -> {
                        ScreenMessage(
                            icon = Res.drawable.ic_user,
                            title = stringResource(Res.string.accounts_profile_mobile_could_not_load),
                            text = stringResource(loadErrorReason(uiState.profile.cause)),
                            padding = padding,
                        )
                    }

                    is LoadState.Content -> {
                        Column(modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(padding)) {
                            sections.forEach { SettingsSectionRows(it) }
                        }
                    }
                }
            }
        }
        if (crop != null) CropScreen(crop = crop, onDone = actions.onCropDone, onCancel = actions.onCropCancelled)
    }
}

@Composable
private fun profileStatus(uiState: ProfileUiState): ScreenStatus =
    if (uiState.progress.pendingPhoto?.uploading == true) {
        ScreenStatus(stringResource(Res.string.accounts_profile_mobile_uploading_photo))
    } else {
        loadedStatus(
            uiState.profile,
            uiState.offline,
            TimeZone.currentSystemDefault(),
            Res.string.accounts_profile_mobile_getting,
        ) { profile ->
            val role = roleName(profile.role)
            ScreenStatus(if (profile.isAdmin) stringResource(Res.string.accounts_profile_mobile_role_and_admin, role) else role)
        }
    }

/** The email's panel closes once the link is on its way, or can't be: a snackbar says which, and the row what waits now. */
@Composable
private fun CloseOnceLinkIsSent(
    sending: Boolean,
    onClose: () -> Unit,
) {
    var seen by remember { mutableStateOf(false) }
    LaunchedEffect(sending) {
        if (seen && !sending) onClose()
        seen = sending
    }
}
