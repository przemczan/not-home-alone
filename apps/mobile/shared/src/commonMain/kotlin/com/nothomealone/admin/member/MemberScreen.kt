package com.nothomealone.admin.member

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigationevent.NavigationEventInfo
import androidx.navigationevent.compose.NavigationEventHandler
import androidx.navigationevent.compose.rememberNavigationEventState
import com.composeunstyled.Text
import com.nothomealone.admin.IssuedLinkSheet
import com.nothomealone.admin.MemberTab
import com.nothomealone.admin.MembersRoute
import com.nothomealone.admin.data.AdminMember
import com.nothomealone.admin.data.ModulePermission
import com.nothomealone.data.api.ApiProblemException
import com.nothomealone.platform.TextSharer
import com.nothomealone.profile.Birthday
import com.nothomealone.profile.ProfileRoute
import com.nothomealone.profile.TextAction
import com.nothomealone.profile.image.rememberPhotoSource
import com.nothomealone.profile.profileNoticeText
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_member_disable_done
import com.nothomealone.resources.accounts_member_enable_done
import com.nothomealone.resources.accounts_member_end_sessions_action
import com.nothomealone.resources.accounts_member_end_sessions_description
import com.nothomealone.resources.accounts_member_end_sessions_done
import com.nothomealone.resources.accounts_member_end_sessions_title
import com.nothomealone.resources.accounts_member_errors_forbidden
import com.nothomealone.resources.accounts_member_errors_last_admin
import com.nothomealone.resources.accounts_member_errors_module_not_found
import com.nothomealone.resources.accounts_member_errors_not_found
import com.nothomealone.resources.accounts_member_mark_done
import com.nothomealone.resources.accounts_member_mobile_discard_body
import com.nothomealone.resources.accounts_member_nothing_for_self
import com.nothomealone.resources.accounts_member_nothing_to_manage
import com.nothomealone.resources.accounts_member_open_account
import com.nothomealone.resources.accounts_member_permissions_saved
import com.nothomealone.resources.accounts_member_remove_confirm
import com.nothomealone.resources.accounts_member_remove_confirm_body
import com.nothomealone.resources.accounts_member_remove_confirm_title
import com.nothomealone.resources.accounts_member_sso_links_confirm_body
import com.nothomealone.resources.accounts_member_sso_links_confirm_title
import com.nothomealone.resources.accounts_member_sso_links_done
import com.nothomealone.resources.accounts_member_sso_links_only_method
import com.nothomealone.resources.accounts_member_tabs_access
import com.nothomealone.resources.accounts_member_tabs_permissions
import com.nothomealone.resources.accounts_member_tabs_profile
import com.nothomealone.resources.accounts_member_tabs_sign_in
import com.nothomealone.resources.accounts_member_undo
import com.nothomealone.resources.accounts_member_unmark_done
import com.nothomealone.resources.accounts_member_unmark_self_confirm
import com.nothomealone.resources.accounts_member_unmark_self_confirm_body
import com.nothomealone.resources.accounts_member_unmark_self_confirm_title
import com.nothomealone.resources.accounts_member_unmark_self_done
import com.nothomealone.resources.accounts_members_confirm_cancel
import com.nothomealone.resources.accounts_members_load_failed
import com.nothomealone.resources.accounts_members_title
import com.nothomealone.resources.accounts_profile_mobile_discard
import com.nothomealone.resources.accounts_profile_mobile_discard_title
import com.nothomealone.resources.accounts_profile_mobile_keep_editing
import com.nothomealone.resources.accounts_profile_save
import com.nothomealone.resources.accounts_profile_saved
import com.nothomealone.resources.accounts_sign_in_methods_linked_unlink
import com.nothomealone.resources.common_errors_generic
import com.nothomealone.resources.common_server_unreachable
import com.nothomealone.settings.signinmethods.data.SsoLinkItem
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shoppinglist.ui.RefreshableLists
import com.nothomealone.states.NotAvailableScreen
import com.nothomealone.states.RefreshOnReturn
import com.nothomealone.states.ScreenState
import com.nothomealone.ui.components.Button
import com.nothomealone.ui.components.ButtonVariant
import com.nothomealone.ui.components.Chip
import com.nothomealone.ui.components.CropRect
import com.nothomealone.ui.components.Dialog
import com.nothomealone.ui.components.DialogAction
import com.nothomealone.ui.components.Skeleton
import com.nothomealone.ui.components.SkeletonCircle
import com.nothomealone.ui.components.SkeletonGroup
import com.nothomealone.ui.components.SnackbarHost
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.SnackbarResult
import com.nothomealone.ui.components.TopBar
import com.nothomealone.ui.components.TopBarBackButton
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.theme.NhaSpacing
import com.nothomealone.ui.theme.NhaTheme
import kotlinx.coroutines.launch
import kotlinx.datetime.LocalDate
import kotlinx.datetime.TimeZone
import kotlinx.datetime.todayIn
import org.jetbrains.compose.resources.getPluralString
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf
import kotlin.time.Clock

/**
 * A member's page (designs 14.4–14.6, 14.12 and 14.13), pushed from a row of Members or a `/members/<id>` link:
 * [MemberContent] wired to [viewModel], its notices shown as snackbars, Undo on those that offer it. It loads
 * again each time it comes back to the front. A member who isn't in the family gets 11.14; once removed, the
 * page goes back to Members, which says so: the Members right behind it when [fromMembers], else Members in
 * its place, as a link may have opened the page from anywhere.
 */
@Composable
fun MemberScreen(
    memberId: String,
    fromMembers: Boolean,
    navigator: ShellNavigator,
    viewModel: MemberViewModel = koinViewModel { parametersOf(memberId) },
    textSharer: TextSharer = koinInject(),
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val snackbar = rememberSnackbarHostState()
    val photoSource = rememberPhotoSource(viewModel::onPhotoPicked)

    LaunchedEffect(viewModel) {
        viewModel.left.collect { if (fromMembers) navigator.back() else navigator.replace(MembersRoute) }
    }
    LaunchedEffect(viewModel) {
        viewModel.notices.collect { notice ->
            launch {
                val result = snackbar.show(memberNoticeText(notice), undoLabel(notice))
                if (result == SnackbarResult.ActionPerformed) viewModel.onUndo(notice)
            }
        }
    }
    RefreshOnReturn(key = viewModel, refresh = viewModel::refresh)

    MemberContent(
        uiState = uiState,
        snackbar = snackbar,
        textSharer = textSharer,
        actions =
            remember(viewModel, navigator, photoSource) {
                MemberActions(
                    onBack = navigator::back,
                    onRefresh = viewModel::refresh,
                    onTabChosen = viewModel::onTabChosen,
                    onOpenAccount = { navigator.push(ProfileRoute) },
                    onDiscard = viewModel::onDiscard,
                    onSaveProfile = viewModel::onSaveProfile,
                    onDisplayNameChange = viewModel::onDisplayNameChange,
                    onUsernameChange = viewModel::onUsernameChange,
                    onColourChange = viewModel::onColourChange,
                    onBirthdayChange = viewModel::onBirthdayChange,
                    onTakePhoto = photoSource::takePhoto,
                    onChooseFromGallery = photoSource::chooseFromGallery,
                    onRemovePhoto = viewModel::onRemovePhoto,
                    onCropDone = viewModel::onCropDone,
                    onCropCancelled = viewModel::onCropCancelled,
                    onPermissionPicked = viewModel::onPermissionPicked,
                    onPermissionReset = viewModel::onPermissionReset,
                    onSavePermissions = viewModel::onSavePermissions,
                    onCreateSetupLink = viewModel::onCreateSetupLink,
                    onIssuedDone = viewModel::onIssuedDone,
                    onOneTimePassword = viewModel::onOneTimePassword,
                    onOneTimePasswordChange = viewModel::onOneTimePasswordChange,
                    onOneTimePasswordSubmitted = viewModel::onOneTimePasswordSubmitted,
                    onOneTimePasswordDismissed = viewModel::onOneTimePasswordDismissed,
                    onUnlink = viewModel::onUnlink,
                    onEndSessions = viewModel::onEndSessions,
                    onToggleAdmin = viewModel::onToggleAdmin,
                    onToggleDisabled = viewModel::onToggleDisabled,
                    onRemove = viewModel::onRemove,
                    onConfirmed = viewModel::onConfirmed,
                    onConfirmationDismissed = viewModel::onConfirmationDismissed,
                )
            },
    )
}

/** "Undo" on a change that can be taken back, unless it is the Undo itself. */
private suspend fun undoLabel(notice: MemberNotice): String? {
    val undoable =
        when (notice) {
            is MemberNotice.AdminChanged -> notice.undoable
            is MemberNotice.DisabledChanged -> notice.undoable
            else -> false
        }
    return if (undoable) getString(Res.string.accounts_member_undo) else null
}

internal suspend fun memberNoticeText(notice: MemberNotice): String =
    when (notice) {
        MemberNotice.ProfileSaved -> {
            getString(Res.string.accounts_profile_saved)
        }

        MemberNotice.PermissionsSaved -> {
            getString(Res.string.accounts_member_permissions_saved)
        }

        is MemberNotice.AdminChanged -> {
            getString(if (notice.isAdmin) Res.string.accounts_member_mark_done else Res.string.accounts_member_unmark_done, notice.name)
        }

        MemberNotice.StoppedBeingAdmin -> {
            getString(Res.string.accounts_member_unmark_self_done)
        }

        is MemberNotice.DisabledChanged -> {
            getString(if (notice.disabled) Res.string.accounts_member_disable_done else Res.string.accounts_member_enable_done, notice.name)
        }

        is MemberNotice.SessionsEnded -> {
            getPluralString(Res.plurals.accounts_member_end_sessions_done, notice.count, notice.count)
        }

        is MemberNotice.Unlinked -> {
            getString(Res.string.accounts_member_sso_links_done, notice.name, notice.provider)
        }

        is MemberNotice.Photo -> {
            profileNoticeText(notice.notice)
        }

        is MemberNotice.Refused -> {
            refusalText(notice.refusal)
        }

        is MemberNotice.Failed -> {
            getString(if (notice.cause is ApiProblemException) Res.string.common_errors_generic else Res.string.common_server_unreachable)
        }
    }

private suspend fun refusalText(refusal: MemberRefusal): String =
    when (refusal) {
        MemberRefusal.Forbidden -> getString(Res.string.accounts_member_errors_forbidden)
        MemberRefusal.NotFound -> getString(Res.string.accounts_member_errors_not_found)
        MemberRefusal.LastAdmin -> getString(Res.string.accounts_member_errors_last_admin)
        MemberRefusal.ModuleNotFound -> getString(Res.string.accounts_member_errors_module_not_found)
        is MemberRefusal.OnlySignInMethod -> getString(Res.string.accounts_member_sso_links_only_method, refusal.name)
    }

/** What the page's controls do: [MemberScreen] wires them to the ViewModel; tests pass only those they follow. */
internal class MemberActions(
    /** Leaves the page, once nothing unsaved is left or the member discarded it. */
    val onBack: () -> Unit = {},
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    val onTabChosen: (MemberTab) -> Unit = {},
    /** "Open your account", on the viewer's own row. */
    val onOpenAccount: () -> Unit = {},
    val onDiscard: () -> Unit = {},
    val onSaveProfile: () -> Unit = {},
    val onDisplayNameChange: (String) -> Unit = {},
    val onUsernameChange: (String) -> Unit = {},
    val onColourChange: (String) -> Unit = {},
    val onBirthdayChange: (Birthday?) -> Unit = {},
    val onTakePhoto: () -> Unit = {},
    val onChooseFromGallery: () -> Unit = {},
    val onRemovePhoto: () -> Unit = {},
    val onCropDone: (crop: CropRect, quarterTurns: Int) -> Unit = { _, _ -> },
    val onCropCancelled: () -> Unit = {},
    val onPermissionPicked: (moduleKey: String, permission: ModulePermission) -> Unit = { _, _ -> },
    val onPermissionReset: (moduleKey: String) -> Unit = {},
    val onSavePermissions: () -> Unit = {},
    val onCreateSetupLink: () -> Unit = {},
    val onIssuedDone: () -> Unit = {},
    val onOneTimePassword: () -> Unit = {},
    val onOneTimePasswordChange: (String) -> Unit = {},
    val onOneTimePasswordSubmitted: () -> Unit = {},
    val onOneTimePasswordDismissed: () -> Unit = {},
    val onUnlink: (SsoLinkItem) -> Unit = {},
    val onEndSessions: () -> Unit = {},
    val onToggleAdmin: () -> Unit = {},
    val onToggleDisabled: () -> Unit = {},
    val onRemove: () -> Unit = {},
    val onConfirmed: () -> Unit = {},
    val onConfirmationDismissed: () -> Unit = {},
)

/**
 * The page as drawn from [uiState]: the top bar with the member's name and, on Profile, "Save changes"; the
 * header and the tab chips; the tab shown, or what there is instead of a tab; and over them the dialogs, the
 * sheets and the crop screen. Back with changes not saved asks to discard them first. [today] dates the age a
 * birthday turns; [timeZone] the set-up link's expiry.
 */
@Composable
internal fun MemberContent(
    uiState: MemberUiState,
    actions: MemberActions,
    snackbar: SnackbarHostState,
    textSharer: TextSharer,
    modifier: Modifier = Modifier,
    timeZone: TimeZone = TimeZone.currentSystemDefault(),
    today: LocalDate = Clock.System.todayIn(timeZone),
) {
    if (uiState.notFound) {
        NotAvailableScreen(title = stringResource(Res.string.accounts_members_title), onBack = actions.onBack, modifier = modifier)
        return
    }
    var discardDialogShown by remember { mutableStateOf(false) }
    val cropping = uiState.crop != null

    fun back() {
        if (uiState.hasUnsavedChanges) discardDialogShown = true else actions.onBack()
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
                    // The crop screen covers the page: screen readers shouldn't reach under it.
                    .then(if (cropping) Modifier.clearAndSetSemantics {} else Modifier),
        ) {
            TopBar(
                title = uiState.loadedMember?.displayName.orEmpty(),
                navigation = { TopBarBackButton(onClick = ::back) },
                actions = {
                    if (uiState.showsSaveChanges) {
                        TextAction(
                            text = stringResource(Res.string.accounts_profile_save),
                            enabled = uiState.canSaveProfile,
                            onClick = actions.onSaveProfile,
                        )
                    }
                },
                modifier = Modifier.fillMaxWidth(),
            )
            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                ScreenState(
                    state = uiState.member,
                    errorTitle = stringResource(Res.string.accounts_members_load_failed),
                    onRetry = actions.onRefresh,
                    skeleton = { MemberHeaderSkeleton() },
                ) { member ->
                    if (member != null) MemberPage(uiState, member, actions, today)
                }
                SnackbarHost(state = snackbar, modifier = Modifier.align(Alignment.BottomCenter))
            }
            if (uiState.shownTab == MemberTab.Permissions && uiState.unsavedPermissions > 0) {
                UnsavedPermissionsBar(
                    count = uiState.unsavedPermissions,
                    saving = uiState.savingPermissions,
                    onSave = actions.onSavePermissions,
                )
            }
        }
        MemberOverlays(uiState = uiState, actions = actions, textSharer = textSharer, timeZone = timeZone)
        Dialog(
            visible = discardDialogShown,
            title = stringResource(Res.string.accounts_profile_mobile_discard_title),
            text = stringResource(Res.string.accounts_member_mobile_discard_body),
            confirm =
                DialogAction(stringResource(Res.string.accounts_profile_mobile_discard)) {
                    discardDialogShown = false
                    actions.onDiscard()
                    actions.onBack()
                },
            dismiss = DialogAction(stringResource(Res.string.accounts_profile_mobile_keep_editing)) { discardDialogShown = false },
            destructive = true,
            modifier = Modifier.testTag("member-discard"),
        )
        uiState.crop?.let { crop -> MemberCropScreen(crop = crop, actions = actions) }
    }
}

/** The header, the chips and the tab shown; or, with no tab, what the viewer has instead. */
@Composable
private fun MemberPage(
    uiState: MemberUiState,
    member: AdminMember,
    actions: MemberActions,
    today: LocalDate,
) {
    Column(modifier = Modifier.fillMaxSize()) {
        MemberHeader(member = member, serverOrigin = uiState.serverOrigin, today = today)
        if (uiState.tabs.isNotEmpty()) TabChips(tabs = uiState.tabs, shown = uiState.shownTab, onTabChosen = actions.onTabChosen)
        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            when (uiState.shownTab) {
                MemberTab.Profile -> ProfileTab(uiState, actions)
                MemberTab.Permissions -> PermissionsTab(uiState, member, actions)
                MemberTab.SignIn -> SignInTab(uiState, member, actions)
                MemberTab.Access -> AccessTab(uiState, member, actions)
                null -> uiState.pointer?.let { Pointer(pointer = it, onRefresh = actions.onRefresh, onOpenAccount = actions.onOpenAccount) }
            }
        }
    }
}

/** The tabs as radio chips, in a row that scrolls sideways when they don't fit, so Access stays in reach. */
@Composable
private fun TabChips(
    tabs: List<MemberTab>,
    shown: MemberTab?,
    onTabChosen: (MemberTab) -> Unit,
) {
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = NhaSpacing.space4, vertical = NhaSpacing.space2)
                .testTag("member-tabs"),
        horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space2),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        tabs.forEach { tab ->
            val chip = remember { BringIntoViewRequester() }
            // The chosen chip scrolls into view, as one off the row's edge, such as Access, can't be seen chosen.
            // It waits a frame for the row to be laid out, as a chip not placed yet has nowhere to scroll to.
            LaunchedEffect(tab == shown) {
                if (tab == shown) {
                    withFrameNanos {}
                    chip.bringIntoView()
                }
            }
            Chip(
                text = tabName(tab),
                selected = tab == shown,
                onSelectedChange = { onTabChosen(tab) },
                modifier =
                    Modifier
                        .bringIntoViewRequester(chip)
                        .testTag("member-tab-${tab.name.lowercase()}"),
            )
        }
    }
}

@Composable
private fun tabName(tab: MemberTab): String =
    stringResource(
        when (tab) {
            MemberTab.Profile -> Res.string.accounts_member_tabs_profile
            MemberTab.Permissions -> Res.string.accounts_member_tabs_permissions
            MemberTab.SignIn -> Res.string.accounts_member_tabs_sign_in
            MemberTab.Access -> Res.string.accounts_member_tabs_access
        },
    )

/** Design 14.4 for a viewer with no tab: their own account pages, or that there's nothing to change. */
@Composable
private fun Pointer(
    pointer: MemberPointer,
    onRefresh: suspend () -> Unit,
    onOpenAccount: () -> Unit,
) {
    RefreshableLists(onRefresh = onRefresh) {
        Column(
            modifier =
                Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .windowInsetsPadding(WindowInsets.navigationBars)
                    .padding(NhaSpacing.space4)
                    .testTag("member-pointer"),
            verticalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
        ) {
            Text(
                text =
                    stringResource(
                        when (pointer) {
                            MemberPointer.OwnAccount -> Res.string.accounts_member_nothing_for_self
                            MemberPointer.NothingToChange -> Res.string.accounts_member_nothing_to_manage
                        },
                    ),
                style = NhaTheme.typography.body,
                color = NhaTheme.colors.mutedForeground,
            )
            if (pointer == MemberPointer.OwnAccount) {
                Button(
                    text = stringResource(Res.string.accounts_member_open_account),
                    onClick = onOpenAccount,
                    variant = ButtonVariant.Secondary,
                    modifier = Modifier.testTag("member-open-account"),
                )
            }
        }
    }
}

/** The dialog asking before a change, the one-time password sheet and the set-up link made (14.9). */
@Composable
private fun MemberOverlays(
    uiState: MemberUiState,
    actions: MemberActions,
    textSharer: TextSharer,
    timeZone: TimeZone,
) {
    val name = uiState.loadedMember?.displayName.orEmpty()
    // The dialog keeps its words while it fades out.
    var drawn by remember { mutableStateOf<MemberConfirmation?>(null) }
    uiState.confirming?.let { drawn = it }
    drawn?.let { confirmation ->
        val words = confirmationWords(confirmation, name)
        Dialog(
            visible = uiState.confirming != null,
            title = words.title,
            text = words.body,
            confirm = DialogAction(words.confirm, actions.onConfirmed),
            dismiss = DialogAction(stringResource(Res.string.accounts_members_confirm_cancel), actions.onConfirmationDismissed),
            destructive = true,
            modifier = Modifier.testTag("member-confirm"),
        )
    }
    OneTimePasswordSheet(form = uiState.oneTimePassword, name = name, actions = actions)
    IssuedLinkSheet(shown = uiState.issued, textSharer = textSharer, onDone = actions.onIssuedDone, timeZone = timeZone)
}

private class ConfirmationWords(
    val title: String,
    val body: String,
    val confirm: String,
)

@Composable
private fun confirmationWords(
    confirmation: MemberConfirmation,
    name: String,
): ConfirmationWords =
    when (confirmation) {
        is MemberConfirmation.Unlink -> {
            ConfirmationWords(
                title = stringResource(Res.string.accounts_member_sso_links_confirm_title, name, confirmation.link.providerName),
                body = stringResource(Res.string.accounts_member_sso_links_confirm_body, name),
                confirm = stringResource(Res.string.accounts_sign_in_methods_linked_unlink),
            )
        }

        MemberConfirmation.EndSessions -> {
            ConfirmationWords(
                title = stringResource(Res.string.accounts_member_end_sessions_title),
                body = stringResource(Res.string.accounts_member_end_sessions_description),
                confirm = stringResource(Res.string.accounts_member_end_sessions_action),
            )
        }

        MemberConfirmation.Remove -> {
            ConfirmationWords(
                title = stringResource(Res.string.accounts_member_remove_confirm_title, name),
                body = stringResource(Res.string.accounts_member_remove_confirm_body, name),
                confirm = stringResource(Res.string.accounts_member_remove_confirm),
            )
        }

        MemberConfirmation.StopBeingAdmin -> {
            ConfirmationWords(
                title = stringResource(Res.string.accounts_member_unmark_self_confirm_title),
                body = stringResource(Res.string.accounts_member_unmark_self_confirm_body),
                confirm = stringResource(Res.string.accounts_member_unmark_self_confirm),
            )
        }
    }

@Composable
private fun MemberHeaderSkeleton() {
    SkeletonGroup {
        Row(
            modifier = Modifier.fillMaxWidth().padding(NhaSpacing.space4),
            horizontalArrangement = Arrangement.spacedBy(NhaSpacing.space4),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            SkeletonCircle(size = NhaSpacing.space16)
            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(NhaSpacing.space2)) {
                Skeleton(modifier = Modifier.fillMaxWidth(NAME_WIDTH).height(NhaSpacing.space5))
                Skeleton(modifier = Modifier.fillMaxWidth(DETAILS_WIDTH).height(NhaSpacing.space3))
            }
        }
    }
}

private const val NAME_WIDTH = 0.5f
private const val DETAILS_WIDTH = 0.7f
