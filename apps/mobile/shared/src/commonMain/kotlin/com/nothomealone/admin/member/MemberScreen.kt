package com.nothomealone.admin.member

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.nothomealone.admin.AdminWebPaths
import com.nothomealone.admin.MembersRoute
import com.nothomealone.admin.data.ModulePermission
import com.nothomealone.auth.MemberRole
import com.nothomealone.data.cache.LoadState
import com.nothomealone.files.problemText
import com.nothomealone.platform.TextSharer
import com.nothomealone.profile.CropScreen
import com.nothomealone.profile.ProfileRoute
import com.nothomealone.profile.image.rememberPhotoSource
import com.nothomealone.resources.Res
import com.nothomealone.resources.accounts_member_mobile_back_to_members
import com.nothomealone.resources.accounts_member_mobile_edit
import com.nothomealone.resources.accounts_member_mobile_getting
import com.nothomealone.resources.accounts_member_mobile_not_loaded
import com.nothomealone.resources.accounts_member_mobile_photo_of
import com.nothomealone.resources.accounts_member_open_account
import com.nothomealone.resources.accounts_member_undo
import com.nothomealone.resources.accounts_members_title
import com.nothomealone.resources.ic_message_circle
import com.nothomealone.resources.ic_pencil
import com.nothomealone.resources.ic_user
import com.nothomealone.resources.ic_users
import com.nothomealone.resources.location_phone_family_map_message
import com.nothomealone.settings.PhoneClock
import com.nothomealone.settings.signinmethods.data.SsoLinkItem
import com.nothomealone.shell.ShellNavigator
import com.nothomealone.shell.childsettings.rememberChildSettings
import com.nothomealone.shell.membermap.rememberMemberMapRoute
import com.nothomealone.shell.membermessage.memberMessageAction
import com.nothomealone.states.NotAvailableScreen
import com.nothomealone.states.RefreshOnReturn
import com.nothomealone.states.loadErrorReason
import com.nothomealone.ui.components.CropRect
import com.nothomealone.ui.components.Dock
import com.nothomealone.ui.components.DockAction
import com.nothomealone.ui.components.DockButtonRow
import com.nothomealone.ui.components.DockGettingRow
import com.nothomealone.ui.components.RefreshableLists
import com.nothomealone.ui.components.ScreenLayout
import com.nothomealone.ui.components.ScreenLoading
import com.nothomealone.ui.components.ScreenMessage
import com.nothomealone.ui.components.SnackbarHostState
import com.nothomealone.ui.components.SnackbarResult
import com.nothomealone.ui.components.TryAgainRow
import com.nothomealone.ui.components.largeText
import com.nothomealone.ui.components.rememberSnackbarHostState
import com.nothomealone.ui.components.screenPanel
import kotlinx.coroutines.launch
import org.jetbrains.compose.resources.getString
import org.jetbrains.compose.resources.stringResource
import org.koin.compose.koinInject
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/**
 * A member's page, pushed from a row of Members or a `/members/<id>` link: [MemberContent] wired to [viewModel], its
 * notices shown as snackbars, with Undo where a change can be taken back. It loads again each time it comes back to the
 * front. Once the member is removed, the page goes back to Members, which says so: the one right behind it when
 * [fromMembers], else Members as its own main screen, as a link may have opened the page from anywhere.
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
    val scope = rememberCoroutineScope()
    val open = remember { mutableStateOf<MemberPanel?>(null) }
    val onOpenMembers = { navigator.leaveForMembers(fromMembers) }

    LaunchedEffect(viewModel) { viewModel.left.collect { onOpenMembers() } }
    LaunchedEffect(viewModel) {
        viewModel.notices.collect { notice ->
            if (notice is MemberNotice.PermissionSaved && open.value == MemberPanel.Permission(notice.moduleKey)) open.value = null
            launch {
                val undo = if (notice.undoable) getString(Res.string.accounts_member_undo) else null
                if (snackbar.show(memberNoticeText(notice), undo) == SnackbarResult.ActionPerformed) viewModel.onUndo(notice)
            }
        }
    }
    RefreshOnReturn(key = viewModel, refresh = viewModel::refresh)

    val mapRoute = rememberMemberMapRoute(memberId)
    val child = uiState.loadedMember?.takeIf { it.role == MemberRole.Child && uiState.viewer?.role == MemberRole.Parent }
    val childSettings = child?.let { rememberChildSettings(it.id, it.displayName) }
    MemberContent(
        uiState = uiState,
        snackbar = snackbar,
        open = open,
        childSettings = childSettings?.rows,
        actions =
            MemberActions(
                onBack = navigator::back,
                onGoToToday = { navigator.openLink("/") },
                onRefresh = {
                    viewModel.refresh()
                    childSettings?.refresh?.invoke()
                },
                onOpenMembers = onOpenMembers,
                onOpenAccount = { navigator.push(ProfileRoute()) },
                onMessage = memberMessageAction(memberId, uiState.loadedMember?.displayName.orEmpty(), navigator, snackbar),
                onShowOnMap = mapRoute?.let { route -> { navigator.push(route) } },
                onEdit = viewModel::onEdit,
                onProfileChanged = viewModel::onProfileChanged,
                onSaveProfile = viewModel::onSaveProfile,
                onEditDismissed = viewModel::onEditDismissed,
                onTakePhoto = { photoSource.takePhoto().problemText?.let { scope.launch { snackbar.show(getString(it)) } } },
                onChoosePhoto = photoSource::chooseFromGallery,
                onRemovePhoto = viewModel::onRemovePhoto,
                onCropDone = viewModel::onCropDone,
                onCropCancelled = viewModel::onCropCancelled,
                onSavePermission = viewModel::onSavePermission,
                onUsualPermissions = viewModel::onUsualPermissions,
                onCreateSetupLink = viewModel::onCreateSetupLink,
                onShareLink = { textSharer.share(it) },
                onIssuedClosed = viewModel::onIssuedClosed,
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
            ),
    )
}

/** Leaves a member's page for the list of Members: the one right behind it when [fromMembers], else the main screen. */
internal fun ShellNavigator.leaveForMembers(fromMembers: Boolean) {
    back()
    if (fromMembers) return
    openLink(AdminWebPaths.MEMBERS)
    // Members comes back as it was left, which may be on the page of the member just removed.
    backTo(MembersRoute)
}

/** What the page's controls do: [MemberScreen] wires them to the ViewModel; tests pass only those they follow. */
internal class MemberActions(
    val onBack: () -> Unit = {},
    val onGoToToday: () -> Unit = {},
    /** Pull to refresh and "Try again". */
    val onRefresh: suspend () -> Unit = {},
    val onOpenMembers: () -> Unit = {},
    /** Opens the viewer's own profile, from their own page. */
    val onOpenAccount: () -> Unit = {},
    /** Writes to the member; null while no module offers it. */
    val onMessage: (() -> Unit)? = null,
    /** Shows the member on the map; null while no module offers it, or they aren't on it. */
    val onShowOnMap: (() -> Unit)? = null,
    val onEdit: () -> Unit = {},
    val onProfileChanged: ((MemberProfileForm) -> MemberProfileForm) -> Unit = {},
    val onSaveProfile: () -> Unit = {},
    val onEditDismissed: () -> Unit = {},
    val onTakePhoto: () -> Unit = {},
    val onChoosePhoto: () -> Unit = {},
    val onRemovePhoto: () -> Unit = {},
    val onCropDone: (crop: CropRect, quarterTurns: Int) -> Unit = { _, _ -> },
    val onCropCancelled: () -> Unit = {},
    val onSavePermission: (moduleKey: String, permission: ModulePermission) -> Unit = { _, _ -> },
    val onUsualPermissions: () -> Unit = {},
    val onCreateSetupLink: () -> Unit = {},
    val onShareLink: (String) -> Unit = {},
    val onIssuedClosed: (sayCopied: Boolean) -> Unit = {},
    val onOneTimePassword: () -> Unit = {},
    val onOneTimePasswordChange: (String) -> Unit = {},
    val onOneTimePasswordSubmitted: () -> Unit = {},
    val onOneTimePasswordDismissed: () -> Unit = {},
    /** Asks first, as signing out everywhere and removing do. */
    val onUnlink: (SsoLinkItem) -> Unit = {},
    val onEndSessions: () -> Unit = {},
    val onToggleAdmin: () -> Unit = {},
    val onToggleDisabled: () -> Unit = {},
    val onRemove: () -> Unit = {},
    val onConfirmed: () -> Unit = {},
    val onConfirmationDismissed: () -> Unit = {},
)

/**
 * The page as drawn from [uiState]: the member's profile, what they may do in each module and how they sign in, each row
 * opening from the dock, and the crop over it all while a photo is being cropped. A viewer who may change nothing there
 * reads the profile and is told so.
 */
@Composable
internal fun MemberContent(
    uiState: MemberUiState,
    actions: MemberActions,
    snackbar: SnackbarHostState,
    open: MutableState<MemberPanel?> = remember { mutableStateOf(null) },
    clock: PhoneClock = PhoneClock(),
    /** What a module lets a Parent set for a Child, over the Child's permissions; null for none. */
    childSettings: (@Composable () -> Unit)? = null,
) {
    if (uiState.notFound) {
        NotAvailableScreen(
            title = stringResource(Res.string.accounts_members_title),
            onGoToToday = actions.onGoToToday,
            onBack = actions.onBack,
        )
        return
    }
    val member = uiState.loadedMember
    Box(modifier = Modifier.fillMaxSize()) {
        ScreenLayout(
            title = member?.displayName ?: stringResource(Res.string.accounts_members_title),
            status = memberStatus(uiState, clock),
            onBack = actions.onBack,
            // At large text the name has the room.
            trailing = if (member == null || largeText) null else ({ MemberAvatar(uiState, member) }),
            // The crop covers the page: screen readers shouldn't reach under it.
            modifier = if (uiState.crop != null) Modifier.clearAndSetSemantics {} else Modifier,
            dock = { dock ->
                Dock(state = dock, snackbar = snackbar, panel = screenPanel { memberPanel(uiState, actions, open, clock) }) {
                    MemberDockRow(uiState, actions, onOptions = { open.value = MemberPanel.Options })
                }
            },
        ) { padding ->
            RefreshableLists(onRefresh = actions.onRefresh) {
                when (uiState.member) {
                    LoadState.Loading -> {
                        ScreenLoading(padding)
                    }

                    is LoadState.Error -> {
                        ScreenMessage(
                            icon = Res.drawable.ic_user,
                            title = stringResource(Res.string.accounts_member_mobile_not_loaded),
                            text = stringResource(loadErrorReason(uiState.member.cause)),
                            padding = padding,
                        )
                    }

                    is LoadState.Content -> {
                        if (member != null) MemberList(uiState, member, actions, padding, childSettings, onOpen = { open.value = it })
                    }
                }
            }
        }
        uiState.crop?.let { crop ->
            CropScreen(
                crop = crop,
                onDone = actions.onCropDone,
                onCancel = actions.onCropCancelled,
                title = stringResource(Res.string.accounts_member_mobile_photo_of, member?.displayName.orEmpty()),
            )
        }
    }
}

/** Editing the member, with a message to them; for who can't, the message, their own account or the way back to everyone. */
@Composable
private fun MemberDockRow(
    uiState: MemberUiState,
    actions: MemberActions,
    onOptions: () -> Unit,
) {
    val member = uiState.loadedMember
    if (member == null) {
        if (uiState.member is LoadState.Error) {
            TryAgainRow(actions.onRefresh)
        } else {
            DockGettingRow(Res.string.accounts_member_mobile_getting)
        }
        return
    }
    val options = onOptions.takeIf { hasOptions(uiState, actions) }
    val messageThem = stringResource(Res.string.location_phone_family_map_message, member.displayName)
    when {
        uiState.pointer == null -> {
            DockButtonRow(
                text = stringResource(Res.string.accounts_member_mobile_edit, member.displayName),
                onClick = actions.onEdit,
                icon = Res.drawable.ic_pencil,
                onOptions = options,
                secondary = actions.onMessage?.let { DockAction(messageThem, Res.drawable.ic_message_circle, onClick = it) },
                main = false,
            )
        }

        uiState.isSelf -> {
            DockButtonRow(
                text = stringResource(Res.string.accounts_member_open_account),
                onClick = actions.onOpenAccount,
                icon = Res.drawable.ic_user,
                onOptions = options,
                main = false,
            )
        }

        actions.onMessage != null -> {
            DockButtonRow(
                text = messageThem,
                onClick = actions.onMessage,
                icon = Res.drawable.ic_message_circle,
                onOptions = options,
                main = false,
            )
        }

        else -> {
            DockButtonRow(
                text = stringResource(Res.string.accounts_member_mobile_back_to_members),
                onClick = actions.onOpenMembers,
                icon = Res.drawable.ic_users,
                onOptions = options,
                main = false,
            )
        }
    }
}
